export function suggestedFile(specifier: string): string {
  const last = specifier.split('/').filter(Boolean).pop() ?? specifier;
  const stem = last
    .replace(/^[@#]/, '')
    .replace(/\.[mc]?[jt]sx?$/, '')
    .replace(/\.shade$/, '');
  return `./${stem}.shade.ts`;
}
