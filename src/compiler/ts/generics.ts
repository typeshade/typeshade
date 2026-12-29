import { logicalTypeKey as typeKey, optionalAbsence, optionalInner } from './optional.js';

import type {
  Node,
  NodeArray,
  SourceFile,
  TypeNode,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isIdentifier,
  isNamedTupleMember,
  isTupleTypeNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { identityKey } from './optional/logical-key.js';
import { keysOf } from './key-types.js';
import { unionMembers } from './union/registry.js';
import { type ShaderType, typeKey as physicalTypeKey } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';

let BOUND: ReadonlyMap<string, ShaderType> | undefined;

export function withTypeArguments<R>(
  args: ReadonlyMap<string, ShaderType> | undefined,
  f: () => R,
): R {
  const saved = BOUND;
  BOUND = args;
  try {
    return f();
  } finally {
    BOUND = saved;
  }
}

export function currentTypeArguments(): ReadonlyMap<string, ShaderType> | undefined {
  return BOUND;
}

export function pushTypeArguments(args: ReadonlyMap<string, ShaderType> | undefined): () => void {
  const saved = BOUND;
  BOUND = args;
  return () => {
    BOUND = saved;
  };
}

export function boundTypeArgument(name: string): ShaderType | undefined {
  return BOUND?.get(name);
}

export function instanceName(base: string, args: readonly ShaderType[]): string {
  return [base, ...args.map(typeSuffix)].join('_');
}

const keySuffix = (t: ShaderType): string | undefined => {
  const members = keysOf(t);
  if (members === undefined) return undefined;
  const spelled = (member: string): string =>
    member.replace(/[^A-Za-y0-9]/g, (c) => `z${c.charCodeAt(0).toString(16)}z`);
  return ['key', ...[...members].sort().map((m) => `${m.length}${spelled(m)}`)].join('_');
};

export function typeSuffix(t: ShaderType): string {
  switch (t.kind) {
    case 'scalar':
      return keySuffix(t) ?? t.scalar;
    case 'f64':
      return 'f64';
    case 'vec':
      return `vec${String(t.n)}${t.elem === 'f32' ? '' : t.elem[0]!}`;
    case 'vec64':
      return `vec${String(t.n)}f64`;
    case 'mat':
      return `mat${String(t.cols)}x${String(t.rows)}${t.elem === 'f64' ? 'f64' : ''}`;
    case 'struct': {
      const inner = optionalInner(t);
      const told = inner === undefined ? (unionMembers(t) ?? []) : [inner];
      const nested = told.some((m) => identityKey(m) !== physicalTypeKey(m))
        ? `_${told.map(typeSuffix).join('_')}`
        : '';
      return optionalAbsence(t) === 2 ? `${t.name}_null${nested}` : `${t.name}${nested}`;
    }
    case 'array':
      return `array${t.size === undefined ? '' : String(t.size)}${typeSuffix(t.elem)}`;
    default:
      return typeKey(t).replace(/[^A-Za-z0-9]/g, '');
  }
}

export function inferFrom(
  node: TypeNode,
  actual: ShaderType,
  parameters: ReadonlySet<string>,
  out: Map<string, ShaderType>,
): void {
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) {
    const name = node.typeName.text;
    if (parameters.has(name)) {
      if (!out.has(name)) out.set(name, actual);
      return;
    }
    const args = node.typeArguments ?? [];
    if (name === 'array' && args[0] !== undefined && actual.kind === 'array') {
      inferFrom(args[0], actual.elem, parameters, out);
    }
    return;
  }
  if (isTupleTypeNode(node) && actual.kind === 'array') {
    for (const element of node.elements) {
      inferFrom(isNamedTupleMember(element) ? element.type : element, actual.elem, parameters, out);
    }
  }
}

export const typeParameterNames = (
  parameters: NodeArray<TypeParameterDeclaration> | undefined,
): Set<string> => new Set((parameters ?? []).map((p) => p.name.text));

export const genericDiag = (
  sourceFile: SourceFile,
  node: Node,
  message: string,
): TsCompilerDiagnostic => makeDiagnostic(sourceFile, node, message, TS_CODES.UNKNOWN_TYPE);
