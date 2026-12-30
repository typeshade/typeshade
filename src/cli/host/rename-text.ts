const TYPE = String.raw`[A-Za-z_]\w*(?:\[\d*\])?`;

const DECLARED = [
  new RegExp(String.raw`^${TYPE} (\w+)\(`, 'gm'),
  new RegExp(String.raw`^const ${TYPE} (\w+)`, 'gm'),
  new RegExp(String.raw`^${TYPE} (\w+)(?: =|;)`, 'gm'),
  /^struct (\w+)/gm,
];

export const declaredNames = (glsl: string): ReadonlySet<string> =>
  new Set(DECLARED.flatMap((pattern) => [...glsl.matchAll(pattern)].map((m) => m[1]!)));

const word = (names: Iterable<string>): RegExp =>
  new RegExp(String.raw`(?<![.\w])(?:${[...names].join('|')})\b`, 'g');

export function renameIn(glsl: string, renamed: ReadonlyMap<string, string>): string {
  if (renamed.size === 0) return glsl;
  const pattern = word(renamed.keys());
  const rename = (text: string): string => text.replace(pattern, (name) => renamed.get(name)!);
  let inStruct = false;
  return glsl
    .split('\n')
    .map((line) => {
      if (/^struct /.test(line)) inStruct = true;
      else if (line.startsWith('};')) inStruct = false;
      else if (inStruct) {
        const [, indent, type, rest] = /^(\s*)(\S+)(.*)$/.exec(line)!;
        return `${indent!}${rename(type!)}${rest!}`;
      }
      return rename(line);
    })
    .join('\n');
}

export function apartNames(taken: string, names: Iterable<string>): ReadonlyMap<string, string> {
  let stem = 'host';
  while (new RegExp(String.raw`\b${stem}[_0]`).test(taken)) stem = `${stem}x`;
  return new Map(
    [...names].map((name) => [name, `${stem}${name.startsWith('_') ? '0' : '_'}${name}`]),
  );
}
