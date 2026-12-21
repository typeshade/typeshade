import type {
  TypeshadeSemanticTokenModifier,
  TypeshadeSemanticTokenType,
} from "../types.js";

export interface TokenDraft {
  readonly start: number;
  readonly length: number;
  readonly type: TypeshadeSemanticTokenType;
  readonly modifiers: readonly TypeshadeSemanticTokenModifier[];
}

export interface TextWindow {
  readonly lo: number;
  readonly hi: number;
}

export function touchesWindow(
  pos: number,
  end: number,
  window: TextWindow,
): boolean {
  return pos <= window.hi && end >= window.lo;
}
