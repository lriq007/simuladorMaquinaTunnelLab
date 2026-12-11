# B.I.C.H.O. · Simulador

Simulador 3D interactivo de B.I.C.H.O., la tuneladora eléctrica de Tunnel LAB (UDD) para la Not-a-Boring Competition 2027.
La interfaz sigue el manual de identidad (Russo One + Blinker, azul marino y naranjo, esquinas rectas, sin degradados).
La escena 3D usa una puesta en escena de showroom: luz de estudio, pintura metalizada con clearcoat y piso espejado.

## Uso

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # genera dist/ (sitio estático, sirve en cualquier carpeta)
npm run preview    # prueba el build
```

## Modos

| Modo | Qué hace |
|---|---|
| **01 Máquina** | Showroom: plataforma giratoria, 6 módulos con ficha técnica, vista explosionada, corte (abre casing y bolsa) y máquina en marcha. Tras 45 s sin interacción arranca un **recorrido automático** pensado para el stand. |
| **02 Conducir** | Excavación con física aproximada: orugas, presión de bolsa, giro y presión de agua del cabezal, palas, dirección Risley y escala de tiempo. Muestra los requisitos NABC (30 m, curva de 5° o más después de los 5 m, clave a más de 0,5 m, llegada), el estado 6DOF y la telemetría JSON. |
| **03 Dirección** | Simulador Risley: pad polar con cinemática inversa, θ₁, φ, α, recorrido paso a paso y explicación teórica. |

### Teclado

`1` `2` `3` cambian de modo · `M` activa el sonido · `F` pone pantalla completa · `C` abre el corte · `Esc` cierra la ficha
Al conducir: `Espacio` excava o detiene · `W A S D` o las flechas dirigen · `X` centra la dirección · `Q` / `E` bajan o suben las orugas · `R` reinicia

## Modelo físico (aproximado)

Está en `src/sim/physics.ts`. Sirve para mostrar relaciones entre variables, no para dimensionar la máquina.

- **Avance**: es el mínimo entre la velocidad de las orugas y la capacidad de erosión del cabezal (que depende del giro y la presión del agua). Si se empuja más rápido de lo que se erosiona, sube la fuerza en el frente.
- **Adherencia**: μ · P_bolsa · A_contacto. Si el empuje necesario la supera, la bolsa patina. Con más presión hay más agarre, pero también más resistencia a la rodadura y riesgo de levantamiento en superficie.
- **Material**: si las palas retiran menos de lo que se excava, la cámara frontal se llena y la máquina se atasca.
- **Superficie**: se marca asentamiento si se erosiona más de lo que se avanza, y levantamiento si la presión de la bolsa o del frente es excesiva.
- **Dirección**: δ y el azimut salen de la cinemática exacta de las dos cuñas. El radio de curva es R = L / (2·sin(δ/2)), con L ≈ 2 m supuesto. El par del cabezal genera una deriva de giro (roll).
- **Potencia y temperatura**: consumo por subsistema (≈10–15 kW nominal) y calentamiento de primer orden. Los motores pierden potencia sobre 95 °C.

Todas las constantes están agrupadas en `K` y `LIMITS`, para ajustarlas cuando haya datos reales.

## Geometría real desde STEP (`Ensamble 2 Copy.step`)

Este simulador carga la geometría real y los 35 materiales originales de Fusion 360 extraídos directamente desde `Ensamble 2 Copy.step` (11-dic-2026), empaquetados y comprimidos con Meshopt en 32 grupos semánticos:
- `public/models/bicho.glb`
- `public/models/bicho.config.json`

Al expandir la **Vista explosionada**, la bolsa toroidal y las carcasas exteriores de lata 0,8 mm de cada módulo (`Cabezal`, `Director A/B/C`, `Reductor de fricción`, `Propulsor` y `Caja motores trasera`) se desvanecen progresivamente para revelar con detalle el interior de la máquina (servomotores SEW, reductores, coronas y piñones, 57 rodillos UHMW, nodo Arduino + IMU BNO086, 10 casetes de orugas desmontables, tubo central Ø172 con rueda Z100 de latón y los 5 módulos apilables del casing trasero con sus pasadores).

Para regenerar el modelo desde un `.step` actualizado:

```bash
npm run sync:cad
```

## Despliegue en Vercel

El proyecto incluye `vercel.json` listo para producción (framework `vite`, headers `model/gltf-binary` + cache inmutable para `/models/*.glb` y rewrites SPA). Para desplegar:

1. Importar el repositorio en Vercel (o ejecutar `vercel --prod`).
2. Framework Preset: **Vite** · Build Command: `npm run build` · Output Directory: `dist`.

## Estructura

```
src/
  sim/         machine.ts (datos y fichas), physics.ts (modelo), risleyKinematics.ts (cinemática exacta)
  three/       BichoScene (render, cámaras, modos), BichoModel (ensamble), modules/ (cabezal, dirección,
               propulsor, trasero), studio.ts (showroom), world.ts (túnel), assetSwap.ts (GLB real)
  ui/          TopBar, Intro, Showroom, Drive, Steering, PolarPad, Hotspots
  audio/       Web Audio sintetizado
  brand/       estilos de marca
scripts/       step-to-glb.mjs
public/brand/  logotipos extraídos del manual
```
