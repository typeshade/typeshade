type GLenum = number;
type GLint = number;
type GLuint = number;
type GLsizei = number;
type GLintptr = number;
type GLsizeiptr = number;
type GLbitfield = number;
type GLuint64 = number;
type GLboolean = boolean;
type GlImageSource = object;

type HostGlobal<Name extends string, Otherwise> = typeof globalThis extends {
  readonly [K in Name]: { readonly prototype: infer Instance };
}
  ? Instance
  : Otherwise;

export type WebGLTexture = HostGlobal<'WebGLTexture', object>;
export type WebGLProgram = HostGlobal<'WebGLProgram', object>;
export type WebGLShader = HostGlobal<'WebGLShader', object>;
export type WebGLBuffer = HostGlobal<'WebGLBuffer', object>;
export type WebGLFramebuffer = HostGlobal<'WebGLFramebuffer', object>;
export type WebGLSampler = HostGlobal<'WebGLSampler', object>;
export type WebGLTransformFeedback = HostGlobal<'WebGLTransformFeedback', object>;
export type WebGLVertexArrayObject = HostGlobal<'WebGLVertexArrayObject', object>;
export type WebGLSync = HostGlobal<'WebGLSync', object>;
export type WebGLUniformLocation = HostGlobal<'WebGLUniformLocation', object>;
export type WebGL2RenderingContext = HostGlobal<'WebGL2RenderingContext', GlContext>;

