// Implements: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { ownImport } from './vite-own-import.js';

const NO_PARTS = '\0typeshade-no-parts';
const SPECIFIER = 'typeshade-part:';

const TRIGGERS: readonly (readonly [string, RegExp])[] = [
  ['arrays', /\b(?:array|arrayAs)\b/],
  ['fuse', /\bfuse\b/],
  ['indirect', /\bindirect\b/],
  ['mipmaps', /\bgenerateMipmaps\b/],
  ['texture-write', /\bwrite\b/],
];

const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;
const MARKUP_FILE = /\.(?:vue|svelte|astro)$/;
const OTHER_COPY = /\/node_modules\/typeshade\/(?:src|dist)\//;

const ATTRIBUTES = `(?:\\s+[^\\s=>/]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+))?)*\\s*`;
const SCRIPT_TAG = new RegExp(`<script${ATTRIBUTES}>`, 'i');
const SCRIPT_SRC = /<script\b[^>]*\ssrc\s*=/i;

const ESM =
  /(?:^|[;}\n])[ \t]*(?:import\s*(?:["'{*]|[\w$]+[\s,])|export\s*(?:[{*]|(?:default|const|let|var|function|class|async)\b))/;
const COMMONJS =
  /\bmodule\s*\.\s*exports\b|\bexports\s*[.[]|\brequire\s*\(|\bdefineProperty\(\s*exports\b/;

export function resolvePart(directory: string, url: string, source: string): string | undefined {
  if (!source.startsWith(SPECIFIER)) return undefined;
  const extension = /\.[cm]?[jt]s$/.exec(url)?.[0] ?? '.js';
  return `${directory}runtime/parts/${source.slice(SPECIFIER.length)}${extension}`;
}

export function resolveNoParts(
  directory: string,
  source: string,
  importer: string | undefined,
): string | undefined {
  return ownImport(directory, source, importer) === 'runtime/parts/all' ? NO_PARTS : undefined;
}

export const noPartsText = (id: string): string | undefined =>
  id === NO_PARTS ? 'export {};\n' : undefined;

export type Parse = (code: string) => { readonly body: readonly { readonly type: string }[] };

function moduleKind(path: string, code: string, parse: Parse | undefined): 'esm' | 'cjs' | 'plain' {
  if (/\.(?:mjs|mts|ts|tsx)$/.test(path)) return 'esm';
  if (/\.(?:cjs|cts)$/.test(path)) return 'cjs';
  let esm: boolean;
  try {
    if (parse === undefined) throw new Error();
    esm = parse(code).body.some((n) => /^(?:Import|Export)/.test(n.type));
  } catch {
    esm = ESM.test(code);
  }
  if (esm) return 'esm';
  return COMMONJS.test(code) ? 'cjs' : 'plain';
}

function inMarkup(path: string, code: string, imports: string): string | undefined {
  if (path.endsWith('.astro')) return undefined;
  const tag = SCRIPT_TAG.exec(code);
  if (SCRIPT_SRC.test(code)) return undefined;
  if (tag === null) return `${code}\n<script>${imports}</script>\n`;
  const at = tag.index + tag[0].length;
  return `${code.slice(0, at)}${imports}${code.slice(at)}`;
}

export function withParts(id: string, code: string, parse?: Parse): string | undefined {
  if (id.startsWith('\0')) return undefined;
  const [file, query = ''] = id.split('?') as [string, string?];
  const path = file.replace(/\\/g, '/');
  if (OTHER_COPY.test(path)) return undefined;
  const markup = MARKUP_FILE.test(path);
  const type = /(?:^|&)type=([a-z]+)/.exec(query)?.[1];
  if (markup ? type !== undefined && type !== 'script' : !SCRIPT_FILE.test(path)) return undefined;
  const parts = TRIGGERS.filter(([, trigger]) => trigger.test(code)).map(([part]) => part);
  if (parts.length === 0) return undefined;
  const imports = parts.map((part) => `import "${SPECIFIER}${part}";`).join('');
  if (markup && /^\s*</.test(code)) return inMarkup(path, code, imports);
  const kind = markup ? 'esm' : moduleKind(path, code, parse);
  if (kind !== 'cjs') return `${code}\n${imports}\n`;
  if (!path.includes('/node_modules/')) return undefined;
  return `${code}\n;${parts.map((part) => `require("${SPECIFIER}${part}");`).join('')}\n`;
}
