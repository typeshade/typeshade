import type { ModuleDecl, ShaderType, StructDecl } from '../ir/index.js';
import { structT } from '../ir/index.js';
import { FsOut, lit, v4 } from './glsl-uniform-module.js';

export const residualMod = (
  binding: ModuleDecl['bindings'][number],
  structs: StructDecl[] = [],
  body: ModuleDecl['funcs'][number]['body'] = [],
): ModuleDecl => ({
  consts: [],
  structs: [FsOut, ...structs],
  bindings: [binding],
  funcs: [
    {
      name: 'fs',
      attrs: ['@fragment'],
      params: [],
      ret: structT('FsOut'),
      body: [
        ...body,
        {
          s: 'return',
          expr: {
            op: 'construct',
            type: structT('FsOut'),
            args: [v4(lit(0), lit(0), lit(0), lit(1))],
          },
        },
      ],
    },
  ],
});
export const storageOf = (name: string, type: ShaderType): ModuleDecl['bindings'][number] => ({
  group: 0,
  binding: 0,
  name,
  space: 'storage',
  access: 'read',
  type,
});
