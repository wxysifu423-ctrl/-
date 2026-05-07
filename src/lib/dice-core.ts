import * as THREE from 'three';
import * as CANNON from 'cannon-es';

// ====== Types ======
export type DieTypeKey = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20';

export interface DieTypeConfig {
  key: DieTypeKey;
  label: string;
  faceCount: number;
  color: string;
  numberColor: string;
  detectMethod: 'top' | 'bottom';
}

export interface DieMeshData {
  mesh: THREE.Mesh;
  faceNormals: THREE.Vector3[];
  faceValues: number[];
  detectMethod: 'top' | 'bottom';
}

export const DIE_CONFIGS: Record<DieTypeKey, DieTypeConfig> = {
  d4:  { key: 'd4',  label: 'D4',  faceCount: 4,  color: '#c0392b', numberColor: '#ffffff', detectMethod: 'bottom' },
  d6:  { key: 'd6',  label: 'D6',  faceCount: 6,  color: '#ecf0f1', numberColor: '#1a1a1a', detectMethod: 'top' },
  d8:  { key: 'd8',  label: 'D8',  faceCount: 8,  color: '#2980b9', numberColor: '#ffffff', detectMethod: 'top' },
  d10: { key: 'd10', label: 'D10', faceCount: 10, color: '#27ae60', numberColor: '#ffffff', detectMethod: 'top' },
  d12: { key: 'd12', label: 'D12', faceCount: 12, color: '#8e44ad', numberColor: '#ffffff', detectMethod: 'top' },
  d20: { key: 'd20', label: 'D20', faceCount: 20, color: '#d4a017', numberColor: '#1a1a1a', detectMethod: 'top' },
};

export const ALL_DIE_TYPES: DieTypeKey[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];

// ====== d6 face mapping (BoxGeometry specific) ======
// BoxGeometry material index: 0=+X, 1=-X, 2=+Y, 3=-Y, 4=+Z, 5=-Z
const D6_FACE_AXES = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];
// Opposite faces sum to 7
const D6_FACE_VALUES = [1, 6, 2, 5, 3, 4];

// ====== Texture Generation ======
function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createD6FaceTexture(value: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.72);
  bgGrad.addColorStop(0, '#ffffff');
  bgGrad.addColorStop(1, '#ececec');
  ctx.fillStyle = bgGrad;
  drawRoundRect(ctx, 6, 6, size - 12, size - 12, 50);
  ctx.fill();

  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 3;
  drawRoundRect(ctx, 12, 12, size - 24, size - 24, 44);
  ctx.stroke();

  const dotRadius = size * 0.06;
  const p = size * 0.24;
  const c = size * 0.5;
  const f = size * 0.76;
  const layouts: Record<number, [number, number][]> = {
    1: [[c, c]],
    2: [[f, p], [p, f]],
    3: [[f, p], [c, c], [p, f]],
    4: [[p, p], [f, p], [p, f], [f, f]],
    5: [[p, p], [f, p], [c, c], [p, f], [f, f]],
    6: [[p, p], [f, p], [p, c], [f, c], [p, f], [f, f]],
  };

  for (const [x, y] of layouts[value] ?? []) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 2, dotRadius + 3, 0, Math.PI * 2);
    ctx.fill();

    const dotGrad = ctx.createRadialGradient(x - dotRadius * 0.3, y - dotRadius * 0.3, 0, x, y, dotRadius);
    dotGrad.addColorStop(0, '#444');
    dotGrad.addColorStop(1, '#111');
    ctx.fillStyle = dotGrad;
    ctx.beginPath();
    ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.arc(x - dotRadius * 0.25, y - dotRadius * 0.25, dotRadius * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPolyFaceTexture(value: number, bgColor: string, textColor: string, dieType: DieTypeKey): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Full-face background with radial gradient for depth
  const bgGrad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.7);
  bgGrad.addColorStop(0, lightenColor(bgColor, 30));
  bgGrad.addColorStop(0.55, bgColor);
  bgGrad.addColorStop(1, darkenColor(bgColor, 20));
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle inner highlight for 3D depth
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Number size adapts to face shape:
  // - Triangular faces (d4/d8/d20) have smaller inscribed circles → smaller font
  // - d10 has elongated triangular faces → slightly smaller
  // - d12 pentagonal faces are larger → bigger font
  let fontSize: number;
  if (dieType === 'd12') {
    fontSize = value >= 10 ? size * 0.42 : size * 0.55;
  } else if (dieType === 'd10') {
    fontSize = value >= 10 ? size * 0.30 : size * 0.40;
  } else {
    // d4, d8, d20 - equilateral triangular faces
    fontSize = value >= 10 ? size * 0.34 : size * 0.44;
  }

  ctx.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Shadow for depth
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillText(String(value), size / 2 + 2, size / 2 + 3);

  // Main number
  ctx.fillStyle = textColor;
  ctx.fillText(String(value), size / 2, size / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function lightenColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, ((num >> 16) & 0xff) + amount);
  const g = Math.min(255, ((num >> 8) & 0xff) + amount);
  const b = Math.min(255, (num & 0xff) + amount);
  return `rgb(${r},${g},${b})`;
}

function darkenColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, ((num >> 16) & 0xff) - amount);
  const g = Math.max(0, ((num >> 8) & 0xff) - amount);
  const b = Math.max(0, (num & 0xff) - amount);
  return `rgb(${r},${g},${b})`;
}

// ====== Geometry Helpers ======
interface FaceGroup {
  triIndices: number[];
  normal: THREE.Vector3;
}

function computeTriangleNormal(
  a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3
): THREE.Vector3 {
  return new THREE.Vector3()
    .crossVectors(b.clone().sub(a), c.clone().sub(a))
    .normalize();
}

function groupTrianglesByNormal(
  positions: Float32Array, triangleCount: number
): FaceGroup[] {
  const normals: THREE.Vector3[] = [];
  for (let i = 0; i < triangleCount; i++) {
    const a = new THREE.Vector3(positions[i * 9], positions[i * 9 + 1], positions[i * 9 + 2]);
    const b = new THREE.Vector3(positions[i * 9 + 3], positions[i * 9 + 4], positions[i * 9 + 5]);
    const c = new THREE.Vector3(positions[i * 9 + 6], positions[i * 9 + 7], positions[i * 9 + 8]);
    normals.push(computeTriangleNormal(a, b, c));
  }

  const groups: FaceGroup[] = [];
  const assigned = new Array(triangleCount).fill(false);

  for (let i = 0; i < triangleCount; i++) {
    if (assigned[i]) continue;
    const group: number[] = [i];
    assigned[i] = true;

    for (let j = i + 1; j < triangleCount; j++) {
      if (assigned[j]) continue;
      if (normals[i].dot(normals[j]) > 0.995) {
        group.push(j);
        assigned[j] = true;
      }
    }
    groups.push({ triIndices: group, normal: normals[i].clone() });
  }

  // Sort groups: put the one with highest Y normal last (it will be the "top" face, useful for value assignment)
  // Actually, keep original order - we'll assign values 1..N
  return groups;
}

