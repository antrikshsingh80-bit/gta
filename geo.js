/* Geometry batching: accumulate verts per texture-name, merge into one
   THREE.BufferGeometry + MeshStandardMaterial each (vertex colors for tint). */
import * as THREE from 'three';
import { mat } from '../core/textures.js';

const v3 = a => ({ x: a[0], y: a[1], z: a[2] });

export class Batch {
  constructor() { this.pos = []; this.uv = []; this.nrm = []; this.col = []; this.idx = []; this.n = 0; }
  vert(p, n, uv, c) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    this.col.push(c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1);
    return this.n++;
  }
  idxPush(a, b, c) { this.idx.push(a, b, c); }
  tri(a, b, c, n, uva, uvb, uvc, col) {
    const i0 = this.vert(a, n, uva, col), i1 = this.vert(b, n, uvb, col), i2 = this.vert(c, n, uvc, col);
    this.idx.push(i0, i1, i2);
  }
  /* p0..p3 CCW; uv tile counts across each edge */
  quad(p0, p1, p2, p3, u1, v1, u2, v2, n, col) {
    const i0 = this.vert(p0, n, [0, 0], col);
    const i1 = this.vert(p1, n, [u1, 0], col);
    const i2 = this.vert(p2, n, [u1, v1], col);
    const i3 = this.vert(p3, n, [0, v1], col);
    this.idx.push(i0, i1, p2 === p3 ? i2 : i2, i0, i2, i3);
  }
  /* axis-aligned (or yawed) box, centered cx,cy,cz. tm = texture meters per tile */
  box(cx, cy, cz, w, h, d, tm, col, yaw = 0) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const R = (x, z) => [cx + x * c + z * s, cz - x * s + z * c];
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => R(x, z));
    const u0 = 0, u1 = w / tm, v0 = 0, v1 = h / tm;
    const y0 = cy - hh, y1 = cy + hh;
    // +Z/-Z/+X/-X faces (with yaw, faces rotate: front = side facing +z local)
    const faceN = (i) => {
      // edge i -> i+1 gives the face; outward normal = cross
      const a = corners[i], b = corners[(i + 1) % 4];
      const ex = b[0] - a[0], ez = b[1] - a[1];
      // outward for CCW-in-xz viewed from above? our corners are CCW from above (y down?) — normalize by testing center
      let nx = ez, nz = -ex;
      const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz;
      if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
      return [nx, 0, nz];
    };
    for (let i = 0; i < 4; i++) {
      let a = corners[i], b = corners[(i + 1) % 4];
      const n = faceN(i);
      // winding normal of (a,y0)->(b,y0)->(b,y1)->(a,y1) is (-ez,0,ex);
      // if it disagrees with the outward normal, reverse the edge (UVs stay
      // oriented bottom→top, u along the edge — never flips windows upside down)
      const ex = b[0] - a[0], ez = b[1] - a[1];
      if ((-ez) * n[0] + ex * n[2] < 0) { const t = a; a = b; b = t; }
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const uw = len / tm;
      const p0 = [a[0], y0, a[1]], p1 = [b[0], y0, b[1]], p2 = [b[0], y1, b[1]], p3 = [a[0], y1, a[1]];
      const i0 = this.vert(p0, n, [0, 0], col), i1 = this.vert(p1, n, [uw, 0], col),
        i2 = this.vert(p2, n, [uw, v1], col), i3 = this.vert(p3, n, [0, v1], col);
      this.idx.push(i0, i2, i1, i0, i3, i2);
    }
    // top + bottom
    const nU = [0, 1, 0], nD = [0, -1, 0];
    const uw = w / tm, vd = d / tm;
    let t0 = this.vert([corners[0][0], y1, corners[0][1]], nU, [0, 0], col);
    let t1 = this.vert([corners[1][0], y1, corners[1][1]], nU, [uw, 0], col);
    let t2 = this.vert([corners[2][0], y1, corners[2][1]], nU, [uw, vd], col);
    let t3 = this.vert([corners[3][0], y1, corners[3][1]], nU, [0, vd], col);
    this.idx.push(t0, t2, t1, t0, t3, t2);
    let b0 = this.vert([corners[0][0], y0, corners[0][1]], nD, [0, 0], col);
    let b1 = this.vert([corners[3][0], y0, corners[3][1]], nD, [uw, 0], col);
    let b2 = this.vert([corners[2][0], y0, corners[2][1]], nD, [uw, vd], col);
    let b3 = this.vert([corners[1][0], y0, corners[1][1]], nD, [0, vd], col);
    this.idx.push(b0, b2, b1, b0, b3, b2);
  }
  /* horizontal quad at height y (CCW from above → up normal) */
  plane(cx, y, cz, w, d, tm, col) {
    const hw = w / 2, hd = d / 2, uw = w / tm, vd = d / tm;
    const n = [0, 1, 0];
    const i0 = this.vert([cx - hw, y, cz + hd], n, [0, vd], col);
    const i1 = this.vert([cx + hw, y, cz + hd], n, [uw, vd], col);
    const i2 = this.vert([cx + hw, y, cz - hd], n, [uw, 0], col);
    const i3 = this.vert([cx - hw, y, cz - hd], n, [0, 0], col);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }
  cyl(cx, cy, cz, r0, h, seg, tm, col, r1) {
    r1 = r1 === undefined ? r0 : r1;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r0, z0 = cz + Math.sin(a0) * r0;
      const x1 = cx + Math.cos(a1) * r0, z1 = cz + Math.sin(a1) * r0;
      const x0b = cx + Math.cos(a0) * r1, z0b = cz + Math.sin(a0) * r1;
      const x1b = cx + Math.cos(a1) * r1, z1b = cz + Math.sin(a1) * r1;
      const n0 = [Math.cos(a0), 0, Math.sin(a0)], n1 = [Math.cos(a1), 0, Math.sin(a1)];
      const w0 = Math.max(0.1, r0 * 2 * Math.PI / seg / tm), w1 = Math.max(0.1, r1 * 2 * Math.PI / seg / tm);
      const i0 = this.vert([x0, cy, z0], n0, [0, 0], col);
      const i1 = this.vert([x1, cy, z1], n1, [w0, 0], col);
      const i2 = this.vert([x1b, cy + h, z1b], n1, [w1, h / tm], col);
      const i3 = this.vert([x0b, cy + h, z0b], n0, [0, h / tm], col);
      this.idx.push(i0, i1, i2, i0, i2, i3);
      // cap top
      const tc = this.vert([cx, cy + h, cz], [0, 1, 0], [0.5, 0.5], col);
      const ta = this.vert([x0b, cy + h, z0b], [0, 1, 0], [Math.cos(a0) * 0.4 + 0.5, Math.sin(a0) * 0.4 + 0.5], col);
      const tb = this.vert([x1b, cy + h, z1b], [0, 1, 0], [Math.cos(a1) * 0.4 + 0.5, Math.sin(a1) * 0.4 + 0.5], col);
      this.idx.push(tc, ta, tb);
    }
  }
  /* pitched roof: ridge along local X (2 slope quads + 2 gable triangles) */
  roof(cx, cy, cz, w, d, h, tm, col, yaw = 0) {
    const hw = w / 2, hd = d / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const R = (x, z) => [cx + x * c + z * s, cz - x * s + z * c];
    const a = R(-hw, -hd), b = R(hw, -hd), cp = R(hw, hd), dp = R(-hw, hd);
    const r0 = R(-hw, 0), r1 = R(hw, 0);
    const yb = cy, yr = cy + h;
    const P = (p, y) => [p[0], y, p[1]];
    const emit4 = (v0, v1, v2, v3, n, uv0, uv1, uv2, uv3) => {
      const i0 = this.vert(v0, n, uv0, col), i1 = this.vert(v1, n, uv1, col),
        i2 = this.vert(v2, n, uv2, col), i3 = this.vert(v3, n, uv3, col);
      this.idx.push(i0, i1, i2, i0, i2, i3);
    };
    const uw = w / tm, vh = Math.hypot(hd, h) / tm;
    // -Z slope: order a→r0→r1→b gives outward normal (0,+,-)
    emit4(P(a, yb), P(r0, yr), P(r1, yr), P(b, yb), vnorm([0, h, -hd]),
      [0, 0], [0, vh], [uw, vh], [uw, 0]);
    // +Z slope: c2→r1→r0→d2 gives outward (0,+,+)
    emit4(P(cp, yb), P(r1, yr), P(r0, yr), P(dp, yb), vnorm([0, h, hd]),
      [0, 0], [0, vh], [uw, vh], [uw, 0]);
    // gable ends: +X triangle b→r1→c2 (normal +X), -X triangle a→dp→r0 (normal -X)
    const tri3 = (v0, v1, v2, n, u0, u1, u2) => {
      const i0 = this.vert(v0, n, u0, col), i1 = this.vert(v1, n, u1, col), i2 = this.vert(v2, n, u2, col);
      this.idx.push(i0, i1, i2);
    };
    tri3(P(b, yb), P(r1, yr), P(cp, yb), [1, 0, 0], [0, 0], [uw / 2, vh], [uw, 0]);
    tri3(P(a, yb), P(dp, yb), P(r0, yr), [-1, 0, 0], [0, 0], [uw, 0], [uw / 2, vh]);
  }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function vnorm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export class WorldBuilder {
  constructor() { this.batches = new Map(); }
  b(name) {
    let g = this.batches.get(name);
    if (!g) { g = new Batch(); this.batches.set(name, g); }
    return g;
  }
  build(scene, { cast = true, receive = true } = {}) {
    const meshes = new Map();
    for (const [name, batch] of this.batches) {
      if (!batch.idx.length) continue;
      const geo = batch.toGeometry();
      const material = mat(name, { vertexColors: true });
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      mesh.matrixAutoUpdate = false;
      mesh.name = name;
      scene.add(mesh);
      meshes.set(name, mesh);
    }
    this.batches.clear();
    return meshes;
  }
}
