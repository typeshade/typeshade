import { describe, expect, it } from 'bun:test';
import { runCli, type CliHost } from '../run.js';
import { USAGE } from '../usage.js';

const TWO_MODES = `"use typeshade";

declare function hostProject(position: vec2): vec4;

interface Varyings {
  position: builtin<"position">;
  uv: location<0, vec2>;
}

@vertex
export function vs(corner: location<0, vec2>): Varyings {
  return { position: hostProject(corner), uv: corner };
}

@fragment
export function fs(input: Varyings): location<0, vec4> {
  let color = vec4(input.uv, 0, 1);
  if (input.uv.x > 0.5) {
    color = color * sin(input.uv.y) + cos(input.uv.x);
  } else {
    color = color * exp(input.uv.y) + sqrt(input.uv.x);
  }
  return color;
}
`;

function explain(...more: readonly string[]): string {
  let out = '';
  const host = {
    cwd: '/p',
    readFile: (path: string) => (path === '/p/modes.shade.ts' ? TWO_MODES : undefined),
    kind: (path: string) => (path === '/p/modes.shade.ts' ? 'file' : undefined),
    stdout: (text: string) => (out += text),
    stderr: (text: string) => (out += text),
  } as unknown as CliHost;
  runCli(['explain', ...more, 'modes.shade.ts'], host, { version: '9.9.9' });
  return out;
}

const count = (value: number) => ({ value, countedOnce: [], unknown: [] });

describe('typeshade explain of a shader with two modes (change 0230)', () => {
  it('gives one mode as written, the two that each target computes, and a row for each arm', () => {
    expect(explain()).toMatchInlineSnapshot(`
      "modes.shade.ts

      vs, @vertex, line 11

                                                as written     WGSL     GLSL
        math calls in one run, at most                   0        0        0
        arithmetic in one run, at most                   0        0        0
        characters in the functions it reaches                  130      115
        texture reads in one run, at least                        0        0
        texture reads in one run, at most                   unknown  unknown

        no loops

        functions             line  at most in one run  math calls  arithmetic      WGSL      GLSL  called at line  in the text
        vs                      11                   1           0           0  130 100%  115 100%  the entry       1 function
        no source line known                                     0           0    0   0%    0   0%

        unknown, line 11: the host's shader text supplies a function that this entry calls

      fs, @fragment, line 16

                                                as written  WGSL  GLSL
        math calls in one run, at most                   2     4     4
        arithmetic in one run, at most                   3     5     5
        characters in the functions it reaches               267   173
        texture reads in one run, at least                     0     0
        texture reads in one run, at most                      0     0
        WGSL and GLSL compute both arms: line 18

        one run, by branch  in  math calls  arithmetic
        line 18  if         fs           2           3
        line 20  else       fs           2           3

        no loops

        functions             line  at most in one run  math calls  arithmetic      WGSL      GLSL  called at line  in the text
        fs                      16                   1           4           5  267 100%  173 100%  the entry       1 function
        no source line known                                     0           0    0   0%    0   0%

      A generic function, a member of a generic class and a function that takes a function are not listed when nothing calls them, because the compiled program does not hold them.

      "
    `);
  });

  it('gives the branches in the JSON of version 2, and nothing that only the text needs', () => {
    const report = JSON.parse(explain('--format', 'json'));
    expect(report.version).toBe(2);
    const [vs, fs] = report.files[0].entries;
    expect(vs.writtenBranches).toEqual([]);
    const operations = { mathCalls: count(2), arithmetic: count(3) };
    expect(fs.writtenBranches).toEqual([
      {
        function: fs.id,
        file: 'modes.shade.ts',
        line: 18,
        column: 3,
        kind: 'if',
        arms: [
          { kind: 'if', line: 18, column: 3, operations },
          { kind: 'else', line: 20, column: 5, operations },
        ],
      },
    ]);
    expect(Object.keys(fs).at(-1)).toBe('writtenBranches');
  });

  it('says in the help what counts and what the number is not', () => {
    const help = USAGE.replaceAll('\n', ' ');
    expect(help).toContain('Of the arms of a branch only the largest counts.');
    expect(help).toContain('also when their conditions exclude each other');
    expect(help).toContain('can write a branch as a choice of two values');
    expect(help).toContain('run both arms for neighbouring pixels');
  });
});
