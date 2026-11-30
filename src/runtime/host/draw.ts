// Implements: Rule 11.8 (docs/language-design.md; traced in reqs/).

import { describe, flavored, isGuard, type GeneratedCpu } from '../../core/host-entry.js';
import { fuseSlot } from '../../core/fuse-scope.js';
import { checkIncoming, type IncomingReads } from '../../core/host-failure.js';
import { defaultOwner, type CallOwner } from '../../core/owner.js';
import { TIERS, type Tier } from '../../core/tiers.js';
import { kernelQueue, tentatively } from '../../core/resident.js';
import { callSite, throwFailure } from '../../core/submission.js';
import type { FragmentEntry } from '../../core/fragment-entry.js';
import { frameOf, hostResidents } from './draw-frame.js';
import {
  webgpuPainter,
  webgl2Painter,
  cpuPainter,
  type Canvas,
  type Painter,
  type Ctx2d,
  type GpuCanvasContext,
} from './draw-painters.js';
export {
  samplerOn,
  glImageTexture,
  webgpuRuntimeOf,
  glRuntimeOf,
  cpuRuntimeOf,
} from './draw-runtimes.js';

function isCanvas(v: unknown): v is Canvas {
  const g = globalThis as unknown as Record<string, (abstract new () => unknown) | undefined>;
  return ['HTMLCanvasElement', 'OffscreenCanvas'].some(
    (k) => g[k] !== undefined && v instanceof g[k],
  );
}

interface CanvasState {
  chain: Promise<unknown>;
  painter?: Promise<Painter>;
  owner?: CallOwner;
  tier?: Tier;
}

const canvases = new WeakMap<object, CanvasState>();

export function callDraw(
  cpu: GeneratedCpu,
  e: FragmentEntry,
  argc: number,
  target: unknown,
  bindings: unknown,
  reads?: IncomingReads,
): Promise<void> {
  fuseSlot.active?.refuse(`${e.name}()`, 'a draw');
  try {
    kernelQueue.submit();
    throwFailure();
    const empty = e.bindings.every(isGuard);
    if (argc !== 2 && !(empty && argc === 1))
      throw new TypeError(
        empty
          ? `${e.name}() takes 1 or 2 arguments, (target, bindings?); got ${argc}.`
          : `${e.name}() takes 2 arguments, (target, bindings); got ${argc}.`,
      );
    if (!isCanvas(target))
      throw new TypeError(
        `${e.name}(): "target" is an HTMLCanvasElement or an OffscreenCanvas; got ${describe(target)}.`,
      );
    const site = callSite(callDraw);
    const frame = tentatively(() =>
      frameOf(e, empty && bindings === undefined ? {} : bindings, site),
    );
    let state = canvases.get(target);
    if (state === undefined) canvases.set(target, (state = { chain: Promise.resolve() }));
    const s = state;
    const before = s.chain;
    const draw = (): Promise<void> =>
      before.then(async () => {
        checkIncoming(
          e.bindings.flatMap((b) => {
            const state = frame.residents.get(b.name);
            return state !== undefined && (reads === undefined || reads.includes(b.name))
              ? [state]
              : [];
          }),
        );
        if (s.painter === undefined || s.owner !== frame.owner) {
          s.owner = frame.owner;
          s.painter = painterFor(target, e, frame.owner, s.tier);
        }
        const painter = await s.painter;
        s.tier ??= painter.tier;
        const de =
          painter.onDevice === true ? flavored(e, frame.owner.fp64Flavor(painter.device)) : e;
        await painter.prepare(de, cpu);
        if (painter.onDevice !== true) await hostResidents(e, frame);
        await painter.paint(de, cpu, frame);
      });
    const run =
      frame.residents.size > 0 || frame.owner !== defaultOwner ? kernelQueue.run(draw) : draw();
    s.chain = run.catch(() => undefined);
    return run;
  } catch (err) {
    return Promise.reject(err);
  }
}

async function painterFor(
  canvas: Canvas,
  first: FragmentEntry,
  owner: CallOwner,
  fixedTier?: Tier,
): Promise<Painter> {
  const tiers = owner === defaultOwner ? TIERS : owner.tiers();
  if (fixedTier !== undefined && !tiers.includes(fixedTier))
    throw new TypeError(
      `${first.name}(): this canvas draws on ${fixedTier}, which ${owner.label} does not allow.`,
    );
  const allows = (tier: Tier): boolean =>
    tiers.includes(tier) && (fixedTier === undefined || fixedTier === tier);
  const d = allows('webgpu') ? await owner.device() : null;
  if (d !== null) {
    const ctx = canvas.getContext('webgpu') as GpuCanvasContext | null;
    if (ctx !== null) return webgpuPainter(d, ctx);
  }
  if (allows('webgl2') && first.gl !== undefined) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
    }) as object | null;
    if (gl !== null) return webgl2Painter(gl);
  }
  if (allows('cpu') && first.noCpu === undefined) {
    const c2d = canvas.getContext('2d', { alpha: false }) as Ctx2d | null;
    if (c2d !== null) return cpuPainter(c2d, canvas);
  }
  const gap = (t: string, r: string) => `not supported yet on the ${t} tier (Rule 8.24): ${r}`;
  const why = [
    d === null ? 'there is no WebGPU' : 'the canvas hands out no webgpu context',
    first.gl === undefined ? gap('WebGL2', first.noGl ?? 'unknown') : 'no webgl2 context',
    first.noCpu === undefined ? 'no 2d context' : gap('CPU', first.noCpu),
  ];
  throw new TypeError(`${first.name}(): nothing can draw it into this canvas: ${why.join('; ')}.`);
}
