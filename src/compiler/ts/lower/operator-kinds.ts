// Implements: Rule 7.1 (docs/language-design.md; traced in reqs/).

import type { ts } from '../api/index.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { refuseFunctionValueEquality } from '../function-values/refusals.js';

const FAMILY: Readonly<Record<string, 'arithmetic' | 'ordering' | 'equality' | 'bitwise'>> = {
  '+': 'arithmetic',
  '-': 'arithmetic',
  '*': 'arithmetic',
  '/': 'arithmetic',
  '%': 'arithmetic',
  '<': 'ordering',
  '<=': 'ordering',
  '>': 'ordering',
  '>=': 'ordering',
  '===': 'equality',
  '!==': 'equality',
  '&': 'bitwise',
  '|': 'bitwise',
  '^': 'bitwise',
};

function kindOf(t: ShaderType): string | undefined {
  switch (t.kind) {
    case 'scalar':
      return t.scalar === 'bool' ? 'a bool' : undefined;
    case 'vec':
      return t.elem === 'bool' ? 'a vector of bools' : undefined;
    case 'f64':
    case 'vec64':
    case 'void':
      return undefined;
    case 'mat':
      return 'a matrix';
    case 'struct':
      return 'a struct';
    case 'array':
      return 'an array';
    default:
      return 'a texture or a sampler';
  }
}

function f32Matrix(t: Extract<ShaderType, { kind: 'mat' }>): string {
  return authorTypeText({ kind: 'mat', cols: t.cols, rows: t.rows, elem: 'f32' });
}

function operatorKindRefusal(op: string, t: ShaderType, compound = false): string | undefined {
  const family = FAMILY[op];
  if (family === undefined) return undefined;
  const cannot = `Cannot ${op}${compound ? '=' : ''} ${authorTypeText(t)}`;
  const kind = kindOf(t);
  switch (family) {
    case 'arithmetic': {
      if (t.kind === 'mat') {
        if (t.elem === 'f32' || op === '/' || op === '%') return undefined;
        if (op === '*') {
          return compound
            ? `${cannot}: the fp64 pass lowers the product of two matrices of doubles and not ` +
                `its compound assignment. Write m = m * n.`
            : undefined;
        }
        return (
          `${cannot}: the fp64 pass lowers only * and transpose on a matrix of doubles. ` +
          `Declare the matrix ${f32Matrix(t)} where you need ${op}${compound ? '=' : ''}.`
        );
      }
      if (kind === undefined) return undefined;
      const remedy =
        t.kind === 'scalar'
          ? ' Convert it to a number first, e.g. u32(a).'
          : t.kind === 'vec'
            ? ` Convert it to numbers first, e.g. vec${String(t.n)}u(a).`
            : t.kind === 'struct'
              ? ' Write it field by field.'
              : t.kind === 'array'
                ? ' Write it element by element.'
                : '';
      return `${cannot}: WGSL has no arithmetic on ${kind}.${remedy}`;
    }
    case 'ordering': {
      if (t.kind === 'scalar' && t.scalar === 'bool') {
        return `${cannot}: a bool has no order in WGSL. Compare it with === or !==.`;
      }
      if (kind === undefined || t.kind === 'vec') return undefined;
      const remedy =
        t.kind === 'struct'
          ? ' Compare one of its fields.'
          : t.kind === 'array'
            ? ' Compare one of its elements.'
            : '';
      return `${cannot}: WGSL orders numbers and vectors of numbers, not ${kind}.${remedy}`;
    }
    case 'equality': {
      if (kind === undefined || t.kind === 'scalar' || t.kind === 'vec') return undefined;
      if (t.kind === 'struct') {
        return (
          `${cannot}: whether two names are one object is not supported yet (change 0142, ` +
          `stage 2). To compare what they hold, compare the fields one by one.`
        );
      }
      const remedy =
        t.kind === 'mat' && t.elem === 'f32'
          ? ' Compare it column by column, all(m[0] === n[0]).'
          : t.kind === 'array'
            ? ' Compare it element by element.'
            : '';
      return `${cannot}: WGSL compares scalars and vectors, not ${kind}.${remedy}`;
    }
    case 'bitwise': {
      if (kind === undefined) return undefined;
      if (kind === 'a bool' || kind === 'a vector of bools') {
        return op === '^'
          ? `${cannot}: WGSL's ^ takes integers, not ${kind}. Write a !== b, which is the same.`
          : undefined;
      }
      const takes =
        op === '^' ? `WGSL's ^ takes integers` : `WGSL's ${op} takes integers and bools`;
      return `${cannot}: ${takes}, not ${kind}.`;
    }
  }
}

function negationKindRefusal(t: ShaderType): string | undefined {
  const kind = kindOf(t);
  if (kind === undefined) return undefined;
  const remedy =
    t.kind === 'scalar' || t.kind === 'vec'
      ? ' Write !x for its logical not.'
      : t.kind === 'mat' && t.elem === 'f32'
        ? ' Write x * -1. to negate each entry.'
        : t.kind === 'struct'
          ? ' Negate its fields one by one.'
          : t.kind === 'array'
            ? ' Negate its elements one by one.'
            : '';
  return `Unary "-" is not defined on ${authorTypeText(t)}; WGSL has no negation for ${kind}.${remedy}`;
}

function identityKindRefusal(t: ShaderType): string | undefined {
  const kind = kindOf(t);
  if (kind === undefined || t.kind === 'mat') return undefined;
  return (
    `Unary "+" is not defined on ${authorTypeText(t)}; it takes a number, a vector or a ` +
    `matrix, not ${kind}. Remove it.`
  );
}

export function refuseOperatorKind(
  op: string,
  t: ShaderType,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  compound = false,
): boolean {
  if (
    FAMILY[op] === 'equality' &&
    refuseFunctionValueEquality(op, t, node, sourceFile, diagnostics)
  )
    return true;
  const refusal = operatorKindRefusal(op, t, compound);
  if (refusal === undefined) return false;
  diagnostics.push(makeDiagnostic(sourceFile, node, refusal, TS_CODES.TYPE_MISMATCH));
  return true;
}

export function refuseNegationKind(
  t: ShaderType,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const refusal = negationKindRefusal(t);
  if (refusal === undefined) return false;
  diagnostics.push(makeDiagnostic(sourceFile, node, refusal, TS_CODES.TYPE_MISMATCH));
  return true;
}

export function refuseIdentityKind(
  t: ShaderType,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const refusal = identityKindRefusal(t);
  if (refusal === undefined) return false;
  diagnostics.push(makeDiagnostic(sourceFile, node, refusal, TS_CODES.TYPE_MISMATCH));
  return true;
}
