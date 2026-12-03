// ═══ The argument list of each example's `run()` ═══
//
// A host file declares `run(...)`, and something must call it with arguments that fit: a canvas
// for a drawing, a count for a computation, a size and a list of times for a program. Before this
// file the calls lived only in the two check harnesses, `hosts/_drive.ts` and `path/_drive.ts`,
// which import every `host.ts` and so cannot be imported by a page. A site that copied them went
// stale when four learning-path steps arrived, and the canvas it passed as the count broke them.
//
// This file is the one source. It is data only and imports only the inputs of the three references,
// so a browser bundle can import it. Both harnesses call each `run` with these lists, so their
// tests prove the table; `run-calls.test.ts` fails when a `host.ts` has no entry, or an entry has
// no `host.ts`.

import { INPUTS as HOSTS } from './hosts/_reference.js';
import { INPUTS as PATH } from './path/_reference.js';
import { INPUTS as GALLERY } from './gallery/_reference.js';

/** The canvas a drawing example's `run` receives. */
export type RunCanvas = HTMLCanvasElement | OffscreenCanvas;

/** The arguments of one call of `run`. `frame` picks the time of an animated host that the
 *  harness steps through; a page that calls once leaves it out. */
export type RunCall = (canvas: RunCanvas, frame?: number) => readonly unknown[];

const drawn: RunCall = (canvas) => [canvas];
const timed: RunCall = (canvas) => [canvas, PATH.time];
const alone: RunCall = () => [];

/** For each example id (a directory of `examples/hosts` or `examples/path`), what `run` is called
 *  with. An example that takes no canvas ignores it. */
export const RUN_CALLS: Readonly<Record<string, RunCall>> = {
  'host-draw': (canvas, frame = 0) => [canvas, HOSTS.draw.times[frame]],
  'string-keys-record': alone,
  'host-compute': () => [HOSTS.compute.n],
  'host-kernel': () => [HOSTS.kernel.n],
  'host-resident': () => [HOSTS.resident.n, HOSTS.resident.steps],
  'host-helper': (canvas) => [canvas, HOSTS.helper.cursor],
  'loop-fuse': alone,
  'host-set-unique': () => [HOSTS.collect.n],
  'host-program': () => [HOSTS.program.size, HOSTS.program.size, HOSTS.program.times],
  'first-color': drawn,
  'uv-gradient': drawn,
  'moving-wave': timed,
  'sdf-shapes': drawn,
  'tile-pattern': drawn,
  fractal: drawn,
  palette: drawn,
  'bouncing-balls': timed,
  'double-array': () => [PATH.double.count],
  'image-blur': drawn,
  'sum-array': () => [PATH.sum.count],
  'parallel-sum': () => [PATH.sum.count],
  histogram: () => [PATH.histogram.count],
  'ray-tracer': drawn,
  'kernel-push': () => [GALLERY.push.count, GALLERY.push.threshold],
  'kernel-set-unique': () => [GALLERY.collect.count],
  'kernel-array-methods': () => [GALLERY.normalize.count],
  'loop-kernel': () => [GALLERY.terrain.size],
  'loop-reduction': () => [GALLERY.reduction.count],
  'array-length': () => [GALLERY.arrayLength.count],
  'atomic-histogram': () => [GALLERY.histogram.count],
  'compute-reduction-twin': () => [GALLERY.windows.count],
  'gpu-console': () => [GALLERY.logged.count],
  'loop-on-cpu': () => [GALLERY.rules.count],
  'loop-struct-array': () => [GALLERY.fall.count, GALLERY.fall.dt],
  'particle-step': () => [GALLERY.bounce.count, GALLERY.bounce.delta],
  'workgroup-scratch': () => [GALLERY.scratch.count],
  'compute-sync': alone,
  'workgroup-override': () => [GALLERY.override.count],
  'workgroup-reduce': () => [GALLERY.sums.groups],
  'workgroup-tile-2d': () => [GALLERY.tile.width, GALLERY.tile.height],
};

/** The arguments of `run`, typed as `run`'s own parameters: `argsOf<typeof run>(id, canvas)`. */
export function argsOf<F extends (...args: never[]) => unknown>(
  id: string,
  canvas: RunCanvas,
  frame = 0,
): Parameters<F> {
  const call = RUN_CALLS[id];
  if (call === undefined) throw new Error(`typeshade: no run call is recorded for ${id}`);
  return call(canvas, frame) as Parameters<F>;
}
