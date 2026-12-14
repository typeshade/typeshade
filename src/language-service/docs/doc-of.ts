export function docOf(docs: Readonly<Record<string, string>>, name: string): string {
  const text = docs[name];
  if (text === undefined) throw new Error(`no documentation entry for '${name}'`);
  return text;
}
