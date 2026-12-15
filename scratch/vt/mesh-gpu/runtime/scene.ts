import { type Frame, type Pose, type Vec3, FOV, frustumPlanes, lookAt, multiply, perspective } from '../../geo/runtime/camera';

export interface Placement {
  index: number;
  model: Float32Array;
  rotation: number[];
  translation: Vec3;
  mirror: boolean;
  quarterTurns: number;
}

export interface SceneSpec {
  pitch: number;
  low: number;
  look: number;
  orbitRadius: number;
  orbitAhead: number;
  orbitY: number;
  pivot: Vec3;
  near: number;
  minFar: number;
}

export const SPECS: Record<string, SceneSpec> = {
  coast_rocks_01: { pitch: 50, low: 3.3, look: 60, orbitRadius: 7, orbitAhead: 8, orbitY: 0.2, pivot: [-2.3982, 0, -5.6342], near: 0.2, minFar: 600 },
  coast_rocks_05: { pitch: 4, low: 1.5, look: 4.8, orbitRadius: 0.7, orbitAhead: 0.65, orbitY: 0.4, pivot: [0.168, 0, -0.228], near: 0.016, minFar: 48 },
};
export let spec: SceneSpec = SPECS.coast_rocks_01;
export const setAsset = (name: string) => {
  spec = SPECS[name];
  if (!spec) throw new Error(`unknown asset ${name}`);
};

export const gridSide = (k: number) => Math.ceil(Math.sqrt(k));
export const sceneExtent = (k: number) => gridSide(k) * spec.pitch;

export function placeCopies(k: number, pivot: Vec3): Placement[] {
  const side = gridSide(k);
  const out: Placement[] = [];
  for (let n = 0; n < k; n++) {
    const i = n % side;
    const j = Math.floor(n / side);
    const quarterTurns = (i * 7 + j * 3) % 4;
    const mirror = (i + j) % 2 === 1;
    const a = (quarterTurns * Math.PI) / 2;
    const c = Math.round(Math.cos(a));
    const s = Math.round(Math.sin(a));
    const m = mirror ? -1 : 1;
    // R = Ry(a) * diag(m, 1, 1); columns of R:
    const col0: Vec3 = [c * m, 0, -s * m];
    const col1: Vec3 = [0, 1, 0];
    const col2: Vec3 = [s, 0, c];
    const center: Vec3 = [(i - (side - 1) / 2) * spec.pitch, 0, (j - (side - 1) / 2) * spec.pitch];
    const rp: Vec3 = [col0[0] * pivot[0] + col2[0] * pivot[2], 0, col0[2] * pivot[0] + col2[2] * pivot[2]];
    const t: Vec3 = [center[0] - rp[0], 0, center[2] - rp[2]];
    const model = new Float32Array([...col0, 0, ...col1, 0, ...col2, 0, ...t, 1]);
    out.push({ index: n, model, rotation: [...col0, ...col1, ...col2], translation: t, mirror, quarterTurns });
  }
  return out;
}

export const copyTable = (placements: Placement[]) => {
  const data = new Float32Array(placements.length * 16);
  placements.forEach((p, n) => data.set(p.model, n * 16));
  return data;
};

export const worldBox = (p: Placement, lo: Vec3, hi: Vec3): { lo: Vec3; hi: Vec3 } => {
  const wlo: Vec3 = [Infinity, Infinity, Infinity];
  const whi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let corner = 0; corner < 8; corner++) {
    const x = corner & 1 ? hi[0] : lo[0];
    const y = corner & 2 ? hi[1] : lo[1];
    const z = corner & 4 ? hi[2] : lo[2];
    const w = [0, 1, 2].map((r) => p.model[r] * x + p.model[4 + r] * y + p.model[8 + r] * z + p.model[12 + r]);
    for (let r = 0; r < 3; r++) {
      wlo[r] = Math.min(wlo[r], w[r]);
      whi[r] = Math.max(whi[r], w[r]);
    }
  }
  return { lo: wlo, hi: whi };
};

export interface LocalFrame {
  eye: Vec3;
  planes: Float32Array;
  fovY: number;
  height: number;
}

