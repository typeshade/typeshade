import type { Inv, RunState } from './run-state.js';

const FIRST_PASS = 1;
const ALL_RUN = 2;

export function createInvocations(
  [nx, ny]: readonly [number, number, number],
  perGroup: number,
  n: number,
): Inv[] {
  return Array.from({ length: n }, (_, index) => {
    const wl = Math.floor(index / perGroup);
    return {
      index,
      wid: [wl % nx, Math.floor(wl / nx) % ny, Math.floor(wl / (nx * ny))],
      waiting: false,
    };
  });
}

export function beginPass(s: RunState, runnable: readonly Inv[]): number {
  const { gl, n, control, active } = s;
  const allRun = runnable.length === n && !s.pending;
  s.counts.fill(0);
  if (allRun) active.fill(1);
  else {
    active.fill(0);
    for (let i = 0; i < n; i++) control[i * 4] = 0;
    for (const inv of runnable) {
      control[inv.index * 4] = 1;
      active[inv.index] = 1;
    }
    s.pending = false;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, s.invTex);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      0,
      s.W,
      s.invShape.h,
      s.invShape.layers,
      gl.RGBA_INTEGER,
      gl.UNSIGNED_INT,
      control,
    );
  }
  const passFlags = (s.first ? FIRST_PASS : 0) | (allRun ? ALL_RUN : 0);
  s.first = false;
  return passFlags;
}
