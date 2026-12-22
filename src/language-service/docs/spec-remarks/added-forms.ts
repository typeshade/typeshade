import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import { splitTopLevel } from './spec-signature.js';

const CONSTRUCTOR =
  /^(?:(?:vec[234]|mat[234]x[234]|mat[234])(?:f64|[fiub])?|f32|i32|u32|bool|f64)$/;
const SCALAR_BROADCAST = new Set(['min', 'max']);

function arityOf(signature: string): number {
  const inner = signature.slice(signature.indexOf('(') + 1, signature.lastIndexOf(')'));
  const parts = splitTopLevel(inner, ',');
  return parts.some((part) => part.includes('...')) ? -1 : parts.length;
}

const knownArities = new Map<string, ReadonlySet<number>>();

function specArities(name: string): ReadonlySet<number> {
  let arities = knownArities.get(name);
  if (arities === undefined) {
    const overloads = WGSL_SPEC_DESCRIPTIONS.functions[name] ?? [];
    arities = new Set(overloads.map((o) => arityOf(o.signature)));
    knownArities.set(name, arities);
  }
  return arities;
}

export function isAddedByTypeShade(name: string, parameterTypes: readonly string[]): boolean {
  if (CONSTRUCTOR.test(name) || name === 'mod') return true;
  if (!(name in WGSL_SPEC_DESCRIPTIONS.functions)) return true;
  if (parameterTypes.some((type) => /f64/.test(type))) return true;
  if (SCALAR_BROADCAST.has(name) && parameterTypes.includes('number')) return true;
  const arities = specArities(name);
  return !arities.has(-1) && !arities.has(parameterTypes.length);
}
