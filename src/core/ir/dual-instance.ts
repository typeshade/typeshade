import { hostConsole } from '../host-globals.js';

export function warnWhenLoadedTwice(): void {
  const g = globalThis as Record<symbol, unknown>;
  const key = Symbol.for('typeshade.instanceLoaded');
  if (g[key])
    hostConsole().warn(
      '[shader-dsl] a second copy of typeshade was loaded (dual-instance). Ambient state is globalThis-backed so this is safe, but check the bundler/dedupe config — see X-GIS #763 D2.',
    );
  else g[key] = true;
}
