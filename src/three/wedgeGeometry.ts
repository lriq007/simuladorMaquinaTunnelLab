import * as THREE from 'three';

/**
 * Creates a solid beveled cylindrical wedge aligned along local +Z.
 * Rear cap is perpendicular to Z at z = 0 (normal 0,0,-1).
 * Front cap is centered at (0, 0, lengthCenter) and beveled around Y by bevelAngleRad,
 * so its outward normal is (sin(bevel), 0, cos(bevel)).
 * Therefore: z_front(x) = lengthCenter - x * tan(bevel).
 *
 * Groups:
 * - group 0: outer cylindrical wall (with circumferential UV)
 * - group 1: rear perpendicular cap
 * - group 2: front beveled cap
 */
export function createBeveledWedgeGeometry(
  radius: number,
  lengthCenter: number,
  bevelAngleRad: number,
  radialSegments = 64
): THREE.BufferGeometry {
  const tanB = Math.tan(bevelAngleRad);
  const cosB = Math.cos(bevelAngleRad);
  const sinB = Math.sin(bevelAngleRad);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 1. Outer cylindrical wall: 2 rings (rear and front)
  const wallStartIdx = 0;
  for (let i = 0; i <= radialSegments; i++) {
    const u = i / radialSegments;
    const theta = u * Math.PI * 2;
    const x = radius * Math.cos(theta);
    const y = radius * Math.sin(theta);
    const nx = Math.cos(theta);
    const ny = Math.sin(theta);

    const zFront = lengthCenter - x * tanB;

    // Rear vertex
    positions.push(x, y, 0);
    normals.push(nx, ny, 0);
    uvs.push(u, 0);

    // Front vertex
    positions.push(x, y, zFront);
    normals.push(nx, ny, 0);
    uvs.push(u, 1);
  }

  for (let i = 0; i < radialSegments; i++) {
    const a = wallStartIdx + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Outward winding
    indices.push(a, c, b);
    indices.push(c, d, b);
  }
  const wallIndexCount = indices.length;

  // 2. Rear cap (at z = 0, normal 0,0,-1)
  const rearCenterIdx = positions.length / 3;
  positions.push(0, 0, 0);
  normals.push(0, 0, -1);
  uvs.push(0.5, 0.5);

  const rearRingStart = positions.length / 3;
  for (let i = 0; i <= radialSegments; i++) {
    const theta = (i / radialSegments) * Math.PI * 2;
    const x = radius * Math.cos(theta);
    const y = radius * Math.sin(theta);
    positions.push(x, y, 0);
    normals.push(0, 0, -1);
    uvs.push(0.5 + 0.5 * Math.cos(theta), 0.5 + 0.5 * Math.sin(theta));
  }

  const rearIndexStart = indices.length;
  for (let i = 0; i < radialSegments; i++) {
    indices.push(rearCenterIdx, rearRingStart + i + 1, rearRingStart + i);
  }
  const rearIndexCount = indices.length - rearIndexStart;

  // 3. Front beveled cap (centered at 0,0,lengthCenter, normal (sinB, 0, cosB))
  const frontCenterIdx = positions.length / 3;
  positions.push(0, 0, lengthCenter);
  normals.push(sinB, 0, cosB);
  uvs.push(0.5, 0.5);

  const frontRingStart = positions.length / 3;
  for (let i = 0; i <= radialSegments; i++) {
    const theta = (i / radialSegments) * Math.PI * 2;
    const x = radius * Math.cos(theta);
    const y = radius * Math.sin(theta);
    const zFront = lengthCenter - x * tanB;
    positions.push(x, y, zFront);
    normals.push(sinB, 0, cosB);
    uvs.push(0.5 + 0.5 * Math.cos(theta), 0.5 + 0.5 * Math.sin(theta));
  }

  const frontIndexStart = indices.length;
  for (let i = 0; i < radialSegments; i++) {
    indices.push(frontCenterIdx, frontRingStart + i, frontRingStart + i + 1);
  }
  const frontIndexCount = indices.length - frontIndexStart;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  geometry.clearGroups();
  geometry.addGroup(0, wallIndexCount, 0);
  geometry.addGroup(rearIndexStart, rearIndexCount, 1);
  geometry.addGroup(frontIndexStart, frontIndexCount, 2);

  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  return geometry;
}

/**
 * Creates a thin glowing collar ring sitting on the beveled front face of a wedge
 * so the user clearly sees the tilted interface plane.
 */
export function createTiltedRingGeometry(
  innerR: number,
  outerR: number,
  segments = 64
): THREE.RingGeometry {
  return new THREE.RingGeometry(innerR, outerR, segments);
}
