// Implements: Rule 9.5 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import { hidesConstructor } from './abstract-const/constructor-callee.js';
import { nodeAtOffset } from './abstract-const/syntax-lookup.js';
import { relatedSitesOf, setRelatedSites, withMessage } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

const CONVERSION =
  /(?<![\w.])(f32|f64|i32|u32|bool|vec[234](?:f64|[fiub])?|mat[234](?:x[234])?f?|array)(?=\(|<[^()"]*>\()/g;
const REMEDY = /\b(?:write|cast|convert|narrow|choose|widen|splat)\b|\be\.g\.|\bcall array</i;
const OFFER = /^(?:write|cast|convert|narrow|widen)\b/i;
const OFFER_CLAUSE =
  /(?:(?:[,;:]| —)(?: (?:so|or|and))?| (?:so|or|and)) (?:write|cast|convert|narrow|choose|widen|splat|e\.g\.|call(?= array<))(?![\w-]).*$/i;
const NAMES_EDIT = /\b(?:write|e\.g\.) $/i;
const EXAMPLE = /, e\.g\. .*$/;
const SENTENCE_END = /(?<=\.) (?=["A-Z])/;
const BETWEEN = String.raw`(?: or | ?\/ ?|, )`;

interface Offer {
  readonly name: string;
  readonly call: string;
}

const unspaced = (text: string): string => text.replace(/\s+/g, '');

function callAt(text: string, start: number): string {
  let depth = 0;
  for (let i = text.indexOf('(', start); i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

function linesAround(d: { readonly start: number; readonly length: number }, text: string): string {
  const after = text.indexOf('\n', d.start + d.length);
  return text.slice(text.lastIndexOf('\n', d.start) + 1, after < 0 ? undefined : after);
}

function sentencesOf(message: string): string[] {
  const sentences: string[] = [];
  for (const part of message.split(SENTENCE_END)) {
    const last = sentences.at(-1);
    if (last !== undefined && (last.split('"').length - 1) % 2 === 1) {
      sentences[sentences.length - 1] = `${last} ${part}`;
    } else sentences.push(part);
  }
  return sentences;
}

const callsIn = (text: string): Offer[] =>
  [...text.matchAll(CONVERSION)].map((m) => ({ name: m[1]!, call: callAt(text, m.index) }));

const offersOfEdit = (edit: string, authored: string): Offer[] =>
  callsIn(edit).filter((o) => o.call === edit || !authored.includes(unspaced(o.call)));

const readsElementOf = (call: string, text: string, authored: string): boolean =>
  authored.includes(unspaced(call)) &&
  /^(?:\.[a-z_]|\[)/i.test(text.slice(text.indexOf(call) + call.length));

function offersOf(sentence: string, authored: string): Offer[] {
  const parts = sentence.split('"');
  return parts.flatMap((part, i) => {
    if (i % 2 === 0) return callsIn(part).filter((o) => !readsElementOf(o.call, part, authored));
    if (NAMES_EDIT.test(parts[i - 1]!)) return offersOfEdit(part, authored);
    return callsIn(part).filter((o) => !authored.includes(unspaced(o.call)));
  });
}

const literally = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function withoutOffers(
  sentence: string,
  hidden: readonly Offer[],
  authored: string,
): string | undefined {
  let kept = sentence.replace(EXAMPLE, (tail) =>
    hidden.some((o) => tail.includes(o.call)) ? '.' : tail,
  );
  for (const { call } of hidden) {
    const text = literally(call);
    kept = kept.replace(new RegExp(`${text}${BETWEEN}|${BETWEEN}${text}`), '');
  }
  const left = offersOf(kept, authored);
  if (left.length > 0 && !left.some((o) => hidden.some((h) => h.name === o.name))) return kept;
  if (OFFER.test(sentence)) return undefined;
  const stated = sentence.replace(OFFER_CLAUSE, '');
  return stated === sentence || stated === '' ? undefined : `${stated}.`;
}

function hiddenAt(name: string, sourceFile: SourceFile, at: number): boolean {
  const site = nodeAtOffset(sourceFile, at);
  return site !== undefined && hidesConstructor(name, site);
}

export function writesHiddenCast(edit: string, sourceFile: SourceFile, at: number): boolean {
  const authored = unspaced(linesAround({ start: at, length: 0 }, sourceFile.text));
  return offersOfEdit(edit, authored).some((o) => hiddenAt(o.name, sourceFile, at));
}

export function withoutHiddenCasts(
  d: TsCompilerDiagnostic,
  sourceFile: SourceFile,
  imports: (name: string) => boolean = () => false,
): TsCompilerDiagnostic {
  const isHidden = (name: string): boolean => hiddenAt(name, sourceFile, d.start) || imports(name);
  const left = new Set<string>();
  const authored = unspaced(linesAround(d, sourceFile.text));
  const kept = sentencesOf(d.message).flatMap((sentence) => {
    if (!REMEDY.test(sentence)) return [sentence];
    const hidden = offersOf(sentence, authored).filter((o) => isHidden(o.name));
    if (hidden.length === 0) return [sentence];
    for (const { name } of hidden) left.add(name);
    return withoutOffers(sentence, hidden, authored) ?? [];
  });
  if (left.size === 0) return d;
  const names = [...left]
    .map((name) => `"${name}"`)
    .join(', ')
    .replace(/, (?=[^,]*$)/, ' and ');
  const says =
    left.size === 1
      ? 'is declared here, and the declaration hides the built-in conversion of that name'
      : 'are declared here, and the declarations hide the built-in conversions of those names';
  const said = withMessage(d, [...kept, `${names} ${says} (Rule 9.5).`].join(' '));
  setRelatedSites(said, relatedSitesOf(d));
  return said;
}
