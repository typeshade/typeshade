const SLASH = 0x2f;
const STAR = 0x2a;
const QUESTION = 0x3f;
const OPEN = 0x5b;
const CLOSE = 0x5d;
const BACKSLASH = 0x5c;
const BANG = 0x21;
const CARET = 0x5e;
const HYPHEN = 0x2d;
const COLON = 0x3a;

type Range = readonly [first: number, last: number];

type Step =
  | { readonly kind: 'byte'; readonly byte: number }
  | { readonly kind: 'class'; readonly negated: boolean; readonly ranges: readonly Range[] }
  | { readonly kind: 'withinSegment' | 'anything' | 'leadingDirectories' };

export interface Glob {
  readonly source: string;
  readonly matches: (path: Uint8Array) => boolean;
}

const RANGE_ENDS_OF_CLASS: ReadonlyMap<string, string> = new Map([
  ['alnum', '09AZaz'],
  ['alpha', 'AZaz'],
  ['blank', '\t\t  '],
  ['cntrl', '\x00\x1f\x7f\x7f'],
  ['digit', '09'],
  ['graph', '!~'],
  ['lower', 'az'],
  ['print', ' ~'],
  ['punct', '!/:@[`{~'],
  ['space', '\t\n\r\r  '],
  ['upper', 'AZ'],
  ['xdigit', '09AFaf'],
]);
const LONGEST_CLASS_NAME = 6;

function rangesOfClass(name: Uint8Array): Range[] | undefined {
  if (name.length > LONGEST_CLASS_NAME) return undefined;
  const ends = RANGE_ENDS_OF_CLASS.get(String.fromCharCode(...name));
  if (ends === undefined) return undefined;
  const ranges: Range[] = [];
  for (let i = 0; i < ends.length; i += 2)
    ranges.push([ends.charCodeAt(i), ends.charCodeAt(i + 1)]);
  return ranges;
}

const encoder = /*#__PURE__*/ new TextEncoder();

export const pathBytes = (path: string): Uint8Array => encoder.encode(path);

function bracketAt(glob: Uint8Array, open: number): { step: Step; close: number } | undefined {
  let at = open + 1;
  const negated = glob[at] === BANG || glob[at] === CARET;
  if (negated) at++;
  const first = at;
  const ranges: Range[] = [];
  let previous: number | undefined;
  let nextClose = -1;
  for (; at === first || glob[at] !== CLOSE; at++) {
    let byte = glob[at];
    if (byte === undefined) return undefined;
    const next = glob[at + 1];
    if (byte === HYPHEN && previous !== undefined && next !== undefined && next !== CLOSE) {
      at += next === BACKSLASH ? 2 : 1;
      const last = glob[at];
      if (last === undefined) return undefined;
      ranges.push([previous, last]);
      previous = undefined;
      continue;
    }
    if (byte === OPEN && next === COLON) {
      const name = at + 2;
      if (nextClose < name) nextClose = glob.indexOf(CLOSE, name);
      if (nextClose < 0) return undefined;
      if (nextClose > name && glob[nextClose - 1] === COLON) {
        const members = rangesOfClass(glob.subarray(name, nextClose - 1));
        if (members === undefined) return undefined;
        ranges.push(...members);
        at = nextClose;
        previous = undefined;
        continue;
      }
    }
    if (byte === BACKSLASH) byte = glob[++at];
    if (byte === undefined) return undefined;
    ranges.push([byte, byte]);
    previous = byte;
  }
  return { step: { kind: 'class', negated, ranges }, close: at };
}

function stepsOf(glob: Uint8Array): Step[] | undefined {
  const steps: Step[] = [];
  let literalSoFar = true;
  for (let at = 0; at < glob.length; at++) {
    const byte = glob[at]!;
    if (byte === STAR) {
      const start = at;
      while (glob[at + 1] === STAR) at++;
      const next = glob[at + 1];
      const opensSegment = literalSoFar || glob[start - 1] === SLASH;
      const closesSegment =
        next === undefined || next === SLASH || (next === BACKSLASH && glob[at + 2] === SLASH);
      if (at === start || !opensSegment || !closesSegment) steps.push({ kind: 'withinSegment' });
      else if (next === SLASH) {
        steps.push({ kind: 'leadingDirectories' });
        at++;
      } else steps.push({ kind: 'anything' });
      literalSoFar = false;
    } else if (byte === QUESTION) {
      steps.push({ kind: 'class', negated: true, ranges: [] });
      literalSoFar = false;
    } else if (byte === OPEN) {
      const bracket = bracketAt(glob, at);
      if (bracket === undefined) return undefined;
      steps.push(bracket.step);
      at = bracket.close;
      literalSoFar = false;
    } else if (byte === BACKSLASH) {
      const quoted = glob[++at];
      if (quoted === undefined) return undefined;
      steps.push({ kind: 'byte', byte: quoted });
      literalSoFar = false;
    } else steps.push({ kind: 'byte', byte });
  }
  return steps;
}

function takes(step: Step & { kind: 'byte' | 'class' }, byte: number): boolean {
  if (step.kind === 'byte') return step.byte === byte;
  if (byte === SLASH) return false;
  return step.ranges.some(([first, last]) => first <= byte && byte <= last) !== step.negated;
}

function advance(step: Step, path: Uint8Array, from: Uint8Array): Uint8Array | undefined {
  const to = new Uint8Array(from.length);
  let any = false;
  let started = false;
  for (let i = 0; i < from.length; i++) {
    let reached: boolean;
    if (step.kind === 'byte' || step.kind === 'class')
      reached = i > 0 && from[i - 1] === 1 && takes(step, path[i - 1]!);
    else if (from[i] === 1) reached = true;
    else if (step.kind === 'anything') reached = started;
    else if (step.kind === 'leadingDirectories') reached = started && path[i - 1] === SLASH;
    else reached = i > 0 && to[i - 1] === 1 && path[i - 1] !== SLASH;
    if (from[i] === 1) started = true;
    if (!reached) continue;
    to[i] = 1;
    any = true;
  }
  return any ? to : undefined;
}

export function parseGlob(source: string): Glob | undefined {
  const steps = stepsOf(encoder.encode(source));
  if (steps === undefined) return undefined;
  return {
    source,
    matches: (path) => {
      let reached: Uint8Array | undefined = new Uint8Array(path.length + 1);
      reached[0] = 1;
      for (const step of steps) {
        reached = advance(step, path, reached);
        if (reached === undefined) return false;
      }
      return reached[path.length] === 1;
    },
  };
}
