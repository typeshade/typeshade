import { laneAt } from '../../ir/lanes.js';
import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { f32T, f64T, isF64, isVec64, type ShaderType } from '../../ir/types.js';
import {
  GLSL_ES300_BUILTIN_FUNCTIONS,
  GLSL_WRITER_GLOBALS,
  glslCannotSpell,
} from '../../reserved-words.js';
import { declaredNames, KERNEL_WRITER_NAMES, moduleScopeNames } from '../kernel-lower-ir.js';
import { emulationNamesOf } from '../kernel-lower-ir/names.js';
import { freshSpelling } from '../variable-names.js';

type Param = FuncDecl['params'][number];

type Doubles = Extract<ShaderType, { kind: 'f64' | 'vec64' }>;

export interface KernelGlUniform {
  readonly name: string;
  readonly type: ShaderType;
  readonly lengthOf?: string;
  readonly glsl?: string;
  readonly word?: 'high' | 'low';
}

export interface ScalarUniforms {
  readonly uniforms: readonly KernelGlUniform[];
  readonly fields: ReadonlyMap<string, string>;
  readonly read: (e: Expr) => Expr;
}

const isDoubles = (t: ShaderType): t is Doubles => isF64(t) || isVec64(t);

const isPlain = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar !== 'bool') || (t.kind === 'vec' && t.elem !== 'bool');

const wordT = (t: Doubles): ShaderType =>
  t.kind === 'f64' ? f32T : { kind: 'vec', n: t.n, elem: 'f32' };

export function scalarUniforms(
  scalars: readonly Param[],
  m: ModuleDecl,
  arrayNames: Iterable<string>,
  argsBinding: string,
): ScalarUniforms | { readonly noWebgl2: string } {
  const other = scalars.find((p) => !isPlain(p.type) && !isDoubles(p.type));
  if (other !== undefined)
    return {
      noWebgl2: `parameter "${other.name}" is not a number or a vector, which a uniform holds`,
    };
  const moduleScope = moduleScopeNames(m);
  const taken = new Set([...declaredNames(m), ...arrayNames]);
  const emulation = emulationNamesOf(m);
  const unfit = (name: string): boolean =>
    glslCannotSpell(name) ||
    KERNEL_WRITER_NAMES.has(name) ||
    GLSL_ES300_BUILTIN_FUNCTIONS.has(name) ||
    GLSL_WRITER_GLOBALS.has(name) ||
    moduleScope.has(name) ||
    emulation(name);
  const fresh = (name: string): string => {
    const spelled = freshSpelling(name, (c) => taken.has(c), unfit);
    taken.add(spelled);
    return spelled;
  };
  const fields = new Map<string, string>();
  for (const p of scalars) if (unfit(p.name)) fields.set(p.name, fresh(p.name));
  const lows = new Map<string, string>();
  const uniforms = scalars.flatMap((p): KernelGlUniform[] => {
    const glsl = fields.get(p.name);
    const spelled = glsl === undefined ? {} : { glsl };
    if (!isDoubles(p.type)) return [{ name: p.name, type: p.type, ...spelled }];
    const low = fresh(`${p.name}_low`);
    lows.set(glsl ?? p.name, low);
    const type = wordT(p.type);
    return [
      { name: p.name, type, ...spelled, word: 'high' },
      { name: p.name, type, glsl: low, word: 'low' },
    ];
  });
  const read = (e: Expr): Expr => {
    if (e.op !== 'member' || e.base.op !== 'varref' || e.base.name !== argsBinding) return e;
    const { type } = e;
    const low = lows.get(e.field);
    if (low === undefined || !isDoubles(type)) return e;
    const words = [e.field, low].map((field): Expr => ({ ...e, field, type: wordT(type) }));
    const joined = (args: Expr[]): Expr => ({ op: 'call', type: f64T, fn: 'f64FromParts', args });
    if (type.kind === 'f64') return joined(words);
    return {
      op: 'construct',
      type,
      args: Array.from({ length: type.n }, (_, k) => joined(words.map((w) => laneAt(w, k)))),
    };
  };
  return { uniforms, fields, read };
}
