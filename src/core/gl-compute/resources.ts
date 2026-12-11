import type {
  WebGL2RenderingContext,
  WebGLBuffer,
  WebGLFramebuffer,
  WebGLTexture,
  WebGLTransformFeedback,
  WebGLVertexArrayObject,
} from '../gl-types.js';

export class GlResources {
  private readonly releases: (() => void)[] = [];

  constructor(private readonly gl: WebGL2RenderingContext) {}

  readonly own = <T>(value: T, release: (value: T) => void): T => {
    this.releases.push(() => release(value));
    return value;
  };

  readonly texture = (): WebGLTexture =>
    this.own(this.gl.createTexture()!, (t) => this.gl.deleteTexture(t));

  readonly buffer = (): WebGLBuffer =>
    this.own(this.gl.createBuffer()!, (b) => this.gl.deleteBuffer(b));

  readonly framebuffer = (): WebGLFramebuffer =>
    this.own(this.gl.createFramebuffer()!, (f) => this.gl.deleteFramebuffer(f));

  readonly transformFeedback = (): WebGLTransformFeedback =>
    this.own(this.gl.createTransformFeedback()!, (t) => this.gl.deleteTransformFeedback(t));

  readonly vertexArray = (): WebGLVertexArrayObject | null =>
    this.own(this.gl.createVertexArray(), (v) => this.gl.deleteVertexArray(v));

  readonly release = (): void => {
    for (let i = this.releases.length - 1; i >= 0; i--) this.releases[i]!();
  };
}
