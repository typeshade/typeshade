import type { CallExpression, SignatureDeclaration, SourceFile } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { builtinSymbolOf } from '../hover/builtin-target.js';
import {
  indexOfForm,
  resolvedDeclaration,
  selectAtCall,
  type CallContext,
  type CallTarget,
  type SelectedForm,
} from '../hover/call-line.js';
import { loweredTypeAt } from '../hover/call-types.js';
import { spellShaderType } from '../hover/spell-type.js';
import { docsOfForm } from '../hover/form-docs.js';
import {
  admittedSentence,
  ambientOverloads,
  formLine,
  parameterText,
  type Form,
} from '../hover/forms.js';
import type { HoverTag } from '../hover/name-model.js';
import { renderTags } from '../hover/render-name.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';

const SHOWN_TAGS: ReadonlySet<string> = new Set(['returns', 'see']);

export interface BuiltinCall {
  readonly call: CallExpression;
  readonly symbol: Symbol;
  readonly argumentIndex: number;
  readonly argumentCount: number;
  readonly refused: boolean;
  readonly selectedIndex: () => number;
}

function signatureOf(
  target: CallTarget,
  form: Form,
  resolved: SignatureDeclaration | undefined,
): TypeshadeSignatureHelp['signatures'][number] {
  const docs = docsOfForm(target, form, resolved);
  const sections = [
    docs.documentation,
    admittedSentence(form),
    ...renderTags(docs.tags.filter((t) => SHOWN_TAGS.has(t.name))),
  ].filter((s) => s !== '');
  const parameterTag = (name: string): HoverTag | undefined =>
    docs.tags.find((t) => t.name === 'param' && t.parameter === name);
  return {
    label: formLine(form, ''),
    documentation: sections.length === 0 ? undefined : sections.join('\n\n'),
    parameters: form.parameters.map((p) => ({
      label: parameterText(p),
      documentation: parameterTag(p.name)?.text || undefined,
    })),
  };
}

const isInWrittenArgument = (found: BuiltinCall): boolean =>
  found.argumentIndex < found.call.arguments.length;

function holdsTheWritten(context: CallContext, target: CallTarget, found: BuiltinCall): number {
  const written = found.call.arguments.map((argument) => {
    const type = loweredTypeAt(context.analysis, context.sourceFile, argument);
    return type === undefined ? undefined : spellShaderType(type);
  });
  return target.forms.findIndex(
    (form) =>
      form.parameters.length >= found.argumentCount &&
      written.every((type, i) => type === undefined || form.parameters[i]?.type === type),
  );
}

function activeIndex(
  context: CallContext,
  target: CallTarget,
  selected: SelectedForm | undefined,
  found: BuiltinCall,
): number {
  if (found.refused) {
    const holding = holdsTheWritten(context, target, found);
    if (holding >= 0) return holding;
  }
  if (
    selected !== undefined &&
    selected.index >= 0 &&
    found.argumentCount === found.call.arguments.length
  )
    return selected.index;
  const candidates = target.rows
    ? ambientOverloads(target.library, target.name)
    : target.forms.flatMap((f) => f.declaration ?? []);
  const picked = candidates[found.selectedIndex()];
  const mapped =
    picked === undefined ? -1 : indexOfForm(target.library, target.forms, picked, undefined);
  if (mapped >= 0) return mapped;
  return Math.max(
    target.forms.findIndex((f) => f.parameters.length >= found.argumentCount),
    0,
  );
}

export function builtinSignatureHelp(
  view: ProgramView,
  sourceFile: SourceFile,
  analysis: CompileTsSourceResult,
  found: BuiltinCall,
): TypeshadeSignatureHelp | undefined {
  const builtin = builtinSymbolOf(view, found.symbol);
  if (builtin === undefined || builtin.kind === 'constant') return undefined;
  const { target } = builtin;
  const context: CallContext = { view, sourceFile, analysis };
  const selected = selectAtCall(context, target, found.call);
  const resolved = selected?.declaration ?? resolvedDeclaration(view, found.call)?.declaration;
  const active = activeIndex(context, target, selected, found);
  const isShown = (i: number): boolean =>
    !found.refused &&
    i === active &&
    selected !== undefined &&
    (selected.index === i || (selected.index < 0 && isInWrittenArgument(found)));
  return {
    signatures: target.forms.map((form, i) =>
      isShown(i)
        ? signatureOf(target, selected!.form, resolved)
        : signatureOf(target, form, undefined),
    ),
    activeSignature: active,
    activeParameter: found.argumentIndex,
  };
}
