import { describe, expect, it } from "vitest";
import { createTypeshadeLanguageService } from "../service.js";
import type { TypeshadeCompletionItem } from "../types.js";

const URI = "/w/a.shade.ts";

function completionsAt(marked: string): readonly TypeshadeCompletionItem[] {
  const offset = marked.indexOf("@@");
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, marked.replace("@@", ""));
  return service.getCompletions(URI, service.positionAt(URI, offset));
}

const labels = (items: readonly TypeshadeCompletionItem[]): string[] =>
  items.map((i) => i.label);

describe("the scope completions of the TypeScript program", () => {
  const source = `"use typeshade";
function helper(a: f32): f32 { return a }
export function f(x: f32): f32 {
  const local = 1
  return @@
}
`;

  it("list a local, a parameter, a function and an ambient function, with no auto import", () => {
    const items = completionsAt(source);
    expect(labels(items)).toEqual(
      expect.arrayContaining(["local", "x", "helper", "sin", "vec3"]),
    );
    expect(items.find((i) => i.label === "local")?.kind).toBe("variable");
    expect(items.find((i) => i.label === "helper")?.kind).toBe("function");
    expect(items.find((i) => i.label === "return")?.kind).toBe("keyword");
  });

  it("order the list by sort text, then by name without regard to case, lower case first", () => {
    const items = completionsAt(source).filter((i) => i.sortText !== undefined);
    const keys = items.map((i) => i.sortText);
    expect([...keys].sort()).toEqual(keys);
    const names = items.filter((i) => i.sortText === "15").map((i) => i.label);
    const lowered = names.map((name) => name.toLowerCase());
    expect([...lowered].sort()).toEqual(lowered);
    expect(names.indexOf("array")).toBeLessThan(names.indexOf("Array"));
  });

  it("offer the vector snippets in an expression and not in a type position", () => {
    expect(
      labels(completionsAt(source).filter((i) => i.kind === "snippet")),
    ).toEqual(["vec2", "vec3", "vec4"]);
    const inType = completionsAt(
      `"use typeshade";\nexport function f(x: @@): f32 { return 1 }\n`,
    );
    expect(inType.filter((i) => i.kind === "snippet")).toEqual([]);
  });
});

describe("the member completions of the TypeScript program", () => {
  it("give an optional field its plain name", () => {
    const items = completionsAt(
      `"use typeshade";\nclass Hit { t: f32; radius?: f32 }\nexport function f(h: Hit): f32 {\n  h.@@\n  return 1\n}\n`,
    );
    expect(labels(items)).toEqual(["radius", "t"]);
    expect(items.every((i) => i.kind === "field")).toBe(true);
  });

  it("list the members of a vector and of an array, and none of the brand properties", () => {
    const vector = completionsAt(
      `"use typeshade";\nexport function f(v: vec3): f32 {\n  return v.@@\n}\n`,
    );
    const array = completionsAt(
      `"use typeshade";\nexport function f(a: f32[]): f32 {\n  return a.@@\n}\n`,
    );
    for (const name of ["vecTag", "arrayTag", "Symbol", "0", "1"]) {
      expect(labels(vector), name).not.toContain(name);
      expect(labels(array), name).not.toContain(name);
    }
    expect(labels(vector)).toContain("x");
    expect(labels(array)).toContain("length");
  });

  it("show an accessor as a variable and a method as a function", () => {
    const items = completionsAt(
      `"use typeshade";\nclass Box {\n  get size(): f32 { return 1 }\n  grow(): f32 { return 2 }\n}\nexport function f(b: Box): f32 {\n  return b.@@\n}\n`,
    );
    expect(items.find((i) => i.label === "size")?.kind).toBe("variable");
    expect(items.find((i) => i.label === "grow")?.kind).toBe("function");
  });
});

describe("what the scope completions leave out", () => {
  const noise = `"use typeshade";
class Noise {
  static hash(p: f32): f32 { return p }
  static value(p: f32): f32 {
    return @@
  }
}
`;

  it("are the static members of the class around a static method", () => {
    const inBody = labels(completionsAt(noise));
    expect(inBody).toContain("Noise");
    expect(inBody).not.toContain("hash");
    expect(inBody).not.toContain("prototype");
  });

  it("are the type parameter inside its own declaration, which stays in the signature after it", () => {
    const own = completionsAt(
      `"use typeshade";\nexport function twice<T extends @@>(x: T): T { return x }\n`,
    );
    expect(labels(own)).not.toContain("T");
    const after = completionsAt(
      `"use typeshade";\nexport function twice<T extends f32>(x: @@): T { return x }\n`,
    );
    expect(labels(after)).toContain("T");
  });
});

describe("what the class body completions offer", () => {
  it("are the members that a subclass can override, and the members inside an object literal", () => {
    const source = `"use typeshade";
abstract class Shape {
  abstract area(): f32;
  scale: f32 = 1
}
class Disc extends Shape {
  @@
}
`;
    expect(labels(completionsAt(source))).toEqual(
      expect.arrayContaining(["area", "scale"]),
    );
    const literal = completionsAt(
      `"use typeshade";\nclass Hit { t: f32; radius: f32 }\nexport function f(): Hit {\n  return { @@ }\n}\n`,
    );
    expect(labels(literal)).toEqual(expect.arrayContaining(["t", "radius"]));
  });
});

describe("the completions that name a private field or a destructured property", () => {
  it("keep the `#` of a private name after `this.`, beside a getter of the same name", () => {
    const items = completionsAt(
      `"use typeshade";\nclass Box {\n  #width: f32 = 1;\n  get width(): f32 { return this.#width }\n  grow(): f32 {\n    return this.@@\n  }\n}\n`,
    );
    expect(labels(items)).toEqual(
      expect.arrayContaining(["#width", "width", "grow"]),
    );
  });

  it("list the properties inside an object binding pattern", () => {
    const items = completionsAt(
      `"use typeshade";\nclass Hit { t: f32; radius: f32 }\nexport function f(h: Hit): f32 {\n  const { @@ } = h\n  return 1\n}\n`,
    );
    expect(labels(items)).toEqual(expect.arrayContaining(["t", "radius"]));
  });
});
