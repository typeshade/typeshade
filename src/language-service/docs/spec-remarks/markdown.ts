const CODE_REGION = /```[\s\S]*?```|`[^`\n]+`/g;
const GENERIC = /\b[A-Za-z_]\w*<(?:[^<>\n]|<[^<>\n]*>)*>/g;
const BARE_METAVARIABLE = /^((?:access mode )?)([A-Z]\w*)(?= is )/;

function mapOutsideCode(text: string, change: (prose: string) => string): string {
  let out = '';
  let last = 0;
  for (const region of text.matchAll(CODE_REGION)) {
    out += change(text.slice(last, region.index)) + region[0];
    last = region.index + region[0].length;
  }
  return out + change(text.slice(last));
}

export const wrapGenerics = (text: string): string =>
  mapOutsideCode(text, (prose) => prose.replace(GENERIC, (generic) => `\`${generic}\``));

const parameterizationLine = (line: string): string =>
  wrapGenerics(
    line.replace(BARE_METAVARIABLE, (_, prefix: string, name: string) => `${prefix}\`${name}\``),
  );

export const parameterizationParagraphs = (parameterization: string): string =>
  parameterization
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map(parameterizationLine)
    .join('\n\n');
