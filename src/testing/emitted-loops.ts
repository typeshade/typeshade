export interface EmittedLoop {
  readonly header: string;
  readonly turns: number | undefined;
}

const MAX_TURNS = 100000;

function clausesAt(text: string, open: number): string {
  let depth = 1;
  let end = open;
  while (depth > 0) {
    if (text[end] === '(') depth++;
    else if (text[end] === ')') depth--;
    end++;
  }
  return text.slice(open, end - 1);
}

function constantsOf(text: string): Map<string, number> {
  const declared = /\bconst (?:int |uint )?(\w+)(?:: (?:i32|u32))? = (-?\d+)[iu]?;/g;
  return new Map([...text.matchAll(declared)].map((m) => [m[1]!, Number(m[2])]));
}

const COMPARE: Readonly<Record<string, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
};

const STEP: Readonly<Record<string, (a: number, b: number) => number>> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => Math.trunc(a / b),
};

function runHeader(header: string, constants: ReadonlyMap<string, number>): number | undefined {
  const [init, test, update] = header.split(';').map((c) => c.trim().replace(/\((.*)\)$/, '$1'));
  const start = /^(?:var|int|uint) (\w+)(?:: (?:i32|u32))? = (.+)$/.exec(init!);
  if (start === null) return undefined;
  const counter = start[1]!;
  const value = (text: string, now: number): number => {
    const bare = text.trim().replace(/^\((.*)\)$/, '$1');
    if (bare === counter) return now;
    return constants.get(bare) ?? (/^-?\d+[iu]?$/.test(bare) ? parseInt(bare, 10) : NaN);
  };
  const compared = /^(\S+) (<|<=|>|>=|==|!=) (\S+)$/.exec(test!);
  const stepped =
    new RegExp(`^${counter} = (\\S+) ([-+*/]) (\\S+)$`).exec(update!) ??
    new RegExp(`^(${counter}) ([-+*/])= (\\S+)$`).exec(update!);
  if (compared === null || stepped === null) return undefined;
  let now = value(start[2]!, NaN);
  for (let turns = 0; turns <= MAX_TURNS; turns++) {
    const sides = [value(compared[1]!, now), value(compared[3]!, now)] as const;
    const terms = [value(stepped[1]!, now), value(stepped[3]!, now)] as const;
    if ([...sides, ...terms].some(Number.isNaN)) return undefined;
    if (!COMPARE[compared[2]!]!(...sides)) return turns;
    now = STEP[stepped[2]!]!(...terms);
  }
  return undefined;
}

export function emittedLoops(text: string, program = text): readonly EmittedLoop[] {
  const constants = constantsOf(program);
  return [...text.matchAll(/\bfor \(/g)].map((m) => {
    const header = clausesAt(text, m.index + m[0].length);
    return { header, turns: runHeader(header, constants) };
  });
}

export function wgslOfEntry(wgsl: string, entry: string): string {
  const starts = [...wgsl.matchAll(/\bfn (\w+)\(/g)];
  const texts = new Map(
    starts.map((m, i) => [m[1]!, wgsl.slice(m.index, starts[i + 1]?.index ?? wgsl.length)]),
  );
  const reached = new Set<string>();
  const visit = (name: string): void => {
    if (reached.has(name)) return;
    reached.add(name);
    for (const call of texts.get(name)!.matchAll(/\b(\w+)\(/g))
      if (texts.has(call[1]!)) visit(call[1]!);
  };
  visit(entry);
  return [...reached].map((name) => texts.get(name)!).join('\n');
}
