/** Whether `d` is a WebGL2 context: a `GPUDevice` has neither method. */
export function isWebGl2(d: object): d is WebGL2RenderingContext {
  const c = d as { getParameter?: unknown; createTransformFeedback?: unknown };
  return typeof c.getParameter === 'function' && typeof c.createTransformFeedback === 'function';
}
