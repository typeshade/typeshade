import { module, fn, vec4, u32T, type DeclarableCapability, type ModuleDecl } from '../ir/index.js';

export const fragProbe = (enables?: readonly DeclarableCapability[]): ModuleDecl =>
  module({
    ...(enables === undefined ? {} : { enables }),
    funcs: [
      fn('fs_probe', {}, () => vec4(1, 0, 0, 1), { stage: 'fragment', retAttr: '@location(0)' }),
    ],
  });

export const builtinProbe = (id: string): ModuleDecl => {
  const base = fragProbe();
  return {
    ...base,
    funcs: base.funcs.map((f) => ({
      ...f,
      params: [{ name: 'probe', type: u32T, builtin: id, attr: `@builtin(${id})` }],
    })),
  };
};
