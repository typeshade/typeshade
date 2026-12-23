import { markInferredRead } from '../../use-inference.js';
import {
  markAbstractRead,
  markCarriedRead,
  noteForcedRead,
  readTypeFor,
} from '../../abstract-const.js';
import type { Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { lowerNamedFunctionValue } from '../../function-values/named.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { dropsRecoveredUse, irNameOf, type LoweringScope } from '../../context.js';
import { markQuotientRead } from '../../lit-coerce.js';
import { pushDiag } from '../push-diag.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { isOptional } from '../../optional.js';
import { lowerOptionalRead, lowerUndefinedValue } from '../optional-values.js';
import { resolveLangConst, resolveMathConst } from '../../math-alias.js';
import { mathBindingOf } from '../../math-binding.js';
import { removedConstantSentence } from '../../removed-names.js';
import { refuseBareAtomic } from '../atomics.js';
import { declarationOf } from '../closures.js';
import { readModuleConst } from '../module-read.js';
import { markUntypedIntegerRead } from '../../untyped-integer.js';
import { workgroupStageMessage } from '../../stage-restrictions.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { unknownValueSentence } from '../../unknown-sentences.js';
import { isHostDeclaration } from '../../host-functions/declaration.js';
import { readInside, usedAsValue } from '../../host-functions/refusals.js';
import { isHostGlobalDeclaration } from '../../host-functions/global-declaration.js';
import { carriedOf } from '../../inferred-origin.js';

function declaresValue(decl: Node | undefined): boolean {
  if (decl === undefined) return false;
  if (!isModuleDeclaration(decl)) return true;
  const body = decl.body;
  if (body === undefined) return false;
  if (isModuleDeclaration(body)) return declaresValue(body);
  if (!isModuleBlock(body)) return false;
  return body.statements.some(
    (st) =>
      !isInterfaceDeclaration(st) &&
      !isTypeAliasDeclaration(st) &&
      (!isModuleDeclaration(st) || declaresValue(st)),
  );
}

export function lowerIdentifier(
  node: Identifier,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const mathBound = mathBindingOf(node);
  if (mathBound !== undefined) {
    const value = resolveMathConst(mathBound.member);
    if (value !== undefined) return { op: 'lit', type: f32T, value };
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${node.text}" is Math.${mathBound.member}, a function alias. Call it.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const binding = scope.resolve(node.text);
  if (!binding) {
    if (node.text === 'undefined') {
      return lowerUndefinedValue(node, contextual, sourceFile, scope, diagnostics);
    }
    const removedConst = removedConstantSentence(node.text);
    if (removedConst !== undefined && !declaresValue(declarationOf(node))) {
      pushDiag(diagnostics, sourceFile, node, removedConst, TS_CODES.UNKNOWN_NAME);
      return undefined;
    }
    const c = resolveLangConst(node.text);
    const declared = c === undefined ? undefined : declarationOf(node);
    if (c !== undefined && !declaresValue(declared)) return { op: 'lit', type: f32T, value: c };
    const reported = diagnostics.length;
    const asValue = lowerNamedFunctionValue(node, contextual, sourceFile, scope, diagnostics);
    if (asValue !== undefined) return asValue;
    if (diagnostics.length > reported) return undefined;
    if (
      scope.resolveCallee(node.text) !== undefined ||
      scope.isGenericFunction(node.text) ||
      (declared !== undefined &&
        isFunctionDeclaration(declared) &&
        !scope.declarationRefused(node.text))
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${node.text}" is a function, and a shader has no function values: nothing at run ` +
          `time can hold one, return one or choose between two. Call it where its value is ` +
          `needed, "${node.text}(...)", or hand it to a parameter that takes a function ` +
          `(Rule 8.18).`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (scope.declarationRefused(node.text)) return undefined;
    const host = declarationOf(node);
    if (host !== undefined && isHostDeclaration(host)) {
      pushDiag(diagnostics, sourceFile, node, usedAsValue(node.text), TS_CODES.UNSUPPORTED);
      return undefined;
    }
    if (host !== undefined && isHostGlobalDeclaration(host)) {
      pushDiag(diagnostics, sourceFile, node, readInside(node.text), TS_CODES.UNSUPPORTED);
      return undefined;
    }
    if (unknownNameAlreadyReported(node, node.text, sourceFile, diagnostics)) return undefined;
    const sentence = unknownValueSentence(node);
    if (sentence !== undefined) {
      pushDiag(diagnostics, sourceFile, node, sentence, TS_CODES.UNKNOWN_NAME);
    }
    return undefined;
  }
  switch (binding.kind) {
    case 'param':
      if (isOptional(binding.type)) {
        return lowerOptionalRead(node, binding, contextual, sourceFile, diagnostics);
      }
      return markInferredRead(
        markCarriedRead(
          markAbstractRead(
            markUntypedIntegerRead(
              { op: 'param', type: binding.type, name: irNameOf(binding) },
              binding,
            ),
            node,
            binding.abstract,
          ),
          node,
          carriedOf(binding.carries, binding.inferred),
        ),
        node,
        binding.inferred,
      );
    case 'module':
      return readModuleConst(binding, node);
    case 'modvar': {
      const stage = scope.currentStage();
      if (binding.space === 'workgroup' && (stage === 'vertex' || stage === 'fragment')) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          workgroupStageMessage(node.text, stage),
          TS_CODES.MODULE_VAR,
        );
        return undefined;
      }
      if (refuseBareAtomic(binding.type, node, sourceFile, scope, diagnostics)) return undefined;
      const ref: Expr = { op: 'varref', type: binding.type, name: irNameOf(binding) };
      return markInferredRead(
        markCarriedRead(
          binding.space === 'workgroup' ? withSpan(ref, sourceFile, node) : ref,
          node,
          carriedOf(undefined, binding.inferred),
        ),
        node,
        binding.inferred,
      );
    }
    case 'binding':
    case 'local':
      if (dropsRecoveredUse(sourceFile, binding)) return undefined;
      if (refuseBareAtomic(binding.type, node, sourceFile, scope, diagnostics)) return undefined;
      if (binding.kind === 'local' && isOptional(binding.type)) {
        return lowerOptionalRead(node, binding, contextual, sourceFile, diagnostics);
      }
      {
        const forced = readTypeFor(binding.abstract);
        if (forced !== undefined && binding.abstract !== undefined) {
          noteForcedRead(node, binding.abstract, forced);
          return { op: 'lit', type: forced, value: binding.abstract.value };
        }
      }
      return markInferredRead(
        markCarriedRead(
          markAbstractRead(
            markQuotientRead(
              markUntypedIntegerRead(
                { op: 'varref', type: binding.type, name: irNameOf(binding) },
                binding,
              ),
              binding,
              node,
            ),
            node,
            binding.abstract,
          ),
          node,
          carriedOf(binding.carries, binding.inferred),
        ),
        node,
        binding.inferred,
      );
    case 'override':
      return { op: 'overrideref', type: binding.type, name: binding.name };
    case 'extern':
      return { op: 'externref', type: binding.type, name: irNameOf(binding) };
    default: {
      const never: never = binding.kind;
      throw new Error(`typeshade: unhandled BindingKind ${String(never)}`);
    }
  }
}
