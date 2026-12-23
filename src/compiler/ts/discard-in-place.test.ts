import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const entriesOf = (body: string): string[] => {
  const { result } = bothTake(`"use typeshade";
function killf(x: f32): f32 {
  let s = x;
  for (let i: i32 = 0; i < 12; i++) { s = s * 1.5 + x; }
  if (s > 0.5) { discard; }
  return s;
}
function lazy(a: f32, b: f32): f32 { return b > 0.25 ? a : 1.; }
@fragment export function fs(v: location<0, vec2>): location<0, vec4> {
  let s = 0.;
  ${body}
  return vec4(s, 0., 0., 1.);
}
`);
  return [result.wgsl!, result.glsl!.fragment].map((text) =>
    text.slice(text.search(/fn fs\(|void main\(/)),
  );
};

const linesWithCall = (text: string): string[] => {
  const open: string[] = [];
  const found: string[] = [];
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (line.startsWith('}')) open.pop();
    if (line.includes('killf(')) found.push(open.slice(1).join(' > '));
    if (line.endsWith('{')) open.push(line.match(/\b(if|for|else)\b/)?.[1] ?? line);
  }
  return found;
};

describe('a call that can discard stays inside the control flow around it (#3018)', () => {
  const forms: readonly [where: string, body: string, blocks: readonly string[]][] = [
    [
      'a loop inside an if',
      'if (v.y > 0.25) { for (let i: i32 = 0; i < 20; i++) { s = s * 1.5 + killf(v.x); } }',
      ['if > for'],
    ],
    [
      'a loop that may not run',
      'for (let i: i32 = 0; i < i32(v.y); i++) { s = s * 1.5 + killf(v.x); }',
      ['for'],
    ],
    [
      'an if inside a loop',
      'for (let i: i32 = 0; i < 20; i++) { if (s > v.y) { s = s * 1.5 + killf(v.x); } s = s + 0.1; }',
      ['for > if'],
    ],
    ['the arm of a conditional', 's = v.y > 0.25 ? killf(v.x) : 1.;', ['if']],
    [
      'two ifs that repeat it',
      'if (v.y > 0.25) { s = killf(v.x); } if (v.y > 0.5) { s = s + killf(v.x) * 2.; }',
      ['if', 'if'],
    ],
    [
      'an argument that the called function may not use, which runs always',
      's = lazy(killf(v.x), v.y);',
      [''],
    ],
  ];
  for (const [where, body, blocks] of forms)
    it(where, () => {
      for (const text of entriesOf(body)) expect(linesWithCall(text)).toEqual([...blocks]);
    });
});
