import type { TypeshadePosition } from '../../language-service/types.js';
import type { ToolContext } from './context.js';
import { notAShader } from './shaders.js';

export function outline(context: ToolContext, input: { file: string }): string {
  const { workspace, documents } = context;
  documents.beginRequest();
  const path = workspace.resolve(input.file);
  const display = workspace.display(path);
  const f = documents.open(path);
  if (!f.isShader) return notAShader(display);
  const symbols = documents.shade.getDocumentSymbols(f.uri);
  if (symbols.length === 0) return `${display}: no declarations.`;
  const out = [`${display}:`];
  for (const symbol of symbols) {
    const { code, note } = signatureAt(context, f.uri, symbol.selectionRange.start);
    const first = symbol.range.start.line + 1;
    const last = symbol.range.end.line + 1;
    const lines = first === last ? `line ${first}` : `lines ${first}-${last}`;
    const stage = symbol.kind === 'entry' && symbol.detail ? `, ${symbol.detail} entry` : '';
    out.push(`${symbol.kind} ${code ?? symbol.name}  (${lines}${stage})${note ? `  ${note}` : ''}`);
    if (symbol.kind === 'struct') {
      for (const field of symbol.children ?? []) {
        const sig = signatureAt(context, f.uri, field.selectionRange.start).code;
        out.push(`  ${sig ?? field.name}`);
      }
    }
  }
  return out.join('\n');
}

function signatureAt(
  { documents }: ToolContext,
  uri: string,
  position: TypeshadePosition,
): { code?: string | undefined; note?: string | undefined } {
  const contents = documents.shade.getHover(uri, position)?.contents;
  if (contents === undefined) return {};
  const block = /```ts\n([^\n]*)\n```/.exec(contents);
  const code = block?.[1]
    ?.replace(/^\((property|parameter)\) (\w+\.)?/, '')
    .replace(/^(class|function|const|let|var|interface|type) /, '');
  const after = block ? contents.slice(block.index + block[0].length).trim() : '';
  const note = after.split('\n')[0] || undefined;
  return { code, note };
}
