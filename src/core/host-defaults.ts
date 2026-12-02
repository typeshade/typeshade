// Implements: Rule 8.21 (docs/language-design.md; traced in reqs/).
export function arityRange(
  fn: string,
  required: number,
  total: number,
  got: number,
  gaps: readonly (readonly [string, number])[],
): void {
  if (got >= required && got <= total) return;
  const takes =
    required === total
      ? `${total} argument${total === 1 ? '' : 's'}`
      : `${required} to ${total} arguments`;
  const unfilled = gaps
    .filter(([, at]) => at >= got)
    .map(([name]) => `"${name}" has a default that a host call does not fill yet`);
  throw new TypeError(
    `${fn}() takes ${takes}; got ${got}${unfilled.length === 0 ? '.' : `: ${unfilled.join('; ')}.`}`,
  );
}
