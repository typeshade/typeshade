// The two functions of the test shader gate that run INSIDE the browser: plain DOM, WebGPU and
// WebGL2, nothing from this package, and no closure over this module (Playwright serializes them).

export interface PageShader {
  readonly code?: string;
  readonly vertex?: string;
  readonly fragment?: string;
}

export interface PageVerdict {
  readonly errors: string[];
  readonly unsupported?: string;
}

interface Judge {
  wgsl(code: string): Promise<PageVerdict>;
  glsl(vertex: string | undefined, fragment: string | undefined): PageVerdict;
}

type Page = typeof globalThis & { __judge?: Judge };

/** Open the device, with every feature the adapter has, and the WebGL2 context. */
export async function openJudgeInPage(): Promise<string> {
  if (!('gpu' in navigator) || navigator.gpu === undefined)
    throw new Error('navigator.gpu is absent: WebGPU is not reachable in this browser');
  const adapter = await navigator.gpu.requestAdapter();
  if (adapter === null) throw new Error('requestAdapter() returned null: no WebGPU adapter');
  const features = [...adapter.features] as GPUFeatureName[];
  const device = await adapter.requestDevice({ requiredFeatures: features });
  let lost = '';
  void device.lost.then((info) => (lost = `the WebGPU device was lost: ${info.message}`));
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) throw new Error('getContext("webgl2") returned null');
  const extensions = new Set(gl.getSupportedExtensions() ?? []);
  for (const name of extensions) gl.getExtension(name);
  const enables: Record<string, string> = {
    f16: 'shader-f16',
    subgroups: 'subgroups',
    clip_distances: 'clip-distances',
    dual_source_blending: 'dual-source-blending',
    primitive_index: 'primitive-index',
  };
  const absent = (code: string): string | undefined => {
    for (const m of code.matchAll(/^\s*(enable|requires)\s+([^;]+);/gm))
      for (const name of m[2]!.split(',').map((n) => n.trim())) {
        const has =
          m[1] === 'enable'
            ? name in enables && adapter.features.has(enables[name] as GPUFeatureName)
            : navigator.gpu.wgslLanguageFeatures.has(name);
        if (!has) return `${m[1]!} ${name}`;
      }
    return undefined;
  };
  const compile = (type: number, label: string, source: string, errors: string[]): WebGLShader => {
    const shader = gl.createShader(type);
    if (shader === null) throw new Error('createShader() returned null');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true)
      errors.push(`${label}: ${(gl.getShaderInfoLog(shader) ?? 'no log').replace(/\0/g, '')}`);
    return shader;
  };
  (globalThis as Page).__judge = {
    async wgsl(code) {
      const unsupported = absent(code);
      if (unsupported !== undefined) return { errors: [], unsupported };
      device.pushErrorScope('validation');
      const info = await device.createShaderModule({ code }).getCompilationInfo();
      const scope = await device.popErrorScope();
      if (lost !== '') throw new Error(lost);
      const errors = info.messages
        .filter((m) => m.type === 'error')
        .map((m) => `${m.lineNum}:${m.linePos} ${m.message}`);
      if (errors.length === 0 && scope !== null) errors.push(scope.message);
      return { errors };
    },
    glsl(vertex, fragment) {
      const errors: string[] = [];
      const vs = vertex && compile(gl.VERTEX_SHADER, 'vertex', vertex, errors);
      const fs = fragment && compile(gl.FRAGMENT_SHADER, 'fragment', fragment, errors);
      if (vs && fs && errors.length === 0) {
        const program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true)
          errors.push(`link: ${(gl.getProgramInfoLog(program) ?? 'no log').replace(/\0/g, '')}`);
        gl.deleteProgram(program);
      }
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (gl.isContextLost()) throw new Error('the WebGL2 context was lost');
      return { errors };
    },
  };
  return `${adapter.info.vendor} / ${adapter.info.architecture} · features: ${features.join(', ')}`;
}

export async function judgeInPage(shaders: readonly PageShader[]): Promise<PageVerdict[]> {
  const judge = (globalThis as Page).__judge;
  if (judge === undefined) throw new Error('openJudgeInPage() did not run');
  const verdicts: PageVerdict[] = [];
  for (const s of shaders)
    verdicts.push(
      s.code === undefined ? judge.glsl(s.vertex, s.fragment) : await judge.wgsl(s.code),
    );
  return verdicts;
}