function buildPolyDieGeometry(
  baseGeometry: THREE.BufferGeometry
): { geometry: THREE.BufferGeometry; faceNormals: THREE.Vector3[] } {
  const nonIndexed = baseGeometry.index ? baseGeometry.toNonIndexed() : baseGeometry;
  const posAttr = nonIndexed.getAttribute('position');
  const srcPositions = new Float32Array(posAttr.array);
  const triangleCount = srcPositions.length / 9;

  const faceGroups = groupTrianglesByNormal(srcPositions, triangleCount);

  // Sort groups for consistent ordering (by normal direction)
  faceGroups.sort((a, b) => {
    if (Math.abs(a.normal.y - b.normal.y) > 0.01) return b.normal.y - a.normal.y;
    if (Math.abs(a.normal.x - b.normal.x) > 0.01) return a.normal.x - b.normal.x;
    return a.normal.z - b.normal.z;
  });

  // Build reordered position buffer and compute UVs in one pass
  const newPositions = new Float32Array(srcPositions.length);
  const uvArray = new Float32Array((triangleCount * 3) * 2);
  let vertexOffset = 0; // running vertex count in the new buffer

  for (const group of faceGroups) {
    const normal = group.normal;
    const groupVertCount = group.triIndices.length * 3;

    // Step 1: Copy positions from source to new buffer (grouped contiguously)
    let localVertIdx = 0;
    for (const triIdx of group.triIndices) {
      for (let v = 0; v < 3; v++) {
        const srcBase = triIdx * 9 + v * 3;
        const dstBase = (vertexOffset + localVertIdx) * 3;
        newPositions[dstBase] = srcPositions[srcBase];
        newPositions[dstBase + 1] = srcPositions[srcBase + 1];
        newPositions[dstBase + 2] = srcPositions[srcBase + 2];
        localVertIdx++;
      }
    }

    // Step 2: Compute tangent/bitangent frame for UV projection
    const tangent = new THREE.Vector3(1, 0, 0);
    if (Math.abs(normal.dot(tangent)) > 0.9) {
      tangent.set(0, 0, 1);
    }
    tangent.crossVectors(normal, tangent).normalize();
    const bitangent = new THREE.Vector3().crossVectors(normal, tangent).normalize();

    // Step 3: Compute face center
    const center = new THREE.Vector3();
    for (let i = 0; i < groupVertCount; i++) {
      const base = (vertexOffset + i) * 3;
      center.x += newPositions[base];
      center.y += newPositions[base + 1];
      center.z += newPositions[base + 2];
    }
    center.divideScalar(groupVertCount);

    // Step 4: Project vertices onto face plane and find UV bounds
    const projections: { u: number; v: number }[] = [];
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;

    for (let i = 0; i < groupVertCount; i++) {
      const base = (vertexOffset + i) * 3;
      const dx = newPositions[base] - center.x;
      const dy = newPositions[base + 1] - center.y;
      const dz = newPositions[base + 2] - center.z;
      const pu = dx * tangent.x + dy * tangent.y + dz * tangent.z;
      const pv = dx * bitangent.x + dy * bitangent.y + dz * bitangent.z;
      projections.push({ u: pu, v: pv });
      minU = Math.min(minU, pu);
      maxU = Math.max(maxU, pu);
      minV = Math.min(minV, pv);
      maxV = Math.max(maxV, pv);
    }

    // Step 5: Compute UV mapping with aspect ratio preservation
    // This prevents the number from being stretched on non-square faces
    const rangeU = maxU - minU || 1;
    const rangeV = maxV - minV || 1;
    const maxRange = Math.max(rangeU, rangeV);
    const padU = (maxRange - rangeU) / 2;
    const padV = (maxRange - rangeV) / 2;
    const padding = 0.05;
    const scale = 1 - 2 * padding;

    // Step 6: Write UV coordinates directly from projected positions
    for (let i = 0; i < groupVertCount; i++) {
      const uvBase = (vertexOffset + i) * 2;
      const p = projections[i];
      uvArray[uvBase] = padding + ((p.u - minU + padU) / maxRange) * scale;
      uvArray[uvBase + 1] = padding + ((p.v - minV + padV) / maxRange) * scale;
    }

    vertexOffset += groupVertCount;
  }

  // Build geometry
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(newPositions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
  geometry.computeVertexNormals();

  // Add material groups
  let groupStart = 0;
  for (let i = 0; i < faceGroups.length; i++) {
    const vertCount = faceGroups[i].triIndices.length * 3;
    geometry.addGroup(groupStart, vertCount, i);
    groupStart += vertCount;
  }

  return { geometry, faceNormals: faceGroups.map(g => g.normal) };
}

// ====== Create base geometry for each die type ======
function createBaseGeometry(key: DieTypeKey): THREE.BufferGeometry {
  switch (key) {
    case 'd4': return new THREE.TetrahedronGeometry(0.8, 0);
    case 'd6': return new THREE.BoxGeometry(1, 1, 1);
    case 'd8': return new THREE.OctahedronGeometry(0.7, 0);
    case 'd10': return createD10Geometry();
    case 'd12': return new THREE.DodecahedronGeometry(0.72, 0);
    case 'd20': return new THREE.IcosahedronGeometry(0.72, 0);
  }
}

function createD10Geometry(): THREE.BufferGeometry {
  const H = 0.85;
  const R = 0.65;
  const vertices: number[] = [];
  const indices: number[] = [];

  // v0 = top apex, v1 = bottom apex
  vertices.push(0, H, 0); // 0
  vertices.push(0, -H, 0); // 1

  // 5 equatorial vertices
  for (let i = 0; i < 5; i++) {
    const angle = (Math.PI * 2 * i) / 5 - Math.PI / 2;
    vertices.push(R * Math.cos(angle), 0, R * Math.sin(angle)); // 2+i
  }

  // Top faces (5 triangles): winding gives outward normals
  for (let i = 0; i < 5; i++) {
    indices.push(0, 2 + (i + 1) % 5, 2 + i);
  }

  // Bottom faces (5 triangles)
  for (let i = 0; i < 5; i++) {
    indices.push(1, 2 + i, 2 + (i + 1) % 5);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// ====== Public API: Create die mesh ======
export function createDieMesh(config: DieTypeConfig): DieMeshData {
  if (config.key === 'd6') {
    return createD6Mesh();
  }

  const baseGeo = createBaseGeometry(config.key);
  const { geometry, faceNormals } = buildPolyDieGeometry(baseGeo);
  baseGeo.dispose();

  // Assign face values: 1..N
  const faceValues = faceNormals.map((_, i) => i + 1);

  // Create materials
  const materials = faceNormals.map((_, i) => {
    const value = faceValues[i];
    const texture = createPolyFaceTexture(value, config.color, config.numberColor, config.key);
    return new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.3,
      metalness: 0.05,
      side: THREE.FrontSide,
    });
  });

  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return { mesh, faceNormals, faceValues, detectMethod: config.detectMethod };
}

function createD6Mesh(): DieMeshData {
  const materials = D6_FACE_VALUES.map(value => {
    const texture = createD6FaceTexture(value);
    return new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.25,
      metalness: 0.03,
    });
  });

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    faceNormals: [...D6_FACE_AXES],
    faceValues: [...D6_FACE_VALUES],
    detectMethod: 'top',
  };
}

