import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { COREDEF } from '../../../core/builtins/coredef.js';
import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import type { WgslSpecDescriptions, WgslSpecOverload } from '../../wgsl-spec/types.js';
import { parameterizationParagraphs, wrapGenerics } from './markdown.js';
import { matchOverload, type NoOverloadReason } from './match-overload.js';
import { collidingTargets, nameMapOf, renameCodeSpans } from './rename.js';
import { parseSpecSignature, signatureLine } from './spec-signature.js';

export interface RemarksForm {
  readonly row: CoreDefRow;
  readonly names: readonly string[];
}

export type NoRemarksReason = NoOverloadReason | 'added by TypeShade';

export type Remarks =
  | {
      readonly kind: 'text';
      readonly text: string;
      readonly adapted: boolean;
      readonly refused: readonly string[];
      readonly overloads: readonly number[];
    }
  | { readonly kind: 'none'; readonly reason: NoRemarksReason };

interface Block {
  readonly overload: number;
  readonly names: readonly string[];
}

const closeSafe = (text: string): string => text.replace(/\*\//g, '*\\/');

function blockText(
  overload: WgslSpecOverload,
  names: readonly string[] | undefined,
): { readonly text: string; readonly refused: readonly string[]; readonly changed: boolean } {
  const signature = parseSpecSignature(overload.signature);
  const specNames = signature.parameters.map((p) => p.name);
  const map = names === undefined ? undefined : nameMapOf(specNames, names);
  const refused =
    map === undefined
      ? []
      : collidingTargets([overload.parameterization, overload.description], map);
  const apply = map !== undefined && refused.length === 0;
  const rename = (text: string): string => (apply ? renameCodeSpans(text, map) : text);
  const line = `\`${signatureLine(signature, apply ? specNames.map((n) => map.get(n)!) : specNames)}\``;
  const parts = [
    line,
    parameterizationParagraphs(rename(overload.parameterization)),
    wrapGenerics(rename(overload.description)),
  ];
  return {
    text: parts.filter((part) => part !== '').join('\n\n'),
    refused,
    changed: apply && specNames.some((n) => map.get(n) !== n),
  };
}

export function remarksOfForms(
  forms: readonly RemarksForm[],
  descriptions: WgslSpecDescriptions = WGSL_SPEC_DESCRIPTIONS,
  matchers: Readonly<Record<string, readonly string[]>> = COREDEF.matchers,
): Remarks {
  const name = forms[0]?.row.name;
  if (name === undefined) throw new Error('spec-remarks: no form');
  const overloads = descriptions.functions[name];
  const blocks: Block[] = [];
  let reason: NoOverloadReason = 'no overload';
  let first = true;
  for (const form of forms) {
    const verdict = matchOverload(form.row, overloads, matchers);
    if (verdict.kind === 'none') {
      if (first) reason = verdict.reason;
      first = false;
      continue;
    }
    first = false;
    if (!blocks.some((b) => b.overload === verdict.overload))
      blocks.push({ overload: verdict.overload, names: form.names });
  }
  if (blocks.length === 0 || overloads === undefined) return { kind: 'none', reason };
  blocks.sort((a, b) => a.overload - b.overload);
  const rendered = blocks.map((b) => blockText(overloads[b.overload]!, b.names));
  const refused = [...new Set(rendered.flatMap((b) => b.refused))];
  const adapted = refused.length === 0 && rendered.some((b) => b.changed);
  const bodies = adapted
    ? rendered.map((b) => b.text)
    : blocks.map((b) => blockText(overloads[b.overload]!, undefined).text);
  const label = `WGSL specification, § \`${name}\`${adapted ? ', adapted (parameter names)' : ''}:`;
  return {
    kind: 'text',
    text: closeSafe([label, ...bodies].join('\n\n')),
    adapted,
    refused,
    overloads: blocks.map((b) => b.overload),
  };
}
