/**
 * Audio sintetizado (Web Audio), sin archivos externos.
 * - Zumbido eléctrico de motores (orugas y cabezal): osciladores + filtro según carga.
 * - Chorro de agua: ruido filtrado según presión.
 * - Servo de los anillos de dirección: silbido corto mientras giran.
 * - Aire de la bolsa: soplido al cambiar la presión.
 */
export interface AudioParams {
  tracks: number; // 0..1
  cutterRpm: number; // 0..60
  water: number; // 0..1
  rings: boolean;
  bagDelta: number; // cambio de presión reciente (0..1)
  master: number; // 0..1
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private motorOsc: OscillatorNode[] = [];
  private motorGain!: GainNode;
  private motorFilter!: BiquadFilterNode;
  private cutterOsc!: OscillatorNode;
  private cutterGain!: GainNode;
  private waterGain!: GainNode;
  private waterFilter!: BiquadFilterNode;
  private servoOsc!: OscillatorNode;
  private servoGain!: GainNode;
  private airGain!: GainNode;

  get running() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  async start() {
    if (!this.ctx) this.build();
    await this.ctx!.resume();
    this.master.gain.setTargetAtTime(0.5, this.ctx!.currentTime, 0.4);
  }

  async stop() {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    setTimeout(() => this.ctx?.suspend(), 400);
  }

  private noiseBuffer(ctx: AudioContext) {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // ruido marrón suave
      d[i] = last * 3.5 + white * 0.15;
    }
    return buf;
  }

  private build() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    this.master.connect(comp).connect(ctx.destination);

    // Motores de orugas: dos sierras levemente desafinadas → paso bajo
    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 400;
    this.motorFilter.Q.value = 4;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorFilter.connect(this.motorGain).connect(this.master);
    for (const det of [-6, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 60;
      o.detune.value = det;
      o.connect(this.motorFilter);
      o.start();
      this.motorOsc.push(o);
    }

    // Cabezal: tono eléctrico más agudo (inversor)
    this.cutterOsc = ctx.createOscillator();
    this.cutterOsc.type = 'triangle';
    this.cutterOsc.frequency.value = 220;
    this.cutterGain = ctx.createGain();
    this.cutterGain.gain.value = 0;
    this.cutterOsc.connect(this.cutterGain).connect(this.master);
    this.cutterOsc.start();

    // Agua: ruido por pasa banda
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx);
    noise.loop = true;
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'bandpass';
    this.waterFilter.frequency.value = 1800;
    this.waterFilter.Q.value = 0.7;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    noise.connect(this.waterFilter).connect(this.waterGain).connect(this.master);
    noise.start();

    // Aire de la bolsa: ruido agudo
    const noise2 = ctx.createBufferSource();
    noise2.buffer = noise.buffer;
    noise2.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0;
    noise2.connect(hp).connect(this.airGain).connect(this.master);
    noise2.start(0, 0.7);

    // Servo de anillos
    this.servoOsc = ctx.createOscillator();
    this.servoOsc.type = 'square';
    this.servoOsc.frequency.value = 520;
    const servoFilter = ctx.createBiquadFilter();
    servoFilter.type = 'lowpass';
    servoFilter.frequency.value = 1400;
    this.servoGain = ctx.createGain();
    this.servoGain.gain.value = 0;
    this.servoOsc.connect(servoFilter).connect(this.servoGain).connect(this.master);
    this.servoOsc.start();
  }

  update(p: AudioParams) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const tc = 0.15;
    const m = p.master;
    const f = 45 + p.tracks * 70;
    for (const o of this.motorOsc) o.frequency.setTargetAtTime(f, t, tc);
    this.motorFilter.frequency.setTargetAtTime(250 + p.tracks * 900, t, tc);
    this.motorGain.gain.setTargetAtTime(p.tracks > 0.01 ? (0.05 + p.tracks * 0.1) * m : 0, t, tc);
    const rpmF = p.cutterRpm / 60;
    this.cutterOsc.frequency.setTargetAtTime(160 + rpmF * 380, t, tc);
    this.cutterGain.gain.setTargetAtTime(rpmF > 0.01 ? 0.025 * (0.4 + rpmF) * m : 0, t, tc);
    this.waterFilter.frequency.setTargetAtTime(900 + p.water * 2600, t, tc);
    this.waterGain.gain.setTargetAtTime(p.water * 0.22 * m, t, tc);
    this.servoGain.gain.setTargetAtTime(p.rings ? 0.018 * m : 0, t, 0.05);
    this.servoOsc.frequency.setTargetAtTime(p.rings ? 560 : 420, t, 0.2);
    this.airGain.gain.setTargetAtTime(Math.min(p.bagDelta, 1) * 0.12 * m, t, 0.08);
  }

  dispose() {
    this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioEngine();
