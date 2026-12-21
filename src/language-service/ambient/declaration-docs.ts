import { CONSTANT_DOCS, TYPE_DOCS } from '../docs.js';
import { helperTypeDoc } from './helper-type-docs.js';
import { seeReference, typeSee } from './reference-links.js';
import { renderTsDoc } from './tsdoc.js';
import { TYPE_PARAMETER_DOCS } from './type-parameter-docs.js';

const DECLARED_NAME = /^(?:(?:type|interface) (\w+)\b|declare const (\w+): )/;

function typeBlock(name: string): string {
  return renderTsDoc({
    summary: TYPE_DOCS[name]!,
    ...(Object.hasOwn(TYPE_PARAMETER_DOCS, name) ? { typeParams: TYPE_PARAMETER_DOCS[name]! } : {}),
    see: typeSee(name),
  });
}

function constantBlock(name: string): string {
  return renderTsDoc({ summary: CONSTANT_DOCS[name]!, see: [seeReference('constants', name)] });
}

function blockOf(name: string): string | undefined {
  if (Object.hasOwn(TYPE_DOCS, name)) return typeBlock(name);
  if (Object.hasOwn(CONSTANT_DOCS, name)) return constantBlock(name);
  return helperTypeDoc(name);
}

function dropDocBefore(out: string[]): void {
  if (!out.at(-1)?.trimEnd().endsWith('*/')) return;
  while (out.length > 0 && !out.at(-1)!.trimStart().startsWith('/**')) out.pop();
  out.pop();
}

export function withDeclarationDocs(dts: string): string {
  const documented = new Set<string>();
  const out: string[] = [];
  for (const line of dts.split('\n')) {
    const match = DECLARED_NAME.exec(line);
    const name = match?.[1] ?? match?.[2];
    const block = name === undefined || documented.has(name) ? undefined : blockOf(name);
    if (name !== undefined && block !== undefined) {
      documented.add(name);
      dropDocBefore(out);
      out.push(block);
    }
    out.push(line);
  }
  return out.join('\n');
}
