import ts from 'typescript';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { builtinSymbolOf } from '../hover/builtin-target.js';
import {
  indexOfForm,
  selectAtCall,
  type CallContext,
  type CallTarget,
  type SelectedForm,
} from '../hover/call-line.js';
import { docsOfForm } from '../hover/form-docs.js';
import {
  admittedSentence,
  ambientSignatures,
  formLine,
  parameterText,
  type Form,
} from '../hover/forms.js';
import type { HoverTag } from '../hover/name-model.js';
import { renderTags } from '../hover/render-name.js';
import type { TypeshadeSignatureHelp } from '../types.js';

const SHOWN_TAGS: ReadonlySet<string> = new Set(['returns', 'see']);

export interface BuiltinCall {
  readonly call: ts.CallExpression;
  readonly symbol: ts.Symbol;
}

function signatureOf(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  target: CallTarget,
  form: Form,
  resolved: ts.Signature | undefined,
): TypeshadeSignatureHelp['signatures'][number] {
  const docs = docsOfForm(checker, sourceFile, target, form, resolved);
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

function activeIndex(
  context: CallContext,
  target: CallTarget,
  selected: SelectedForm | undefined,
  items: ts.SignatureHelpItems,
  call: ts.CallExpression,
): number {
  if (
    selected !== undefined &&
    selected.index >= 0 &&
    items.argumentCount === call.arguments.length
  )
    return selected.index;
  const { checker, sourceFile } = context;
  const candidates = target.rows
    ? ambientSignatures(checker, sourceFile, target.name)
    : target.forms.flatMap((f) => f.signature ?? []);
  const picked = candidates[items.selectedItemIndex];
  const mapped = picked === undefined ? -1 : indexOfForm(checker, target.forms, picked, undefined);
  if (mapped >= 0) return mapped;
  return Math.max(
    target.forms.findIndex((f) => f.parameters.length >= items.argumentCount),
    0,
  );
}

export function builtinSignatureHelp(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  analysis: CompileTsSourceResult,
  found: BuiltinCall,
  items: ts.SignatureHelpItems,
): TypeshadeSignatureHelp | undefined {
  const builtin = builtinSymbolOf(checker, sourceFile, found.symbol);
  if (builtin === undefined || builtin.kind === 'constant') return undefined;
  const { target } = builtin;
  const selected = selectAtCall({ checker, sourceFile, analysis }, target, found.call);
  const resolved = checker.getResolvedSignature(found.call);
  const active = activeIndex(
    { checker, sourceFile, analysis },
    target,
    selected,
    items,
    found.call,
  );
  return {
    signatures: target.forms.map((form, i) =>
      signatureOf(
        checker,
        sourceFile,
        target,
        selected !== undefined && i === active && i === selected.index ? selected.form : form,
        i === active && i === selected?.index ? resolved : undefined,
      ),
    ),
    activeSignature: active,
    activeParameter: items.argumentIndex,
  };
}
