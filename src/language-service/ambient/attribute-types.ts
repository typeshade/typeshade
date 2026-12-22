import { ATTRIBUTE_TYPE_DOCS } from '../docs.js';
import { docOf } from '../docs/doc-of.js';
import { WGSL_BUILTIN_TYPES } from '../../core/sot.js';
import { authorTypeText } from '../../compiler/ts/context.js';
import { attributeSee, referenceUrl, wgslBuiltinValueAnchor, wgslUrl } from './reference-links.js';
import { renderTsDoc } from './tsdoc.js';

const pad = (width: number): string => ' '.repeat(width);

type Entry = readonly [id: string, type: string];

function chain(indent: number, entries: readonly Entry[]): string {
  const lines = [`N extends '${entries[0]![0]}'`];
  entries.forEach(([, type], i) => {
    lines.push(`${pad(indent + 2 + 2 * i)}? ${type}`);
    const next = entries[i + 1];
    if (next !== undefined) lines.push(`${pad(indent + 2 + 2 * i)}: N extends '${next[0]}'`);
  });
  lines.push(`${pad(indent + 2 * entries.length)}: never`);
  return lines.join('\n');
}

const OPTIONS = [
  'readonly invariant?: boolean',
  'readonly interpolate?: unknown',
  'readonly blend_src?: unknown',
];

const valueNames = (names: readonly string[]): string =>
  `${names.map((n) => `${pad(4)}| '${n}'`).join('\n')},`;

function builtinValueLine(id: string): string {
  const anchor = wgslBuiltinValueAnchor(id);
  const wgsl = anchor === undefined ? '' : `{@link ${wgslUrl(anchor)} | WGSL specification}, `;
  const reference = `{@link ${referenceUrl('builtin-values', id)} | TypeShade reference}`;
  return `- \`"${id}"\`: ${wgsl}${reference}`;
}

export function builtinTypeDts(ids: readonly string[]): string {
  const typed: readonly Entry[] = Object.entries(WGSL_BUILTIN_TYPES).map(([id, type]) => [
    id,
    authorTypeText(type),
  ]);
  const doc = renderTsDoc({
    summary: `${docOf(ATTRIBUTE_TYPE_DOCS, 'builtin')}\n\nThe built-in values:\n${ids.map(builtinValueLine).join('\n')}`,
    typeParams: [
      { name: 'N', text: 'The id of the built-in value, a string literal.' },
      { name: 'T', text: 'The type of the value. WGSL fixes it for each id, so write none.' },
      { name: 'O', text: 'The options, each optional: `invariant`, `interpolate`, `blend_src`.' },
    ],
    example:
      '```ts\nexport function fs(pos: builtin<"position">): vec4 {\n  return vec4(pos.xy, 0., 1.)\n}\n```',
    see: attributeSee('builtin'),
  });
  const options = OPTIONS.map((o) => `${pad(4)}${o}`).join('\n');
  const optionsDeep = OPTIONS.map((o) => `${pad(8)}${o}`).join('\n');
  return [
    doc,
    'type builtin<',
    '  N extends',
    valueNames(ids),
    `  T = ${chain(2, typed)},`,
    '  O extends {',
    options,
    '  } = {},',
    '> = T extends boolean',
    '  ? T',
    '  : T extends {',
    optionsDeep,
    '      }',
    `    ? ${chain(4, typed)}`,
    '    : [',
    '          keyof T &',
    '            (',
    ...[
      'vecTag',
      'vec64Tag',
      'arrayTag',
      'matTag',
      'textureTag',
      'storageTextureTag',
      'depthTextureTag',
      'samplerTag',
      'samplerComparisonTag',
      'atomicTag',
    ].map((tag) => `              | typeof ${tag}`),
    '            ),',
    '        ] extends [never]',
    '      ? T extends (...args: never[]) => unknown',
    '        ? T',
    '        : T extends number',
    '          ? T',
    '          : T extends object',
    `            ? ${chain(12, typed)}`,
    '            : T',
    '      : T',
  ].join('\n');
}

export const LOCATION_TYPE_DTS = `${renderTsDoc({
  summary: docOf(ATTRIBUTE_TYPE_DOCS, 'location'),
  typeParams: [
    { name: 'I', text: 'The location number, a literal: `0`, `1`, ….' },
    { name: 'T', text: 'The type of the input or output.' },
    { name: 'O', text: 'The options, each optional: `invariant`, `interpolate`, `blend_src`.' },
  ],
  example:
    '```ts\nexport function fs(uv: location<0, vec2>): location<0, vec4> {\n  return vec4(uv, 0., 1.)\n}\n```',
  see: attributeSee('location'),
})}
type location<
  I extends number,
  T,
  O extends {
    readonly invariant?: boolean
    readonly interpolate?:
      | 'perspective'
      | 'linear'
      | 'flat'
      | readonly [
          type: 'perspective' | 'linear' | 'flat',
          sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either',
        ]
    readonly blend_src?: 0 | 1
  } = {},
> = T`;
