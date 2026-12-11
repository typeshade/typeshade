export const GL_QUERY = /[?&]typeshade-gl(?:&|$)/;

const normalized = (path: string): string => path.replace(/\\/g, '/');

export function resolveGlModule(source: string, importer: string | undefined): string | undefined {
  if (importer === undefined || !source.startsWith('.') || !GL_QUERY.test(source)) return undefined;
  const from = normalized(importer.split('?')[0]!);
  const url = new URL(source.split('?')[0]!, `file://${from.startsWith('/') ? '' : '/'}${from}`);
  const path = decodeURIComponent(url.pathname);
  return `${/^\/[A-Za-z]:/.test(path) ? path.slice(1) : path}?typeshade-gl`;
}