export const localFrame = (frame: Frame, p: Placement): LocalFrame => {
  const m = p.model;
  const d: Vec3 = [frame.eye[0] - m[12], frame.eye[1] - m[13], frame.eye[2] - m[14]];
  const rt = (v: number[]): Vec3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[4] * v[0] + m[5] * v[1] + m[6] * v[2], m[8] * v[0] + m[9] * v[1] + m[10] * v[2]];
  const planes = new Float32Array(24);
  for (let i = 0; i < 6; i++) {
    const n = [frame.planes[i * 4], frame.planes[i * 4 + 1], frame.planes[i * 4 + 2]];
    const dd = frame.planes[i * 4 + 3];
    const ln = rt(n);
    planes.set([ln[0], ln[1], ln[2], dd + n[0] * m[12] + n[1] * m[13] + n[2] * m[14]], i * 4);
  }
  return { eye: rt(d), planes, fovY: frame.fovY, height: frame.height };
};

export const makeSceneFrame = (pose: Pose, width: number, height: number, far: number): Frame => {
  const view = lookAt(pose.eye, pose.target);
  const proj = perspective(FOV, width / height, spec.near, far);
  const viewProj = multiply(proj, view);
  return { ...pose, viewProj, planes: frustumPlanes(viewProj), fovY: FOV, height };
};

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];


export function scenePose(u: number, k: number): Pose {
  const L = sceneExtent(k);
  const LOW = spec.low;
  const sc = spec.pitch / 50;
  const heading: Vec3 = [Math.SQRT1_2, 0, -Math.SQRT1_2];
  const side: Vec3 = [Math.SQRT1_2, 0, Math.SQRT1_2];
  const startEye: Vec3 = [0, 0.85 * L + 10 * sc, 1.35 * L + 10 * sc];
  const startTarget: Vec3 = [0, 0, 0];
  const flightStart: Vec3 = [-0.4 * L, LOW, 0.4 * L];
  const flightEnd: Vec3 = [0.34 * L, LOW, -0.34 * L];
  const look = (eye: Vec3): Vec3 => [eye[0] + heading[0] * spec.look, eye[1] - 1.2 * sc, eye[2] + heading[2] * spec.look];
  const a = smooth(clamp01(u / 0.28));
  if (u < 0.28) {
    const y = Math.exp(lerp(Math.log(startEye[1]), Math.log(LOW), a));
    const horizontal = lerp3(startEye, flightStart, a);
    const eye: Vec3 = [horizontal[0], y, horizontal[2]];
    return { eye, target: lerp3(startTarget, look(flightStart), a) };
  }
  const f = clamp01((u - 0.28) / 0.52);
  if (u < 0.8) {
    const e = lerp3(flightStart, flightEnd, f);
    const sway = Math.sin(f * Math.PI * 3) * 0.03 * L;
    const eye: Vec3 = [e[0] + side[0] * sway, LOW + 0.4 * sc * Math.sin(f * Math.PI * 7), e[2] + side[2] * sway];
    const yaw = Math.sin(f * Math.PI * 2) * 0.35;
    const dir: Vec3 = [heading[0] * Math.cos(yaw) - heading[2] * Math.sin(yaw), 0, heading[0] * Math.sin(yaw) + heading[2] * Math.cos(yaw)];
    return { eye, target: [eye[0] + dir[0] * spec.look, eye[1] - 1.2 * sc, eye[2] + dir[2] * spec.look] };
  }
  const o = clamp01((u - 0.8) / 0.2);
  const end: Vec3 = [flightEnd[0], LOW, flightEnd[2]];
  const center: Vec3 = [end[0] + heading[0] * spec.orbitAhead, spec.orbitY, end[2] + heading[2] * spec.orbitAhead];
  const angle = Math.PI + o * Math.PI * 1.5;
  const eye: Vec3 = [center[0] + spec.orbitRadius * Math.cos(angle), LOW + 0.5 * sc + 0.8 * sc * Math.sin(o * Math.PI), center[2] + spec.orbitRadius * Math.sin(angle)];
  return { eye, target: center };
}

export const farPlane = (k: number) => Math.max(spec.minFar, 3.5 * sceneExtent(k));
