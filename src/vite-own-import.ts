const normalized = (path: string): string => path.replace(/\\/g, '/');

export function ownImport(
  directory: string,
  source: string,
  importer: string | undefined,
): string | undefined {
  if (importer === undefined || !source.startsWith('.')) return undefined;
  const from = normalized(importer.split('?')[0] ?? importer);
  if (!from.startsWith(directory)) return undefined;
  const parts = from.split('/').slice(0, -1);
  for (const part of source.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  const target = parts.join('/').replace(/\.[cm]?[jt]s$/, '');
  return target.startsWith(directory) ? target.slice(directory.length) : undefined;
}
