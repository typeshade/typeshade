// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { planInsertions, Projection } from './projection.js';
import { SOURCE, LINES, at, open } from './projection-fixtures.js';

describe('a local built by vector arithmetic has its vector type in the editor', () => {
  it('reports only the real error, at the place the author wrote it', () => {
    const d = open().getDiagnostics('a.shade.ts');
    expect(d.map((x) => x.code)).toEqual(['TS8003']);
    expect(SOURCE.slice(d[0]!.span.start, d[0]!.span.start + d[0]!.span.length)).toBe(
      'bad: i32 = 1.5',
    );
    expect(d[0]!.range.start).toEqual(at(5, 'bad'));
  });

  it('hovers, completes and finds references as a vec2', () => {
    const service = open();
    const hover = service.getHover('a.shade.ts', at(5, 'uv', 1));
    expect(hover?.contents).toContain('const uv: vec2<f32>');
    expect(hover?.range).toEqual({ start: at(5, 'uv'), end: at(5, 'uv', 2) });
    const labels = service.getCompletions('a.shade.ts', at(6, 'uv.x', 3)).map((c) => c.label);
    expect(labels).toEqual(expect.arrayContaining(['x', 'y', 'xy']));
    const refs = service.getReferences('a.shade.ts', at(5, 'uv', 1));
    expect(refs.map((r) => r.range.start)).toEqual([
      at(5, 'uv'),
      at(6, 'tint(uv)', 5),
      at(6, 'uv.x'),
      at(7, 'uv.x'),
      at(7, 'uv.y'),
    ]);
  });

  it('reads a mask, a bitwise result, a double and a module constant as the compiler types them', () => {
    const src = `"use typeshade";
const A = vec3(1., 2., 3.);
const Y = A * 2.;
export function f(a: vec3, b: vec3, u: vec3u, d: vec3f64, md: mat3<f64>): f32 {
  const m = a < b;
  const k = u & u;
  const w = d * f64(2.);
  const t = md * md;
  return select(0., 1., m.x) + f32(k.y) + f32(w.z) + Y.x;
}
`;
    const service = open(src);
    expect(service.getDiagnostics('a.shade.ts')).toEqual([]);
    const lines = src.split('\n');
    const hover = (line: number, name: string): string | undefined =>
      service
        .getHover('a.shade.ts', { line, character: lines[line]!.indexOf(`${name} =`) })
        ?.contents.split('\n')[1];
    expect(hover(4, 'm')).toBe('const m: vec3<bool>');
    expect(hover(5, 'k')).toBe('const k: vec3<u32>');
    expect(hover(6, 'w')).toBe('const w: vec3<f64>');
    expect(hover(7, 't')).toBe('const t: mat3x3<f64>');
    expect(hover(2, 'Y')).toBe('const Y: vec3<f32>');
  });

  it('colours the text as written and nothing the service inserted', () => {
    const tokens = open()
      .getSemanticTokens('a.shade.ts')
      .filter((t) => t.line === 5)
      .map((t) => LINES[5]!.slice(t.character, t.character + t.length));
    expect(tokens).not.toContain(' = p');
    expect(tokens.slice(0, 5)).toEqual(['const', 'uv', '=', 'p', 'xy']);
  });

  it('renames through the projection, and converts offsets against the text as written', () => {
    const service = open();
    const edits = service.rename('a.shade.ts', at(5, 'uv', 1), 'st')['a.shade.ts']!;
    let renamed = SOURCE;
    for (const e of [...edits].sort(
      (a, b) =>
        b.range.start.line - a.range.start.line ||
        b.range.start.character - a.range.start.character,
    )) {
      const s = service.offsetAt('a.shade.ts', e.range.start);
      const t = service.offsetAt('a.shade.ts', e.range.end);
      renamed = renamed.slice(0, s) + e.newText + renamed.slice(t);
    }
    expect(renamed).toContain('const st = p.xy * frame.scale;');
    expect(renamed).toContain('return vec4(st.x, st.y, t, 1);');
    const end = SOURCE.indexOf('\n', SOURCE.indexOf('const uv'));
    expect(service.positionAt('a.shade.ts', end)).toEqual({ line: 5, character: LINES[5]!.length });
  });
});

