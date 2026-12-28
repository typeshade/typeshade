export interface Sizes {
  readonly bytes: number;
  readonly split: { readonly initial: number; readonly total: number };
}

export interface CeilingFile {
  readonly reference: string;
  readonly date: string;
  readonly factor: number;
  readonly measured: Readonly<Record<string, Sizes>>;
  readonly ceilings: Readonly<Record<string, Sizes>>;
}

export interface Floors {
  readonly bytes: number;
  readonly initial: number;
}

export const CEILING_PATH = 'scripts/bundle-ceiling.json';

export const numbersOf = (sizes: Sizes): readonly (readonly [string, number])[] => [
  ['bytes', sizes.bytes],
  ['split.initial', sizes.split.initial],
  ['split.total', sizes.split.total],
];

export function floorProblems(name: string, sizes: Sizes, floors: Floors): string[] {
  const below = (key: string, size: number, floor: number): string[] =>
    size < floor
      ? [`${name} ${key} is ${size} gzip bytes, under its floor of ${floor}: it measured nothing`]
      : [];
  return [
    ...below('bytes', sizes.bytes, floors.bytes),
    ...below('split.initial', sizes.split.initial, floors.initial),
  ];
}

export function ceilingProblems(name: string, sizes: Sizes, ceilings: Sizes | undefined): string[] {
  if (ceilings === undefined)
    return [`${name} has no ceiling in ${CEILING_PATH}: run \`bun run bake:bundle-ceiling\``];
  const limits = numbersOf(ceilings);
  return numbersOf(sizes).flatMap(([key, size], i) => {
    const limit = limits[i]![1];
    return size > limit
      ? [
          `${name} ${key} is ${size} gzip bytes, over its ceiling of ${limit} in ${CEILING_PATH}: keep the plain form of the change, and see CLAUDE.md (Merging, The bundle ceiling)`,
        ]
      : [];
  });
}

export function sizeTable(measured: Readonly<Record<string, Sizes>>, file: CeilingFile): string {
  const signed = (n: number): string => (n < 0 ? `${n}` : `+${n}`);
  const rows = Object.entries(measured).flatMap(([name, sizes]) => {
    const reference = file.measured[name];
    const ceilings = file.ceilings[name];
    return numbersOf(sizes).map(([key, size], i) => {
      const from = reference && numbersOf(reference)[i]![1];
      const limit = ceilings && numbersOf(ceilings)[i]![1];
      const since = from === undefined ? 'none' : signed(size - from);
      const room = limit === undefined ? 'none' : `${limit - size}`;
      return `| ${name} | ${key} | ${size} | ${since} | ${limit ?? 'none'} | ${room} |`;
    });
  });
  return [
    '### Bundle sizes (gzip bytes)',
    '',
    `Since \`${file.reference.slice(0, 9)}\` (${file.date}), the reference of the ceilings.`,
    '',
    '| Bundle | Number | Size | Since the reference | Ceiling | Room |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
    ...rows,
    '',
  ].join('\n');
}
