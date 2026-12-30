export function fromHome(home: string, { file }: { readonly file: string }): string {
  const [from, to] = [home.split('/').slice(0, -1), file.split('/')];
  let same = 0;
  while (same < from.length && same < to.length - 1 && from[same] === to[same]) same++;
  return file === home ? '' : [...from.slice(same).map(() => '..'), ...to.slice(same)].join('/');
}

export const nameWithoutLine = (name: string): string =>
  name.replace(/\((arrow function|function|class), line \d+\)/g, '($1)');

export function earlierRecord<T extends { readonly file: string }>(
  earlier: readonly T[],
  file: string,
  oneFileOnEachSide: boolean,
): T | undefined {
  const alone = oneFileOnEachSide ? earlier[0] : undefined;
  return earlier.find((f) => f.file === file) ?? alone;
}
