export const GL_QUERY = /[?&]typeshade-gl(?:&|$)/;

const normalized = (path: string): string => path.replace(/\\/g, '/');

export function resolveQueryModule(
  source: string,
  importer: string | undefined,
  query: RegExp,
  suffix: string,
): string | undefined {
  if (importer === undefined || !source.startsWith('.') || !query.test(source)) return undefined;
  const from = normalized(importer.split('?')[0] ?? importer);
  const parts = from.split('/').slice(0, -1);
  for (const part of (source.split('?')[0] ?? source).split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return `${parts.join('/')}?${suffix}`;
}

export function resolveGlModule(source: string, importer: string | undefined): string | undefined {
  return resolveQueryModule(source, importer, GL_QUERY, 'typeshade-gl');
}
