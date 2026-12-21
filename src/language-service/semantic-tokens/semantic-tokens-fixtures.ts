import { createTypeshadeLanguageService } from "../service.js";
import type { TypeshadeSemanticToken } from "../types.js";

export function tokensOf(source: string): readonly TypeshadeSemanticToken[] {
  const service = createTypeshadeLanguageService();
  service.openDocument("/w/a.shade.ts", source);
  return service.getSemanticTokens("/w/a.shade.ts");
}

export function tokenOf(
  source: string,
  tokens: readonly TypeshadeSemanticToken[],
  text: string,
  occurrence = 0,
): TypeshadeSemanticToken | undefined {
  let offset = -1;
  for (let seen = 0; seen <= occurrence; seen++)
    offset = source.indexOf(text, offset + 1);
  const before = source.slice(0, offset).split("\n");
  const line = before.length - 1;
  const character = before[line]!.length;
  return tokens.find(
    (token) => token.line === line && token.character === character,
  );
}
