import { describe, expect, it } from 'bun:test';
import { LAST_START_MS, linkPage, readLinks, type Shaders } from './page.js';

const VERTEX = '#version 300 es\n// </script><script>alert(1)</script> 한글\nvoid main() {}';
const FRAGMENT = '#version 300 es\nvoid main() {}';
const PROGRAM: Shaders = { vertex: VERTEX, fragment: FRAGMENT };
const HLSL = 'float4 main() : SV_TARGET { return 0; } // </script> 한글\n'.repeat(4000);

interface Gl {
  readonly refused?: 'vertex' | 'fragment' | 'link';
  readonly log?: string;
  readonly lost?: boolean;
  readonly none?: boolean;
}

function runPage(page: string, each: (n: number) => Gl = () => ({}), linkMs = 1) {
  const sources: string[] = [];
  let contexts = 0;
  let givenUp = 0;
  let now = 0;
  const context = (n: number) => {
    const { refused, log = 'why', lost = false, none = false } = each(n);
    if (none) return null;
    return {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      getExtension: (name: string) =>
        name === 'WEBGL_debug_shaders'
          ? {
              getTranslatedShaderSource: ({ type }: { type: number }) =>
                `a\n// COMPILER INPUT HLSL BEGIN\n\n${String(type)}${HLSL}// COMPILER INPUT HLSL END\n`,
            }
          : name === 'WEBGL_lose_context'
            ? { loseContext: () => void givenUp++ }
            : null,
      getParameter: () => 'renderer Direct3D11',
      createProgram: () => ({}),
      createShader: (type: number) => ({ type }),
      shaderSource: (_: object, source: string) => void sources.push(source),
      compileShader: () => {},
      attachShader: () => {},
      linkProgram: () => void (now += linkMs),
      isContextLost: () => lost,
      getShaderParameter: ({ type }: { type: number }) =>
        !lost && refused !== (type === 1 ? 'vertex' : 'fragment'),
      getShaderInfoLog: ({ type }: { type: number }) =>
        refused === (type === 1 ? 'vertex' : 'fragment') ? log : null,
      getProgramInfoLog: () => (refused === undefined ? null : log),
      getProgramParameter: () => !lost && refused === undefined,
    };
  };
  const document = {
    createElement: () => ({ getContext: () => context(contexts++) }),
    body: { textContent: '' },
  };
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;
  new Function('document', 'performance', script)(document, { now: () => now });
  return { dom: `<body>${document.body.textContent}</body>`, sources, contexts, givenUp };
}

const linkOne = (gl: Gl) => readLinks(runPage(linkPage([PROGRAM]), () => gl).dom)![0]!;

describe('the page that links the programs of a call', () => {
  it('holds no text of a shader, so no comment ends its script', () => {
    const page = linkPage([PROGRAM, PROGRAM]);
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).not.toContain('alert');
  });

  it('gives each program a context of its own, gives it up, and gives the answers back', () => {
    const second = { vertex: FRAGMENT, fragment: VERTEX };
    const ran = runPage(linkPage([PROGRAM, second]), undefined, 7);
    expect(ran.sources).toEqual([VERTEX, FRAGMENT, FRAGMENT, VERTEX]);
    expect([ran.contexts, ran.givenUp]).toEqual([2, 2]);
    const links = readLinks(ran.dom)!;
    expect(links).toHaveLength(2);
    for (const link of links)
      expect(link).toMatchObject({
        renderer: 'renderer Direct3D11',
        linked: true,
        lost: false,
        milliseconds: 7,
        hlsl: { vertex: `\n1${HLSL}`, fragment: `\n2${HLSL}` },
      });
  });

  it('separates a vertex shader, a fragment shader and a link that is refused', () => {
    const log = "ERROR: 0:10: </script>:END '\u001b[31m'\n";
    expect(linkOne({ refused: 'vertex', log })).toMatchObject({
      linked: false,
      compiled: { vertex: false, fragment: true },
      logs: { vertex: log, fragment: '' },
      hlsl: { vertex: null, fragment: null },
    });
    expect(linkOne({ refused: 'fragment', log })).toMatchObject({
      compiled: { vertex: true, fragment: false },
      logs: { vertex: '', fragment: log },
    });
    expect(linkOne({ refused: 'link', log })).toMatchObject({
      compiled: { vertex: true, fragment: true },
      logs: { vertex: '', fragment: '', program: log },
    });
  });

  it('starts no link after 1 minute, and gives the answers that it has', () => {
    const page = linkPage([PROGRAM, PROGRAM, PROGRAM, PROGRAM]);
    const count = (linkMs: number) => readLinks(runPage(page, undefined, linkMs).dom)!.length;
    expect(LAST_START_MS).toBe(60_000);
    expect(count(1)).toBe(4);
    expect(count(30_001)).toBe(2);
    expect(count(200_000)).toBe(1);
  });

  it('stops at a lost context, and says that a context is missing', () => {
    const page = linkPage([PROGRAM, PROGRAM, PROGRAM]);
    const lost = readLinks(runPage(page, (n) => ({ lost: n === 1 })).dom)!;
    expect(lost.map((l) => l.lost)).toEqual([false, true]);
    expect(linkOne({ refused: 'link', log: '' }).lost).toBe(true);
    const none = readLinks(runPage(page, () => ({ none: true })).dom)!;
    expect(none).toHaveLength(1);
    expect(none[0]).toMatchObject({ renderer: '', linked: false });
  });

  it('gives nothing for a page that did not run', () => {
    expect(readLinks(linkPage([PROGRAM]))).toBeUndefined();
  });
});