describe('what is written in, and what is not', () => {
  const planned = (body: string): string[] => {
    const src = `"use typeshade";
export function f(a: vec3, b: vec3, s: f32, m: mat4x4, q: vec4, vi: vec2i, vu: vec3u, vb: vec3b, d: vec3f64, md: mat3<f64>): f32 {
${body}
  return 0;
}
`;
    return planInsertions(src, 'a.shade.ts').map((i) => `${src.slice(i.at - 1, i.at)}${i.text}`);
  };

  it('writes the vector or matrix type of an unannotated arithmetic local', () => {
    expect(planned('  const c = a + b;')).toEqual(['c: vec3']);
    expect(planned('  let n = -a;')).toEqual(['n: vec3']);
    expect(planned('  const mq = m * q;')).toEqual(['q: vec4']);
    expect(planned('  const mm = m * m;')).toEqual(['m: mat4x4']);
    expect(planned('  const w = vi + vec2i(1, 2);')).toEqual(['w: vec2i']);
  });

  it('writes the type of every other operation TypeScript types as a number or a boolean', () => {
    expect(planned('  const lt = a < b;')).toEqual(['t: vec3b']);
    expect(planned('  const ne = a !== b;')).toEqual(['e: vec3b']);
    expect(planned('  const x = vu & vu;')).toEqual(['x: vec3u']);
    expect(planned('  const sh = vu << vu;')).toEqual(['h: vec3u']);
    expect(planned('  const p = a ** b;')).toEqual(['p: vec3']);
    expect(planned('  const nb = !vb;')).toEqual(['b: vec3b']);
    expect(planned('  const t = ~vu;')).toEqual(['t: vec3u']);
    expect(planned('  const pa = +a;')).toEqual(['a: vec3']);
  });

  it('spells an emulated double and a matrix of doubles as the ambient library does', () => {
    expect(planned('  const w = d * f64(2.);')).toEqual(['w: vec3f64']);
    expect(planned('  const mt = md * md;')).toEqual(['t: mat3x3<f64>']);
  });

  it('writes the type of a module constant', () => {
    const src = `"use typeshade";
const A = vec3(1., 2., 3.);
const Y = A * 2.;
export function f(): vec3 {
  return Y;
}
`;
    expect(
      planInsertions(src, 'a.shade.ts').map((i) => `${src.slice(i.at - 1, i.at)}${i.text}`),
    ).toEqual(['Y: vec3']);
  });

  it('leaves alone what TypeScript already types: an annotation, a call, a scalar', () => {
    expect(planned('  const c: vec3 = a + b;')).toEqual([]);
    expect(planned('  const c = vec3(1, 2, 3);')).toEqual([]);
    expect(planned('  const k = s * 2;')).toEqual([]);
    expect(planned('  const d = dot(a, b) * s;')).toEqual([]);
  });

  it('reads & and | on two bools as the bool they are, and on integers leaves them', () => {
    const src = `"use typeshade";
export function f(p: bool, q: bool, r: bool, u: u32): bool {
  const k = p & q | r;
  const n = u | u;
  return k;
}
`;
    const projection = new Projection(src, planInsertions(src, 'b.shade.ts'));
    expect(projection.projected).toContain(
      'const k = ((((p & q) as unknown as bool) | r) as unknown as bool);',
    );
    expect(projection.projected).toContain('const n = u | u;');
  });

  it('hovers, defines, finds and renames the left operand of a bool & or | from its first character', () => {
    const src = `"use typeshade";
function both(pa: bool, qa: bool): bool {
  return pa & qa;
}
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const p = gid.x > u32(2);
  const q = gid.x < u32(9);
  const r = (p | q) & both(p, q);
}
`;
    const lines = src.split('\n');
    const service = open(src);
    const pa = { line: 2, character: lines[2]!.indexOf('pa & qa') };
    expect(service.getHover('a.shade.ts', pa)?.contents).toContain('pa: bool');
    expect(service.getDefinition('a.shade.ts', pa)).toEqual([
      expect.objectContaining({
        range: { start: { line: 1, character: 14 }, end: { line: 1, character: 16 } },
      }),
    ]);
    const p = { line: 7, character: lines[7]!.indexOf('p | q') };
    expect(service.getHover('a.shade.ts', p)?.contents).toContain('const p: bool');
    expect(service.getReferences('a.shade.ts', p, { includeDeclaration: true })).toHaveLength(3);
    expect(service.prepareRename('a.shade.ts', p)).toMatchObject({ placeholder: 'p' });
    const projection = new Projection(src, planInsertions(src, 'a.shade.ts'));
    const start = src.indexOf('pa & qa');
    expect(projection.projected.slice(projection.toProjected(start)).startsWith('pa & qa')).toBe(
      true,
    );
  });

  it('writes nothing into a file without the directive', () => {
    expect(planInsertions('export const x = 1;\n', 'a.ts')).toEqual([]);
  });
});

describe('the offset maps', () => {
  const p = new Projection('ab cd ef', [
    { at: 2, text: ': X' },
    { at: 5, text: ': YY' },
  ]);

  it('builds the projected text', () => {
    expect(p.projected).toBe('ab: X cd: YY ef');
  });

  it('keeps an offset AT an insertion before it, and maps inserted text to its point', () => {
    expect([0, 2, 3, 5, 6, 8].map((o) => p.toProjected(o))).toEqual([0, 2, 6, 8, 13, 15]);
    expect([...Array(p.projected.length + 1).keys()].map((o) => p.toOriginal(o))).toEqual([
      0, 1, 2, 2, 2, 2, 3, 4, 5, 5, 5, 5, 5, 6, 7, 8,
    ]);
    for (let o = 0; o <= 8; o++) expect(p.toOriginal(p.toProjected(o))).toBe(o);
  });
});
