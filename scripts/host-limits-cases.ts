export const SOURCE = `"use typeshade";

declare const low: uniform<f32>;
declare const last: uniform<u32>;
declare const xs: storage<array<f32>>;

@vertex
export function whole(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32((i << 1) & 2) * 2. - 1., f32(i & 2) * 2. - 1., 0., 1.);
}

@fragment
export function plain(p: builtin<"position">): vec4 {
  return vec4(low / 255., 0., 0., 1.);
}

@fragment
export function tail(p: builtin<"position">): vec4 {
  return vec4(xs[last] / 255., xs[0] / 255., 0., 1.);
}
`;

export interface HostLimitsReport {
  readonly results: Readonly<Record<string, string>>;
}

const LOST = (who: string): string =>
  `TypeError: ${who}: the WebGL2 context is lost. Call preventDefault() in a "webglcontextlost" listener of its canvas, and call again after "webglcontextrestored".`;

const LOST_FRAME =
  'TypeError: The WebGL2 context of this frame was lost, and what the frame recorded and drew is lost with it. After "webglcontextrestored", record the frame again on a new Device.';

export const WANTED: Readonly<Record<string, string>> = {
  'draw: before the loss': '40 0 0 255, GL error 0',
  'draw: while the context is lost': LOST('plain()'),
  'draw: after the lost event': LOST('plain()'),
  'draw: after the restore': '80 0 0 255, GL error 0',
  'draw: again after the restore': '120 0 0 255, GL error 0',
  'draw: after a second loss and restore': '160 0 0 255, GL error 0',
  'draw: the first call meets a lost context': LOST('plain()'),
  'draw: that canvas after the restore': '200 0 0 255, GL error 0',
  'draw: after a loss whose event the host stopped': '220 0 0 255, GL error 0',
  'draw: the context is lost inside the draw': LOST('plain()'),
  'runner: before the loss': 'right, GL error 0',
  'runner: while the context is lost': LOST('createComputeRunner'),
  'runner: after the restore': 'right, GL error 0',
  'runner: the context is lost inside the run': LOST('createComputeRunner'),
  'runner: 2048 columns of MAX_TEXTURE_SIZE rows': 'right, GL error 0',
  'runner: one element more': 'right, GL error 0',
  'device: a storage buffer past 2048 columns': '77 33 0 255, GL error 0',
  'device: a refused storage buffer':
    'refused by the size and the limit, GL error 0, the framebuffer of the host, the canvas 9 8 7 255',
  'device: after a loss whose event the host stopped': 'refused as lost, and device.lost settles',
  'device: the context is lost inside a pass': LOST_FRAME,
  'device: a frame recorded before a loss, after the restore': LOST_FRAME,
  'device: a texture past MAX_TEXTURE_SIZE': 'refused by the size and the limit, GL error 0',
  'webgpu runner: the most workgroups': 'right',
  'webgpu runner: one workgroup more': 'refused by the size and the limit',
};
