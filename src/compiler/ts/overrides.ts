import { logicalTypeKey as typeKey } from './optional.js';
import { callsHostIn } from './host-functions/declaration.js';
import { readsHostGlobalIn } from './host-functions/global-declaration.js';
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Identifier,
  Node,
  SourceFile,
  TypeNode,
  TypeReferenceNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isIdentifier,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isTypeReferenceNode,
  isVariableStatement,
} from 'typescript/ast/is';
import type { OverrideDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';

import type { TsCompilerDiagnostic } from './diagnostic.js';
import { authorTypeText } from './context.js';
import { mapTsTypeToShaderType } from './type-map.js';
import { refuseOptionalAt } from './optional.js';
import { recordDeclaration, type DeclaredSymbolSink } from './symbols.js';
import { F32_MAX } from '../../core/f32-max.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';

export function isOverrideType(type: TypeNode | undefined): boolean {
  return (
    type !== undefined &&
    isTypeReferenceNode(type) &&
    isIdentifier(type.typeName) &&
    type.typeName.text === 'override'
  );
}

export function collectOverrides(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
  glslNames: ReadonlySet<string> = new Set(),
): OverrideDecl[] {
  const out: OverrideDecl[] = [];
  const seen = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (!isVariableStatement(stmt)) continue;
    const isConst = (stmt.declarationList.flags & NodeFlags.Let) === 0;
    for (const decl of stmt.declarationList.declarations) {
      if (!isIdentifier(decl.name) || !isOverrideType(decl.type)) continue;
      const one = lowerOne(decl, isConst, sourceFile, diagnostics);
      if (!one) continue;
      if (seen.has(one.name)) {
        diagnostics.push(diag(sourceFile, decl, `Duplicate override "${one.name}".`));
        continue;
      }
      if (glslNames.has(one.name)) {
        diagnostics.push(
          diag(
            sourceFile,
            decl,
            `override "${one.name}" collides with a struct field or resource of that name. ` +
              `On GLSL ES 3.00 an override is a #define, so it would rewrite that declaration; ` +
              `rename the override.`,
          ),
        );
        continue;
      }
      seen.add(one.name);
      out.push(one);
      recordDeclaration(symbols, sourceFile, decl.name, {
        name: one.name,
        kind: 'override',
        type: one.type,
        mutable: false,
      });
    }
  }
  return out;
}

function lowerOne(
  decl: VariableDeclaration,
  isConst: boolean,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): OverrideDecl | undefined {
  const name = (decl.name as Identifier).text;
  if (!isConst) {
    diagnostics.push(diag(sourceFile, decl, `override "${name}" must be const, not let.`));
    return undefined;
  }
  const inner = (decl.type as TypeReferenceNode).typeArguments?.[0];
  if (!inner) {
    diagnostics.push(diag(sourceFile, decl, `override<T> needs a type argument.`));
    return undefined;
  }
  const type = mapTsTypeToShaderType(inner, sourceFile, diagnostics);
  if (!type) return undefined;
  if (refuseOptionalAt(type, inner, 'an override', sourceFile, diagnostics, authorTypeText))
    return undefined;
  const k = typeKey(type);
  if (k !== 'f32' && k !== 'i32' && k !== 'u32' && k !== 'bool') {
    diagnostics.push(
      diag(
        sourceFile,
        decl,
        `override "${name}" must be f32, i32, u32 or bool, not ${authorTypeText(type)}.` +
          (k === 'f64' ? ` An override of a double is not supported yet.` : ''),
      ),
    );
    return undefined;
  }
  const dflt = defaultValue(decl, type, sourceFile, diagnostics);
  if (dflt === undefined) return undefined;
  return { name, type, default: dflt };
}

function defaultValue(
  decl: VariableDeclaration,
  type: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): number | boolean | undefined {
  const init = decl.initializer;
  const k = typeKey(type);
  if (!init) return k === 'bool' ? false : 0;
  const name = (decl.name as Identifier).text;
  const unwrapped = isPrefixUnaryExpression(init) ? init.operand : init;
  const negated = isPrefixUnaryExpression(init) && init.operator === SyntaxKind.MinusToken;
  const isBool = init.kind === SyntaxKind.TrueKeyword || init.kind === SyntaxKind.FalseKeyword;
  if (k === 'bool') {
    if (isBool) return init.kind === SyntaxKind.TrueKeyword;
    diagnostics.push(
      diag(sourceFile, init, `override "${name}" is bool; its default must be true or false.`),
    );
    return undefined;
  }
  if (isBool) {
    diagnostics.push(
      diag(sourceFile, init, `override "${name}" is ${k}; its default must be a number.`),
    );
    return undefined;
  }
  if (isNumericLiteral(unwrapped)) {
    const v = negated ? -Number(unwrapped.text) : Number(unwrapped.text);
    if (k !== 'f32' && !Number.isInteger(v)) {
      diagnostics.push(
        diag(sourceFile, init, `override "${name}" is ${k}; its default must be a whole number.`),
      );
      return undefined;
    }
    if (k === 'u32' && v < 0) {
      diagnostics.push(
        diag(sourceFile, init, `override "${name}" is u32; its default cannot be negative.`),
      );
      return undefined;
    }
    if (k === 'u32' || k === 'i32') {
      const lo = k === 'i32' ? -2147483648 : 0;
      const hi = k === 'i32' ? 2147483647 : 4294967295;
      if (v < lo || v > hi) {
        diagnostics.push(
          diag(
            sourceFile,
            init,
            `override "${name}" is ${k}; its default must be inside ${lo} to ${hi}.`,
          ),
        );
        return undefined;
      }
    }
    if (k === 'f32' && !(Math.abs(v) <= F32_MAX)) {
      diagnostics.push(
        diag(
          sourceFile,
          init,
          `override "${name}" is f32; its default must be inside the range of f32.`,
        ),
      );
      return undefined;
    }
    return v;
  }
  diagnostics.push(
    diag(
      sourceFile,
      init,
      `override "${name}" default must be a literal; ` +
        (callsHostIn(init, sourceFile)
          ? `it calls a function the host supplies, so call it inside a function.`
          : readsHostGlobalIn(init)
            ? `it reads a global the host supplies, so read it inside a function.`
            : `the declaration each backend emits carries it.`),
    ),
  );
  return undefined;
}

function diag(sf: SourceFile, node: Node, message: string): TsCompilerDiagnostic {
  return makeDiagnostic(sf, node, message, TS_CODES.TOP_LEVEL);
}
