import { tokensOf, type Target, type Token } from './outputs.js';

class Renaming {
  private readonly forward = new Map<string, string>();
  private readonly backward = new Map<string, string>();

  holds(from: string, to: string): boolean {
    const known = this.forward.get(from);
    if (known !== undefined) return known === to;
    if (this.backward.has(to)) return false;
    this.forward.set(from, to);
    this.backward.set(to, from);
    return true;
  }
}

function sameToken(a: Token, b: Token, renamings: Map<string, Renaming>): boolean {
  if (a.role !== b.role || a.chunk !== b.chunk) return false;
  if (a.role === undefined || a.role === 'fixed') return a.text === b.text;
  const scope = a.role === 'global' || a.role === 'member' ? a.role : `${a.role} ${a.chunk}`;
  let renaming = renamings.get(scope);
  if (renaming === undefined) renamings.set(scope, (renaming = new Renaming()));
  return renaming.holds(a.text, b.text);
}

export function alphaDifference(
  a: readonly Token[],
  after: string,
  target: Target,
): string | undefined {
  const b = tokensOf(after, target);
  const renamings = new Map<string, Renaming>();
  const at = a.findIndex((token, i) => !b[i] || !sameToken(token, b[i], renamings));
  if (at < 0 && a.length === b.length) return undefined;
  const here = at < 0 ? a.length : at;
  const near = (tokens: readonly Token[]): string =>
    tokens
      .slice(Math.max(0, here - 4), here + 4)
      .map((t) => t.text)
      .join(' ');
  return `${target}: "${near(a)}" became "${near(b)}"`;
}
