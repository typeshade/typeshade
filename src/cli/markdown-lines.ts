export interface MarkdownLine {
  readonly start: number;
  readonly text: string;
  readonly code: boolean;
  readonly prose: string;
}

export interface MarkdownLines {
  readonly lines: readonly MarkdownLine[];
  readonly endsInFence: boolean;
}

const FENCE_OPEN = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const BLOCK_COMMENT = /^ {0,3}<!--/;

function afterComments(text: string): { prose: string; open: boolean } {
  let rest = text;
  while (BLOCK_COMMENT.test(rest)) {
    const end = rest.indexOf('-->', rest.indexOf('<!--') + 2);
    if (end < 0) return { prose: '', open: true };
    rest = rest.slice(end + 3);
  }
  return { prose: rest, open: false };
}

export function markdownLines(markdown: string): MarkdownLines {
  const lines: MarkdownLine[] = [];
  let fence = '';
  let comment = false;
  for (const match of markdown.matchAll(/([^\r\n]*)(?:\r\n|\r|\n|$)/g)) {
    const bom = match.index === 0 && match[1]!.startsWith('\uFEFF') ? 1 : 0;
    const start = match.index + bom;
    const text = match[1]!.slice(bom);
    let code = false;
    let prose = '';
    if (comment) {
      const end = text.indexOf('-->');
      comment = end < 0;
      prose = comment ? '' : text.slice(end + 3);
    } else if (fence) {
      code = true;
      if (FENCE_CLOSE.exec(text)?.[1]!.startsWith(fence)) fence = '';
    } else {
      fence = FENCE_OPEN.exec(text)?.[1] ?? '';
      code = fence !== '';
      if (!code) ({ prose, open: comment } = afterComments(text));
    }
    lines.push({ start, text, code, prose });
  }
  return { lines, endsInFence: fence !== '' };
}
