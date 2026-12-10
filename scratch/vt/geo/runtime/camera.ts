export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

export const lookAt = (eye: Vec3, target: Vec3): Mat4 => {
  let f: Vec3 = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
  const fl = Math.hypot(...f);
  f = [f[0] / fl, f[1] / fl, f[2] / fl];
  let s: Vec3 = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0];
  s = [-f[2], 0, f[0]];
  const sl = Math.hypot(...s) || 1;
  s = [s[0] / sl, s[1] / sl, s[2] / sl];
  const u: Vec3 = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
  const m = new Float32Array(16);
  m[0] = s[0]; m[4] = s[1]; m[8] = s[2];
  m[1] = u[0]; m[5] = u[1]; m[9] = u[2];
  m[2] = -f[0]; m[6] = -f[1]; m[10] = -f[2];
  m[12] = -(s[0] * eye[0] + s[1] * eye[1] + s[2] * eye[2]);
  m[13] = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
  m[14] = f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2];
  m[15] = 1;
  return m;
};

export const perspective = (fovY: number, aspect: number, near: number, far: number): Mat4 => {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = far / (near - far);
  m[11] = -1;
  m[14] = (far * near) / (near - far);
  return m;
};

export const multiply = (a: Mat4, b: Mat4): Mat4 => {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = s;
  }
  return out;
};

export const frustumPlanes = (m: Mat4): Float32Array => {
  const row = (r: number) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
  const sum = (a: number[], b: number[], s: number) => a.map((v, i) => v + s * b[i]);
  const planes = [sum(r3, r0, 1), sum(r3, r0, -1), sum(r3, r1, 1), sum(r3, r1, -1), r2, sum(r3, r2, -1)];
  const out = new Float32Array(24);
  planes.forEach((p, i) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    out.set([p[0] / l, p[1] / l, p[2] / l, p[3] / l], i * 4);
  });
  return out;
};

export interface Pose {
  eye: Vec3;
  target: Vec3;
}

export interface Frame extends Pose {
  viewProj: Mat4;
  planes: Float32Array;
  fovY: number;
  height: number;
}

export const FOV = (50 * Math.PI) / 180;

export const makeFrame = (pose: Pose, width: number, height: number): Frame => {
  const view = lookAt(pose.eye, pose.target);
  const proj = perspective(FOV, width / height, 0.1, 600);
  const viewProj = multiply(proj, view);
  return { ...pose, viewProj, planes: frustumPlanes(viewProj), fovY: FOV, height };
};

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export const pathPose = (u: number, focus: Vec3): Pose => {
  const a = smooth(clamp01(u / 0.3));
  const o = clamp01((u - 0.3) / 0.4);
  const b = smooth(clamp01((u - 0.7) / 0.3));
  const logDist = Math.log(120) * (1 - a) + Math.log(5) * a;
  const dist = Math.exp(logDist * (1 - b) + Math.log(110) * b);
  const az = ((200 + 360 * o + 40 * a) * Math.PI) / 180;
  const el = ((28 - 10 * smooth(o) + 20 * b) * Math.PI) / 180;
  const drift: Vec3 = [Math.sin(o * Math.PI) * 4, 0, Math.cos(o * Math.PI * 1.5) * 3];
  const target: Vec3 = [focus[0] + drift[0], focus[1], focus[2] + drift[2]];
  const eye: Vec3 = [target[0] + dist * Math.cos(el) * Math.sin(az), target[1] + dist * Math.sin(el), target[2] + dist * Math.cos(el) * Math.cos(az)];
  return { eye, target };
};

export const distanceToBox = (p: Vec3, lo: Vec3, hi: Vec3) => {
  const dx = Math.max(lo[0] - p[0], 0, p[0] - hi[0]);
  const dy = Math.max(lo[1] - p[1], 0, p[1] - hi[1]);
  const dz = Math.max(lo[2] - p[2], 0, p[2] - hi[2]);
  return Math.hypot(dx, dy, dz);
};

export const boxInFrustum = (planes: Float32Array, lo: Vec3, hi: Vec3) => {
  for (let i = 0; i < 6; i++) {
    const nx = planes[i * 4], ny = planes[i * 4 + 1], nz = planes[i * 4 + 2], d = planes[i * 4 + 3];
    const px = nx >= 0 ? hi[0] : lo[0];
    const py = ny >= 0 ? hi[1] : lo[1];
    const pz = nz >= 0 ? hi[2] : lo[2];
    if (nx * px + ny * py + nz * pz + d < 0) return false;
  }
  return true;
};
