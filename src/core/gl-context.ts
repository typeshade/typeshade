// ═══ A WebGL2 context of the runtime's own (change 0013, change 0054) ═══
//
// The call layer's WebGL2 tier makes one context on its first call that needs it and keeps it
// (`glContext`), and another one after the browser took it away (#2718), which a `Device` on WebGL2 uses when the host hands in no context. It borrows
// and restores no host state. A module of its own, so the program runtime carries no kernel loop
// to have a context. Like the rest of
// `typeshade/runtime` it imports no compiler.

import {
  hostGlobal,
  type HostDocument,
  type HostOffscreenCanvasConstructor,
} from './host-globals.js';
import type { WebGL2RenderingContext } from './gl-types.js';

/** A new WebGL2 context on a 1 × 1 canvas, or null where the environment makes none. */
export function makeGlContext(): WebGL2RenderingContext | null {
  try {
    const OffscreenCanvasClass: HostOffscreenCanvasConstructor | undefined =
      hostGlobal('OffscreenCanvas');
    const document: HostDocument | undefined = hostGlobal('document');
    const canvas =
      OffscreenCanvasClass !== undefined
        ? new OffscreenCanvasClass(1, 1)
        : document?.createElement('canvas');
    return canvas?.getContext('webgl2') ?? null;
  } catch {
    return null;
  }
}

let context: WebGL2RenderingContext | null | undefined;

/** The call layer's WebGL2 context, made on first use and again after a loss; null where none is. */
export function glContext(): WebGL2RenderingContext | null {
  if (context === undefined || context?.isContextLost?.() === true) context = makeGlContext();
  return context;
}
