import { isRemovedCall } from '../../compiler/ts/removed-names.js';
import { FUNCTION_DOCS } from '../docs.js';
import { generatedOverloads } from '../builtin-signatures.js';
import { renderJSDoc } from './type-docs.js';

export const GENERATED = new Map(
  [...generatedOverloads()].filter(([name]) => !isRemovedCall(name)),
);

export function withGeneratedBuiltins(dts: string): string {
  const pending = new Map(GENERATED);
  const lines = dts.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const name = /^declare function (\w+)[<(]/.exec(line)?.[1];
    const overloads = name === undefined ? undefined : pending.get(name);
    if (name !== undefined && overloads !== undefined) {
      pending.delete(name);
      const doc = FUNCTION_DOCS[name];
      let at = out.length;
      if (out[at - 1]?.trimEnd().endsWith('*/')) {
        while (at > 0 && !out[at - 1]!.trimStart().startsWith('/**')) at--;
        at--;
      }
      out.splice(at, 0, ...overloads.flatMap((o) => [...(doc ? [renderJSDoc(doc)] : []), o]));
    }
    out.push(line);
  }
  if (pending.size > 0) {
    for (const [name, overloads] of pending) {
      const doc = FUNCTION_DOCS[name];
      for (const o of overloads) out.push(...(doc ? [renderJSDoc(doc)] : []), o);
    }
  }
  return out.join('\n');
}
