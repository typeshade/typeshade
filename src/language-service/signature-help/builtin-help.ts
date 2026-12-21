import type { CallExpression, SourceFile } from 'typescript/ast';
import type { Signature, Symbol } from 'typescript/sync';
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
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';

const SHOWN_TAGS: ReadonlySet<string> = new Set(['returns', 'see']);

export interface BuiltinCall {
  readonly call: CallExpression;
  readonly symbol: Symbol;
  readonly argumentIndex: number;
  readonly argumentCount: number;
  readonly selectedIndex: () => number;
}

function signatureOf(
  view: ProgramView,
  sourceFile: SourceFile,
  target: CallTarget,
  form: Form,
  resolved: Signature | undefined,
): TypeshadeSignatureHelp['signatures'][number] {
  const docs = docsOfForm(view, sourceFile, target, form, resolved);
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
  found: BuiltinCall,
): number {
  if (
    selected !== undefined &&
    selected.index >= 0 &&
    found.argumentCount === found.call.arguments.length
  )
    return selected.index;
  const { view, sourceFile } = context;
  const candidates = target.rows
    ? ambientSignatures(view, sourceFile, target.name)
    : target.forms.flatMap((f) => f.signature ?? []);
  const picked = candidates[found.selectedIndex()];
  const mapped = picked === undefined ? -1 : indexOfForm(view, target.forms, picked, undefined);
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
  const builtin = builtinSymbolOf(view, sourceFile, found.symbol);
  if (builtin === undefined || builtin.kind === 'constant') return undefined;
  const { target } = builtin;
  const context: CallContext = { view, sourceFile, analysis };
  const selected = selectAtCall(context, target, found.call);
  const resolved = view.checker.getResolvedSignature(found.call);
  const active = activeIndex(context, target, selected, found);
  return {
    signatures: target.forms.map((form, i) =>
      signatureOf(
        view,
        sourceFile,
        target,
        selected !== undefined && i === active && i === selected.index ? selected.form : form,
        i === active && i === selected?.index ? resolved : undefined,
      ),
    ),
    activeSignature: active,
    activeParameter: found.argumentIndex,
  };
}