// ====== Public API: Create physics body ======
export function createDieBody(
  key: DieTypeKey,
  position: CANNON.Vec3,
  diceMaterial: CANNON.Material
): CANNON.Body {
  if (key === 'd6') {
    return new CANNON.Body({
      mass: 1,
      shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)),
      material: diceMaterial,
      position: position.clone(),
      linearDamping: 0.15,
      angularDamping: 0.15,
    });
  }

  const baseGeo = createBaseGeometry(key);
  const nonIndexed = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo;
  const posAttr = nonIndexed.getAttribute('position');

  // Extract unique vertices
  const uniqueVerts: { x: number; y: number; z: number }[] = [];
  const vertexMap = new Map<string, number>();

  function getVertKey(x: number, y: number, z: number): string {
    return `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
  }

  function getVertIndex(x: number, y: number, z: number): number {
    const key = getVertKey(x, y, z);
    if (vertexMap.has(key)) return vertexMap.get(key)!;
    const idx = uniqueVerts.length;
    uniqueVerts.push({ x, y, z });
    vertexMap.set(key, idx);
    return idx;
  }

  const triangleCount = posAttr.count / 3;
  const faces: number[][] = [];

  for (let i = 0; i < triangleCount; i++) {
    const ax = posAttr.getX(i * 3);
    const ay = posAttr.getY(i * 3);
    const az = posAttr.getZ(i * 3);
    const bx = posAttr.getX(i * 3 + 1);
    const by = posAttr.getY(i * 3 + 1);
    const bz = posAttr.getZ(i * 3 + 1);
    const cx = posAttr.getX(i * 3 + 2);
    const cy = posAttr.getY(i * 3 + 2);
    const cz = posAttr.getZ(i * 3 + 2);

    const ai = getVertIndex(ax, ay, az);
    const bi = getVertIndex(bx, by, bz);
    const ci = getVertIndex(cx, cy, cz);
    faces.push([ai, bi, ci]);
  }

  nonIndexed.dispose();
  baseGeo.dispose();

  const cannonVerts = uniqueVerts.map(v => new CANNON.Vec3(v.x, v.y, v.z));
  const shape = new CANNON.ConvexPolyhedron({ vertices: cannonVerts, faces });

  return new CANNON.Body({
    mass: 1,
    shape,
    material: diceMaterial,
    position: position.clone(),
    linearDamping: 0.15,
    angularDamping: 0.15,
  });
}

// ====== Public API: Detect result ======
export function detectDieResult(data: DieMeshData): number {
  const { mesh, faceNormals, faceValues, detectMethod } = data;
  const targetDir = detectMethod === 'bottom'
    ? new THREE.Vector3(0, -1, 0) // find face pointing DOWN
    : new THREE.Vector3(0, 1, 0);  // find face pointing UP

  let bestDot = -Infinity;
  let bestIdx = 0;

  for (let i = 0; i < faceNormals.length; i++) {
    const worldNormal = faceNormals[i].clone().applyQuaternion(mesh.quaternion);
    const dot = worldNormal.dot(targetDir);
    if (dot > bestDot) {
      bestDot = dot;
      bestIdx = i;
    }
  }

  return faceValues[bestIdx];
}

// ====== Table texture ======
export function createTableTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base green with smooth radial gradient for depth
  const baseGrad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.72);
  baseGrad.addColorStop(0, '#1d7a42');
  baseGrad.addColorStop(1, '#165a30');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft felt-like noise using larger random blobs
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 2 + Math.random() * 4;
    const bright = Math.random() > 0.5;
    const alpha = Math.random() * 0.025;
    ctx.fillStyle = bright ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Use linear filtering to avoid pixel-level noise artifacts
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  return texture;
}
