export interface LinkResult {
  readonly renderer: string;
  readonly linked: boolean;
  readonly emptyLog: boolean;
  readonly milliseconds: number;
  readonly hlsl: string | null;
}

const MARK = 'TYPESHADE-RESULT:';

const base64Of = (text: string): string => {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const textOf = (base64: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));

const SCRIPT = `
const decode = (text) => new TextDecoder().decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
const encode = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768)
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
};
const link = () => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null)
    return { renderer: '', linked: false, emptyLog: true, milliseconds: 0, translated: '' };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const debug = gl.getExtension('WEBGL_debug_shaders');
  const program = gl.createProgram();
  const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, decode(SOURCES[i]));
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  const start = performance.now();
  gl.linkProgram(program);
  const linked = Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
  const milliseconds = performance.now() - start;
  const emptyLog = !gl.getProgramInfoLog(program);
  const translated = linked && debug ? debug.getTranslatedShaderSource(shaders[1]) : '';
  return { renderer, linked, emptyLog, milliseconds, translated };
};
document.body.textContent = 'TYPESHADE' + '-RESULT:' + encode(JSON.stringify(link())) + ':END';
`;

export function linkPage(vertex: string, fragment: string): string {
  const sources = JSON.stringify([base64Of(vertex), base64Of(fragment)]);
  return `<!doctype html><meta charset="utf-8"><title>typeshade</title><body><script>
const SOURCES = ${sources};
${SCRIPT}</script></body>
`;
}

const HLSL = /\/\/ COMPILER INPUT HLSL BEGIN\r?\n([\s\S]*?)\/\/ COMPILER INPUT HLSL END/;

export function readLink(dom: string): LinkResult | undefined {
  const found = new RegExp(`${MARK}([A-Za-z0-9+/=]+):END`).exec(dom);
  if (found === null) return undefined;
  const { renderer, linked, emptyLog, milliseconds, translated } = JSON.parse(
    textOf(found[1]!),
  ) as {
    readonly renderer: string;
    readonly linked: boolean;
    readonly emptyLog: boolean;
    readonly milliseconds: number;
    readonly translated: string;
  };
  return { renderer, linked, emptyLog, milliseconds, hlsl: HLSL.exec(translated)?.[1] ?? null };
}
