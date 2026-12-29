import { describe, expect, it } from 'bun:test';
import { linkPage, readLink } from './page.js';

const VERTEX = '#version 300 es\n// </script><script>alert(1)</script> 한글\nvoid main() {}';
const FRAGMENT = '#version 300 es\nvoid main() {}';
const HLSL = 'float4 main() : SV_TARGET { return 0; } // </script> 한글\n'.repeat(4000);

function runPage(
  page: string,
  linked: boolean,
  log: string | null = null,
): { dom: string; sources: string[] } {
  const sources: string[] = [];
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    LINK_STATUS: 3,
    RENDERER: 4,
    getExtension: (name: string) =>
      name === 'WEBGL_debug_shaders'
        ? {
            getTranslatedShaderSource: () =>
              `a\n// COMPILER INPUT HLSL BEGIN\n\n${HLSL}// COMPILER INPUT HLSL END\n`,
          }
        : null,
    getParameter: () => 'renderer Direct3D11',
    createProgram: () => ({}),
    createShader: () => ({}),
    shaderSource: (_: object, source: string) => void sources.push(source),
    compileShader: () => {},
    attachShader: () => {},
    linkProgram: () => {},
    getProgramInfoLog: () => log,
    getProgramParameter: () => linked,
  };
  const document = {
    createElement: () => ({ getContext: () => gl }),
    body: { textContent: '' },
  };
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;
  new Function('document', script)(document);
  return { dom: `<body>${document.body.textContent}</body>`, sources };
}

describe('the page that links a program', () => {
  it('holds no text of a shader, so no comment ends its script', () => {
    const page = linkPage(VERTEX, FRAGMENT);
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).not.toContain('alert');
  });

  it('gives the shaders to WebGL2 and the answer back as they are', () => {
    const { dom, sources } = runPage(linkPage(VERTEX, FRAGMENT), true);
    expect(sources).toEqual([VERTEX, FRAGMENT]);
    expect(readLink(dom)).toMatchObject({
      renderer: 'renderer Direct3D11',
      linked: true,
      hlsl: `\n${HLSL}`,
    });
  });

  it('says whether the log of the program is empty, and never gives the log', () => {
    const lost = runPage(linkPage(VERTEX, FRAGMENT), false).dom;
    expect(readLink(lost)).toMatchObject({ linked: false, emptyLog: true });
    const { dom } = runPage(linkPage(VERTEX, FRAGMENT), false, "error: '_ts_ret_4'");
    expect(readLink(dom)).toMatchObject({ linked: false, emptyLog: false });
    expect(JSON.stringify(readLink(dom))).not.toContain('_ts_ret_4');
  });

  it('gives no HLSL for a refused link, and nothing for a page that did not run', () => {
    expect(readLink(runPage(linkPage(VERTEX, FRAGMENT), false).dom)!.hlsl).toBeNull();
    expect(readLink(linkPage(VERTEX, FRAGMENT))).toBeUndefined();
  });
});
