export interface Link {
  readonly renderer: string;
  readonly ms: number;
  readonly error?: string;
}

export function linkInPage({ vertex, fragment }: { vertex: string; fragment: string }): Link {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) return { renderer: '', ms: 0, error: 'no WebGL2 context' };
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  const start = performance.now();
  gl.linkProgram(program);
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS) as boolean;
  const ms = performance.now() - start;
  const error = linked ? undefined : (gl.getProgramInfoLog(program) ?? 'link failed').slice(0, 300);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { renderer, ms, ...(error === undefined ? {} : { error }) };
}
