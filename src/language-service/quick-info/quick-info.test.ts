import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';
import { LanguageSession } from '../session/language-session.js';
import { request } from '../session/request.js';
import { quickInfoAt, type QuickInfo } from './quick-info.js';

const URI = '/p/main.shade.ts';
const LIB_URI = '/p/lib.shade.ts';

const LIB = `"use typeshade";
/** Scales a value twice. */
export function twice(x: f32): f32 { return x * 2.; }
export class Ray { constructor(o: vec3, d: vec3) {} }
export interface Light { power: f32 }
`;

const MAIN = `"use typeshade";
import { twice, Ray as Beam, Light } from './lib.shade.ts';
export function f<T extends f32>(x: T, l: Light): f32 {
  const ray = new Beam(vec3(0.), vec3(1.));
  const lit: Light = { power: 1. };
  return twice(x) + f32(l.power) + lit.power;
}
`;

const quickInfoOf = (needle: string, skip = 0, from = 0): QuickInfo | undefined => {
  const session = new LanguageSession({
    readDocument: (uri) => (uri === LIB_URI ? LIB : undefined),
  });
  session.openDocument(URI, MAIN, undefined);
  try {
    return request(session, (view) =>
      quickInfoAt(view, view.sourceFile(URI)!, MAIN.indexOf(needle, from) + skip),
    );
  } finally {
    session.closeDocument(URI);
  }
};

describe('an imported name', () => {
  it('shows the declaration it stands for, its import line and the documentation', () => {
    const info = quickInfoOf('twice,');
    expect(info?.display).toBe('(alias) function twice(x: f32): f32\nimport twice');
    expect(info?.documentation).toBe('Scales a value twice.');
  });

  it('shows the called signature without a word at a call', () => {
    expect(quickInfoOf('twice(x)')?.display).toBe('(alias) twice(x: f32): f32\nimport twice');
  });

  it('shows the constructor of an imported class at a new expression, under the name it has here', () => {
    expect(quickInfoOf('Beam(vec3')?.display).toBe(
      '(alias) new Beam(o: vec3, d: vec3): Beam\nimport Beam',
    );
    expect(quickInfoOf('new Beam')?.display).toBe(
      '(alias) new Beam(o: vec3, d: vec3): Beam\nimport Beam',
    );
  });

  it('shows an imported interface under its own word', () => {
    expect(quickInfoOf('Light }')?.display).toBe('(alias) interface Light\nimport Light');
  });
});

describe('a call', () => {
  it('shows the first of an overloaded value and how many more there are', () => {
    expect(quickInfoOf('f32(l')?.display).toBe(
      'function f32(value: number | bool): f32 (+1 overload)',
    );
  });
});

describe('a variable of a type parameter', () => {
  it('shows the constraint the parameter was written with', () => {
    expect(quickInfoOf('x: T')?.display).toBe('(parameter) x: T extends f32');
  });
});

describe('a property written in an object literal', () => {
  it('reads the property of the type the literal is given', () => {
    const info = quickInfoOf('power: 1.');
    expect(info?.display).toBe('(property) Light.power: f32');
    expect(info?.property).toBe(true);
    expect(info?.owner).toBe('Light');
  });
});

describe('a position with nothing to show', () => {
  it('has no quick info at punctuation or in whitespace', () => {
    expect(quickInfoOf('{ power')).toBeUndefined();
    expect(quickInfoOf('\n', 0, 1)).toBeUndefined();
  });
});

describe('the documentation of a declaration of the program', () => {
  it('keeps a {@link} as a code span or a Markdown link, in both halves', () => {
    const source = `"use typeshade";
/** A light. See {@link Light2} and {@link https://example.com/x | the site}. */
class Light {
  pos: f32 = 1.;
}
/** Other. */
class Light2 {
  c: f32 = 2.;
}
export function f(): f32 {
  const light = new Light();
  return light.pos + new Light2().c;
}
`;
    const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
    expect(halves.hover('Light {')).toContain(
      'A light. See `Light2` and [the site](https://example.com/x).',
    );
  });

  it('keeps a {@link} of the ambient library', () => {
    const source = `"use typeshade";\ndeclare const t: StorageAccess;\n`;
    const service = createTypeshadeLanguageService();
    service.openDocument(URI, source);
    const at = service.positionAt(URI, source.indexOf('StorageAccess'));
    expect(service.getHover(URI, at)?.contents).toContain('which `texture_storage_2d` enforces.');
  });
});

describe('the word `constructor` of a class', () => {
  const SOURCE = `"use typeshade";
/** A box. */
class Box<T> {
  v: T;
  /** Fills a box. */
  constructor(v: T) { this.v = v; }
}
class Two {
  a: f32;
  constructor(a: f32);
  constructor(a: i32);
  constructor(a: f32 | i32) { this.a = f32(a); }
}
class constructor { constructor(x: f32) {} }
`;

  it('shows the signature and the comment of that constructor', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(URI, SOURCE);
    const shown = [...SOURCE.matchAll(/constructor/g)].map(
      ({ index }) => service.getHover(URI, service.positionAt(URI, index))?.contents,
    );
    const line = (signature: string): string => `\`\`\`ts\n${signature}\n\`\`\``;
    expect(shown).toEqual([
      `${line('constructor Box<T>(v: T): Box<T>')}\n\nFills a box.`,
      line('constructor Two(a: f32): Two (+1 overload)'),
      line('constructor Two(a: i32): Two (+1 overload)'),
      line('constructor Two(a: f32): Two (+1 overload)'),
      line('class constructor'),
      line('constructor constructor(x: f32): constructor'),
    ]);
  });
});
