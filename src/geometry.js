import * as THREE from 'three';

const FACE_UP = [0, 1, 0];

/**
 * A tiny indexed-free geometry accumulator. Everything that shares a material
 * (all the brick towers, every tree trunk, all sign boards, ...) can be merged
 * into one draw call, which keeps a few hundred buildings comfortably fast.
 */
export class MeshBatch {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
  }

  get vertexCount() {
    return this.positions.length / 3;
  }

  quad(p0, p1, p2, p3, normal, uv0, uv1, uv2, uv3, c0, c1, c2, c3) {
    const { positions, normals, uvs, colors } = this;
    positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let i = 0; i < 6; i++) normals.push(...normal);
    uvs.push(...uv0, ...uv1, ...uv2, ...uv0, ...uv2, ...uv3);
    colors.push(...c0, ...c1, ...c2, ...c0, ...c2, ...c3);
  }

  /**
   * Four wall planes, no top or bottom. UVs are tied to world scale so window
   * modules stay consistent between narrow shops and wide towers.
   */
  addBuildingWalls({
    x, z, width, depth, baseY, height,
    tile = 25.6, tileX = null, tileY = null, uOffset = 0, vOffset = 0, tint = 1,
    bottomShade = 0.79, topShade = 1,
  }) {
    const tileU = tileX ?? tile;
    const tileV = tileY ?? tile;
    const faces = [
      { u: [1, 0, 0], n: [0, 0, 1], span: width, off: depth / 2 },
      { u: [-1, 0, 0], n: [0, 0, -1], span: width, off: depth / 2 },
      { u: [0, 0, -1], n: [1, 0, 0], span: depth, off: width / 2 },
      { u: [0, 0, 1], n: [-1, 0, 0], span: depth, off: width / 2 },
    ];
    const bottom = [tint * bottomShade, tint * bottomShade, tint * bottomShade];
    const top = [tint * topShade, tint * topShade, tint * topShade];
    const v0 = baseY / tileV + vOffset;
    const v1 = (baseY + height) / tileV + vOffset;
    for (const face of faces) {
      const fx = x + face.n[0] * face.off;
      const fz = z + face.n[2] * face.off;
      const half = face.span / 2;
      const ax = face.u[0] * half;
      const az = face.u[2] * half;
      const p0 = [fx - ax, baseY, fz - az];
      const p1 = [fx + ax, baseY, fz + az];
      const p2 = [fx + ax, baseY + height, fz + az];
      const p3 = [fx - ax, baseY + height, fz - az];
      const u0 = uOffset;
      const u1 = uOffset + face.span / tileU;
      this.quad(
        p0, p1, p2, p3, face.n,
        [u0, v0], [u1, v0], [u1, v1], [u0, v1],
        bottom, bottom, top, top,
      );
    }
  }

  addSolidBox(x, y0, z, width, height, depth, color, { topColor = color, bottomColor = null, yaw = 0 } = {}) {
    const hw = width / 2;
    const hd = depth / 2;
    const y1 = y0 + height;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    // Rotate corners and normals around the box centre. With yaw = 0 this is
    // the original axis-aligned box, so axis-aligned props keep their geometry.
    const point = (px, py, pz) => {
      const dx = px - x;
      const dz = pz - z;
      return [x + dx * c + dz * s, py, z - dx * s + dz * c];
    };
    const normal = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
    const faces = [
      {
        u: [1, 0, 0], n: [0, 0, 1],
        p0: [x - hw, y0, z + hd], p1: [x + hw, y0, z + hd],
        p2: [x + hw, y1, z + hd], p3: [x - hw, y1, z + hd],
      },
      {
        u: [-1, 0, 0], n: [0, 0, -1],
        p0: [x + hw, y0, z - hd], p1: [x - hw, y0, z - hd],
        p2: [x - hw, y1, z - hd], p3: [x + hw, y1, z - hd],
      },
      {
        u: [0, 0, -1], n: [1, 0, 0],
        p0: [x + hw, y0, z + hd], p1: [x + hw, y0, z - hd],
        p2: [x + hw, y1, z - hd], p3: [x + hw, y1, z + hd],
      },
      {
        u: [0, 0, 1], n: [-1, 0, 0],
        p0: [x - hw, y0, z - hd], p1: [x - hw, y0, z + hd],
        p2: [x - hw, y1, z + hd], p3: [x - hw, y1, z - hd],
      },
    ];
    for (const face of faces) {
      this.quad(
        point(...face.p0), point(...face.p1), point(...face.p2), point(...face.p3),
        normal(...face.n),
        [0, 0], [1, 0], [1, 1], [0, 1],
        color, color, color, color,
      );
    }
    const top = topColor;
    this.quad(
      point(x - hw, y1, z + hd), point(x + hw, y1, z + hd),
      point(x + hw, y1, z - hd), point(x - hw, y1, z - hd),
      FACE_UP,
      [0, 0], [1, 0], [1, 1], [0, 1],
      top, top, top, top,
    );
    if (bottomColor) {
      this.quad(
        point(x - hw, y0, z - hd), point(x + hw, y0, z - hd),
        point(x + hw, y0, z + hd), point(x - hw, y0, z + hd),
        [0, -1, 0],
        [0, 0], [1, 0], [1, 1], [0, 1],
        bottomColor, bottomColor, bottomColor, bottomColor,
      );
    }
  }

  addTop(x, z, width, depth, y, color, uScale = 1) {
    const hw = width / 2;
    const hd = depth / 2;
    this.quad(
      [x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y, z - hd], [x - hw, y, z - hd],
      FACE_UP,
      [x * uScale, z * uScale], [(x + width) * uScale, z * uScale],
      [(x + width) * uScale, (z - depth) * uScale], [x * uScale, (z - depth) * uScale],
      color, color, color, color,
    );
  }

  addWorldPlane(x, z, width, depth, y, color, uScale = 1) {
    const hw = width / 2;
    const hd = depth / 2;
    this.quad(
      [x - hw, y, z - hd], [x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y, z - hd],
      FACE_UP,
      [(x - hw) * uScale, (z - hd) * uScale], [(x - hw) * uScale, (z + hd) * uScale],
      [(x + hw) * uScale, (z + hd) * uScale], [(x + hw) * uScale, (z - hd) * uScale],
      color, color, color, color,
    );
  }

  addSign(cx, cy, cz, normal, width, height, uv, offset = 0.06) {
    const u = normal[0] !== 0 ? [0, 0, normal[0] > 0 ? -1 : 1] : [normal[2] > 0 ? 1 : -1, 0, 0];
    const fx = cx + normal[0] * offset;
    const fz = cz + normal[2] * offset;
    const half = width / 2;
    const ax = u[0] * half;
    const az = u[2] * half;
    const p0 = [fx - ax, cy - height / 2, fz - az];
    const p1 = [fx + ax, cy - height / 2, fz + az];
    const p2 = [fx + ax, cy + height / 2, fz + az];
    const p3 = [fx - ax, cy + height / 2, fz - az];
    const c = [1, 1, 1];
    this.quad(
      p0, p1, p2, p3, normal,
      [uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1],
      c, c, c, c,
    );
  }

  build() {
    if (this.positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export function makeMesh(batch, material, { castShadow = true, receiveShadow = true } = {}) {
  const geometry = batch.build();
  if (!geometry) return null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export function addLampGeometry(batch, x, y, z, yaw, color = 0x2e3535) {
  // Local arm points along +X. Rotate the whole assembly around Y so every
  // box (not just its centre) faces the street on both avenue directions.
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const rotate = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const part = (lx, ly, lz, width, height, depth, tint) => {
    const [px, pz] = rotate(lx, lz);
    batch.addSolidBox(px, y + ly, pz, width, height, depth, tint, { yaw });
  };

  part(0, 0, 0, 0.14, 4.15, 0.14, [0.16, 0.18, 0.18]);
  part(0, 3.9, 0, 0.32, 0.24, 0.32, [0.13, 0.15, 0.15]);
  part(0.46, 4.08, 0, 0.96, 0.09, 0.1, [0.13, 0.15, 0.15]);
  part(0.94, 4.01, 0, 0.5, 0.15, 0.28, [0.12, 0.14, 0.14]);
  const [hx, hz] = rotate(0.94, 0);
  return { x: hx, y: y + 3.98, z: hz, yaw };
}

export function addBenchGeometry(batch, x, z, yaw, y = 0.18) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const point = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const wood = [0.42, 0.29, 0.18];
  const metal = [0.13, 0.16, 0.15];
  for (let i = 0; i < 3; i++) {
    const [px, pz] = point(0, -0.15 + i * 0.17);
    batch.addSolidBox(px, y + 0.45, pz, 1.8, 0.065, 0.13, wood, { yaw });
  }
  for (let i = 0; i < 2; i++) {
    const [px, pz] = point(0, 0.31 + i * 0.11);
    batch.addSolidBox(px, y + 0.72 + i * 0.11, pz, 1.8, 0.07, 0.1, wood, { yaw });
  }
  for (const side of [-0.68, 0.68]) {
    const [lx, lz] = point(side, 0.1);
    // The lower leg carries all three seat slats.
    batch.addSolidBox(lx, y, lz, 0.09, 0.45, 0.55, metal, { yaw });
    // The upper support sits further back and is deep enough to overlap both
    // backrest slats, so the backrest is actually connected to the frame.
    const [bx, bz] = point(side, 0.36);
    batch.addSolidBox(bx, y + 0.45, bz, 0.09, 0.56, 0.24, metal, { yaw });
  }
}