interface GlContext {
  readonly ACTIVE_TEXTURE: number;
  readonly ALREADY_SIGNALED: number;
  readonly BLEND: number;
  readonly BROWSER_DEFAULT_WEBGL: number;
  readonly CLAMP_TO_EDGE: number;
  readonly COLOR: number;
  readonly COLOR_ATTACHMENT0: number;
  readonly COMPILE_STATUS: number;
  readonly CONDITION_SATISFIED: number;
  readonly CONTEXT_LOST_WEBGL: number;
  readonly CULL_FACE: number;
  readonly CURRENT_PROGRAM: number;
  readonly DEPTH_TEST: number;
  readonly DITHER: number;
  readonly DYNAMIC_COPY: number;
  readonly DYNAMIC_DRAW: number;
  readonly FLOAT: number;
  readonly FRAGMENT_SHADER: number;
  readonly FRAMEBUFFER: number;
  readonly FRAMEBUFFER_COMPLETE: number;
  readonly INT: number;
  readonly INTERLEAVED_ATTRIBS: number;
  readonly INVALID_ENUM: number;
  readonly INVALID_FRAMEBUFFER_OPERATION: number;
  readonly INVALID_OPERATION: number;
  readonly INVALID_VALUE: number;
  readonly LINK_STATUS: number;
  readonly MAX_3D_TEXTURE_SIZE: number;
  readonly MAX_ARRAY_TEXTURE_LAYERS: number;
  readonly MAX_TEXTURE_SIZE: number;
  readonly MAX_VERTEX_TEXTURE_IMAGE_UNITS: number;
  readonly NEAREST: number;
  readonly NO_ERROR: number;
  readonly OUT_OF_MEMORY: number;
  readonly PACK_ALIGNMENT: number;
  readonly PACK_ROW_LENGTH: number;
  readonly PACK_SKIP_PIXELS: number;
  readonly PACK_SKIP_ROWS: number;
  readonly PIXEL_PACK_BUFFER: number;
  readonly PIXEL_UNPACK_BUFFER: number;
  readonly POINTS: number;
  readonly POLYGON_OFFSET_FILL: number;
  readonly R32F: number;
  readonly R32I: number;
  readonly R32UI: number;
  readonly RASTERIZER_DISCARD: number;
  readonly READ_FRAMEBUFFER: number;
  readonly RED: number;
  readonly RED_INTEGER: number;
  readonly RGBA: number;
  readonly RGBA32UI: number;
  readonly RGBA8: number;
  readonly RGBA_INTEGER: number;
  readonly SAMPLE_ALPHA_TO_COVERAGE: number;
  readonly SAMPLE_COVERAGE: number;
  readonly SCISSOR_TEST: number;
  readonly STATIC_DRAW: number;
  readonly STENCIL_TEST: number;
  readonly STREAM_READ: number;
  readonly SYNC_GPU_COMMANDS_COMPLETE: number;
  readonly TEXTURE0: number;
  readonly TEXTURE_2D: number;
  readonly TEXTURE_2D_ARRAY: number;
  readonly TEXTURE_3D: number;
  readonly TEXTURE_BASE_LEVEL: number;
  readonly TEXTURE_BINDING_2D: number;
  readonly TEXTURE_CUBE_MAP: number;
  readonly TEXTURE_MAG_FILTER: number;
  readonly TEXTURE_MAX_LEVEL: number;
  readonly TEXTURE_MIN_FILTER: number;
  readonly TEXTURE_WRAP_S: number;
  readonly TEXTURE_WRAP_T: number;
  readonly TRANSFORM_FEEDBACK: number;
  readonly TRANSFORM_FEEDBACK_BUFFER: number;
  readonly TRIANGLES: number;
  readonly UNIFORM_BUFFER: number;
  readonly UNPACK_ALIGNMENT: number;
  readonly UNPACK_COLORSPACE_CONVERSION_WEBGL: number;
  readonly UNPACK_FLIP_Y_WEBGL: number;
  readonly UNPACK_IMAGE_HEIGHT: number;
  readonly UNPACK_PREMULTIPLY_ALPHA_WEBGL: number;
  readonly UNPACK_ROW_LENGTH: number;
  readonly UNPACK_SKIP_IMAGES: number;
  readonly UNPACK_SKIP_PIXELS: number;
  readonly UNPACK_SKIP_ROWS: number;
  readonly UNSIGNED_BYTE: number;
  readonly UNSIGNED_INT: number;
  readonly VERTEX_SHADER: number;
  readonly VIEWPORT: number;
  readonly WAIT_FAILED: number;
  activeTexture(texture: GLenum): void;
  attachShader(program: WebGLProgram, shader: WebGLShader): void;
  beginTransformFeedback(primitiveMode: GLenum): void;
  bindBuffer(target: GLenum, buffer: WebGLBuffer | null): void;
  bindBufferBase(target: GLenum, index: GLuint, buffer: WebGLBuffer | null): void;
  bindFramebuffer(target: GLenum, framebuffer: WebGLFramebuffer | null): void;
  bindSampler(unit: GLuint, sampler: WebGLSampler | null): void;
  bindTexture(target: GLenum, texture: WebGLTexture | null): void;
  bindTransformFeedback(target: GLenum, tf: WebGLTransformFeedback | null): void;
  bindVertexArray(array: WebGLVertexArrayObject | null): void;
  bufferData(target: GLenum, size: GLsizeiptr, usage: GLenum): void;
  bufferData(target: GLenum, data: ArrayBufferView | ArrayBuffer | null, usage: GLenum): void;
  bufferData(
    target: GLenum,
    data: ArrayBufferView,
    usage: GLenum,
    srcOffset: number,
    length?: GLuint,
  ): void;
  checkFramebufferStatus(target: GLenum): GLenum;
  clearBufferuiv(
    buffer: GLenum,
    drawbuffer: GLint,
    values: Uint32Array | number[],
    srcOffset?: number,
  ): void;
  clientWaitSync(sync: WebGLSync, flags: GLbitfield, timeout: GLuint64): GLenum;
  colorMask(red: GLboolean, green: GLboolean, blue: GLboolean, alpha: GLboolean): void;
  compileShader(shader: WebGLShader): void;
  createBuffer(): WebGLBuffer | null;
  createFramebuffer(): WebGLFramebuffer | null;
  createProgram(): WebGLProgram | null;
  createSampler(): WebGLSampler | null;
  createShader(type: GLenum): WebGLShader | null;
  createTexture(): WebGLTexture | null;
  createTransformFeedback(): WebGLTransformFeedback | null;
  createVertexArray(): WebGLVertexArrayObject | null;
  deleteBuffer(buffer: WebGLBuffer | null): void;
  deleteFramebuffer(framebuffer: WebGLFramebuffer | null): void;
  deleteProgram(program: WebGLProgram | null): void;
  deleteSampler(sampler: WebGLSampler | null): void;
  deleteShader(shader: WebGLShader | null): void;
  deleteSync(sync: WebGLSync | null): void;
  deleteTexture(texture: WebGLTexture | null): void;
  deleteTransformFeedback(tf: WebGLTransformFeedback | null): void;
  deleteVertexArray(vertexArray: WebGLVertexArrayObject | null): void;
  detachShader(program: WebGLProgram, shader: WebGLShader): void;
  disable(cap: GLenum): void;
  drawArrays(mode: GLenum, first: GLint, count: GLsizei): void;
  drawBuffers(buffers: GLenum[]): void;
  enable(cap: GLenum): void;
  endTransformFeedback(): void;
  fenceSync(condition: GLenum, flags: GLbitfield): WebGLSync | null;
  finish(): void;
  flush(): void;
  framebufferTexture2D(
    target: GLenum,
    attachment: GLenum,
    textarget: GLenum,
    texture: WebGLTexture | null,
    level: GLint,
  ): void;
  framebufferTextureLayer(
    target: GLenum,
    attachment: GLenum,
    texture: WebGLTexture | null,
    level: GLint,
    layer: GLint,
  ): void;
  getBufferSubData(
    target: GLenum,
    srcByteOffset: GLintptr,
    dstBuffer: ArrayBufferView,
    dstOffset?: number,
    length?: GLuint,
  ): void;
  getError(): GLenum;
  getExtension(name: string): unknown;
  getParameter(pname: GLenum): unknown;
  getProgramInfoLog(program: WebGLProgram): string | null;
  getProgramParameter(program: WebGLProgram, pname: GLenum): unknown;
  getShaderInfoLog(shader: WebGLShader): string | null;
  getShaderParameter(shader: WebGLShader, pname: GLenum): unknown;
  getUniformBlockIndex(program: WebGLProgram, uniformBlockName: string): GLuint;
  getUniformLocation(program: WebGLProgram, name: string): WebGLUniformLocation | null;
  isContextLost(): boolean;
  isEnabled(cap: GLenum): GLboolean;
  isProgram(program: WebGLProgram | null): GLboolean;
  isSync(sync: WebGLSync | null): GLboolean;
  linkProgram(program: WebGLProgram): void;
  pixelStorei(pname: GLenum, param: GLint | GLboolean): void;
  readBuffer(src: GLenum): void;
  readPixels(
    x: GLint,
    y: GLint,
    width: GLsizei,
    height: GLsizei,
    format: GLenum,
    type: GLenum,
    dstData: ArrayBufferView | null,
  ): void;
  readPixels(
    x: GLint,
    y: GLint,
    width: GLsizei,
    height: GLsizei,
    format: GLenum,
    type: GLenum,
    offset: GLintptr,
  ): void;
  samplerParameteri(sampler: WebGLSampler, pname: GLenum, param: GLint): void;
  shaderSource(shader: WebGLShader, source: string): void;
  texImage2D(
    target: GLenum,
    level: GLint,
    internalformat: GLint,
    width: GLsizei,
    height: GLsizei,
    border: GLint,
    format: GLenum,
    type: GLenum,
    pixels: ArrayBufferView | null,
  ): void;
  texImage2D(
    target: GLenum,
    level: GLint,
    internalformat: GLint,
    format: GLenum,
    type: GLenum,
    source: GlImageSource,
  ): void;
  texImage3D(
    target: GLenum,
    level: GLint,
    internalformat: GLint,
    width: GLsizei,
    height: GLsizei,
    depth: GLsizei,
    border: GLint,
    format: GLenum,
    type: GLenum,
    pixels: ArrayBufferView | null,
  ): void;
  texParameteri(target: GLenum, pname: GLenum, param: GLint): void;
  texStorage2D(
    target: GLenum,
    levels: GLsizei,
    internalformat: GLenum,
    width: GLsizei,
    height: GLsizei,
  ): void;
  texStorage3D(
    target: GLenum,
    levels: GLsizei,
    internalformat: GLenum,
    width: GLsizei,
    height: GLsizei,
    depth: GLsizei,
  ): void;
  texSubImage2D(
    target: GLenum,
    level: GLint,
    xoffset: GLint,
    yoffset: GLint,
    width: GLsizei,
    height: GLsizei,
    format: GLenum,
    type: GLenum,
    pixels: ArrayBufferView | null,
  ): void;
  texSubImage3D(
    target: GLenum,
    level: GLint,
    xoffset: GLint,
    yoffset: GLint,
    zoffset: GLint,
    width: GLsizei,
    height: GLsizei,
    depth: GLsizei,
    format: GLenum,
    type: GLenum,
    pixels: ArrayBufferView | null,
  ): void;
  texSubImage3D(
    target: GLenum,
    level: GLint,
    xoffset: GLint,
    yoffset: GLint,
    zoffset: GLint,
    width: GLsizei,
    height: GLsizei,
    depth: GLsizei,
    format: GLenum,
    type: GLenum,
    pboOffset: GLintptr,
  ): void;
  transformFeedbackVaryings(program: WebGLProgram, varyings: string[], bufferMode: GLenum): void;
  uniform1fv(
    location: WebGLUniformLocation | null,
    data: Float32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform1i(location: WebGLUniformLocation | null, x: GLint): void;
  uniform1iv(
    location: WebGLUniformLocation | null,
    data: Int32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform1ui(location: WebGLUniformLocation | null, v0: GLuint): void;
  uniform1uiv(
    location: WebGLUniformLocation | null,
    data: Uint32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform2fv(
    location: WebGLUniformLocation | null,
    data: Float32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform2iv(
    location: WebGLUniformLocation | null,
    data: Int32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform2uiv(
    location: WebGLUniformLocation | null,
    data: Uint32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform3fv(
    location: WebGLUniformLocation | null,
    data: Float32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform3iv(
    location: WebGLUniformLocation | null,
    data: Int32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform3uiv(
    location: WebGLUniformLocation | null,
    data: Uint32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform4fv(
    location: WebGLUniformLocation | null,
    data: Float32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform4iv(
    location: WebGLUniformLocation | null,
    data: Int32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniform4uiv(
    location: WebGLUniformLocation | null,
    data: Uint32Array | number[],
    srcOffset?: number,
    srcLength?: GLuint,
  ): void;
  uniformBlockBinding(
    program: WebGLProgram,
    uniformBlockIndex: GLuint,
    uniformBlockBinding: GLuint,
  ): void;
  useProgram(program: WebGLProgram | null): void;
  viewport(x: GLint, y: GLint, width: GLsizei, height: GLsizei): void;
}
