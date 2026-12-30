export type Vec3 = [number, number, number];

const KEYS: { t: number; pos: Vec3; target: Vec3 }[] = [
  { t: 0.0, pos: [-3.2, 0.3, -3.2], target: [-2.0, 0.0, -2.0] },
  { t: 0.25, pos: [-1.5, 0.25, -1.5], target: [0.5, 0.0, 0.5] },
  { t: 0.5, pos: [0.0, 1.2, -2.0], target: [0.0, 0.0, 1.5] },
  { t: 0.75, pos: [0.5, 3.5, -1.0], target: [0.5, 0.0, 1.0] },
  { t: 1.0, pos: [0.0, 7.0, 0.1], target: [0.0, 0.0, 0.0] },
];

export const POSES: Record<string, { pos: Vec3; target: Vec3 }> = {
  close: { pos: [-0.4, 0.22, -0.6], target: [0.1, 0.0, -0.2] },
  mid: { pos: [-1.5, 1.4, -2.5], target: [0.0, 0.0, 0.5] },
  far: { pos: [0.0, 6.5, -3.0], target: [0.0, 0.0, 0.0] },
};

const lerp3 = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const variantKeys = (variant: number) => {
  if (variant === 0) return KEYS;
  const r = rng(variant * 7919);
  return KEYS.map((k) => {
    const hs = 0.7 + 0.7 * r();
    const dx = (r() - 0.5) * 3;
    const dz = (r() - 0.5) * 3;
    const tx = (r() - 0.5) * 2;
    const tz = (r() - 0.5) * 2;
    return { t: k.t, pos: [k.pos[0] + dx, Math.max(0.15, k.pos[1] * hs), k.pos[2] + dz] as Vec3, target: [k.target[0] + tx, k.target[1], k.target[2] + tz] as Vec3 };
  });
};

export function pathPose(u: number, variant = 0) {
  const KEYS = variantKeys(variant);
  const x = Math.min(Math.max(u, 0), 1);
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].t < x) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const f0 = (x - a.t) / (b.t - a.t);
  const f = f0 * f0 * (3 - 2 * f0);
  return { pos: lerp3(a.pos, b.pos, f), target: lerp3(a.target, b.target, f) };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function viewProjection(pos: Vec3, target: Vec3, aspect: number, fovY = (60 * Math.PI) / 180): Float32Array {
  const f = norm(sub(target, pos));
  const s = norm(cross(f, [0, 1, 0]));
  const u = cross(s, f);
  const view = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, pos), -dot(u, pos), dot(f, pos), 1];
  const near = 0.02;
  const far = 100;
  const t = 1 / Math.tan(fovY / 2);
  const proj = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, far / (near - far), -1, 0, 0, (far * near) / (near - far), 0];
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += proj[k * 4 + r] * view[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}
