export interface Shaders {
  readonly vertex: string;
  readonly fragment: string;
}

export interface LinkResult {
  readonly renderer: string;
  readonly compiled: Readonly<Record<keyof Shaders, boolean>>;
  readonly linked: boolean;
  readonly lost: boolean;
  readonly milliseconds: number;
  readonly logs: Readonly<Record<keyof Shaders | 'program', string>>;
  readonly hlsl: Readonly<Record<keyof Shaders, string | null>>;
}

const MARK = 'TYPESHADE-RESULT:';

export const LAST_START_MS = 60_000;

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
const link = (sources) => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null)
    return { renderer: '', compiled: [false, false], linked: false, lost: true, milliseconds: 0, logs: ['', '', ''], translated: ['', ''] };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const debug = gl.getExtension('WEBGL_debug_shaders');
  const program = gl.createProgram();
  const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, decode(sources[i]));
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  const start = performance.now();
  gl.linkProgram(program);
  const linked = Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
  const milliseconds = performance.now() - start;
  const compiled = shaders.map((shader) => Boolean(gl.getShaderParameter(shader, gl.COMPILE_STATUS)));
  const logs = [...shaders.map((shader) => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(program)].map((log) => log ?? '');
  const translated = shaders.map((shader) => (linked && debug ? debug.getTranslatedShaderSource(shader) ?? '' : ''));
  const lost = gl.isContextLost() || (!linked && logs.every((log) => log === ''));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { renderer, compiled, linked, lost, milliseconds, logs, translated };
};
const results = [];
const opened = performance.now();
for (const sources of PROGRAMS) {
  if (results.length > 0 && performance.now() - opened > ${String(LAST_START_MS)}) break;
  results.push(link(sources));
  if (results.at(-1).lost) break;
}
document.body.textContent = 'TYPESHADE' + '-RESULT:' + encode(JSON.stringify(results)) + ':END';
`;

export function linkPage(programs: readonly Shaders[]): string {
  const sources = JSON.stringify(programs.map((p) => [base64Of(p.vertex), base64Of(p.fragment)]));
  return `<!doctype html><meta charset="utf-8"><title>typeshade</title><body><script>
const PROGRAMS = ${sources};
${SCRIPT}</script></body>
`;
}

interface PageResult extends Pick<LinkResult, 'renderer' | 'linked' | 'lost' | 'milliseconds'> {
  readonly compiled: readonly [boolean, boolean];
  readonly logs: readonly [string, string, string];
  readonly translated: readonly [string, string];
}

const HLSL = /\/\/ COMPILER INPUT HLSL BEGIN\r?\n([\s\S]*?)\/\/ COMPILER INPUT HLSL END/;

const hlslIn = (translated: string): string | null => HLSL.exec(translated)?.[1] ?? null;

export function readLinks(dom: string): readonly LinkResult[] | undefined {
  const found = new RegExp(`${MARK}([A-Za-z0-9+/=]+):END`).exec(dom);
  if (found === null) return undefined;
  const results = JSON.parse(textOf(found[1]!)) as readonly PageResult[];
  return results.map(({ compiled, logs, translated, ...rest }) => ({
    ...rest,
    compiled: { vertex: compiled[0], fragment: compiled[1] },
    logs: { vertex: logs[0], fragment: logs[1], program: logs[2] },
    hlsl: { vertex: hlslIn(translated[0]), fragment: hlslIn(translated[1]) },
  }));
}
