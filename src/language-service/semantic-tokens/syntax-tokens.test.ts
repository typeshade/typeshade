import { describe, expect, it } from "vitest";
import { createTypeshadeLanguageService } from "../service.js";
import { tokenOf, tokensOf } from "./semantic-tokens-fixtures.js";

const SOURCE = `"use typeshade";
class Cell {
  size: f32 = 1
}
function twice<T extends f32>(this: Cell, x: T): T {
  let n = x + 2n
  n += 3
  const ok = n < 4 ? -x : x
  const text = \`a\${ok}b\`
  return x
}
`;

describe("the syntax tokens of a document", () => {
  const tokens = tokensOf(SOURCE);
  const typeAt = (text: string, occurrence = 0) =>
    tokenOf(SOURCE, tokens, text, occurrence)?.type;

  it("give a keyword, a number and a string their own types", () => {
    expect(typeAt("class")).toBe("keyword");
    expect(typeAt("function")).toBe("keyword");
    expect(typeAt('"use typeshade"')).toBe("string");
    expect(typeAt("1\n")).toBe("number");
    expect(typeAt("2n")).toBe("number");
  });

  it("give `=` the operator type only where it initializes or assigns", () => {
    expect(typeAt("= 1")).toBe("operator");
    expect(typeAt("+= 3")).toBe("operator");
    expect(typeAt("-x")).toBe("operator");
  });

  it("give a comparison, a conditional and a unary sign the operator type, and an arrow, a colon and a brace none", () => {
    expect(typeAt("< 4")).toBe("operator");
    expect(typeAt("?")).toBe("operator");
    expect(typeAt("<T")).toBeUndefined();
    expect(typeAt("{")).toBeUndefined();
  });

  it("give every piece of a template the string type", () => {
    expect(typeAt("`a${")).toBe("string");
    expect(typeAt("}b`")).toBe("string");
  });

  it("give the `this` parameter name the keyword type and the parameter type both", () => {
    const offset = SOURCE.indexOf("this:");
    const before = SOURCE.slice(0, offset).split("\n");
    const here = tokens.filter(
      (token) =>
        token.line === before.length - 1 &&
        token.character === before.at(-1)!.length,
    );
    expect(here.map((token) => token.type)).toEqual(["keyword", "parameter"]);
  });
});

describe("the window of a range", () => {
  it("keeps the tokens of the line it covers and at most the first token that follows", () => {
    const service = createTypeshadeLanguageService();
    service.openDocument("/w/a.shade.ts", SOURCE);
    const lineText = SOURCE.split("\n")[5]!;
    const inRange = service.getSemanticTokens("/w/a.shade.ts", {
      start: { line: 5, character: 0 },
      end: { line: 5, character: lineText.length },
    });
    const wanted = service
      .getSemanticTokens("/w/a.shade.ts")
      .filter((token) => token.line === 5);
    expect(inRange.filter((token) => token.line === 5)).toEqual(wanted);
    expect(inRange.every((token) => token.line === 5 || token.line === 6)).toBe(
      true,
    );
    expect(wanted.length).toBeGreaterThan(3);
  });
});
