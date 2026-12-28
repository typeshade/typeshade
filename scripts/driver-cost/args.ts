export type Mode = 'gate' | 'passes' | 'links';

export interface Args {
  readonly mode: Mode;
  readonly base?: string;
  readonly json?: string;
}

export const USAGE = 'usage: driver-cost [--base <checkout> | --passes | --links] [--json <file>]';

export function parseArgs(argv: readonly string[]): Args {
  let mode: Mode = 'gate';
  let base: string | undefined;
  let json: string | undefined;
  const chosen: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!;
    const value = (): string => {
      const next = argv[++i];
      if (next === undefined || next.startsWith('--'))
        throw new Error(`${flag} needs a value\n${USAGE}`);
      return next;
    };
    if (flag === '--base') base = value();
    else if (flag === '--json') json = value();
    else if (flag === '--passes') mode = 'passes';
    else if (flag === '--links') mode = 'links';
    else throw new Error(`unknown argument ${flag}\n${USAGE}`);
    if (flag !== '--json') chosen.push(flag);
  }
  if (chosen.length > 1) throw new Error(`${chosen.join(' and ')} exclude each other\n${USAGE}`);
  return {
    mode,
    ...(base === undefined ? {} : { base }),
    ...(json === undefined ? {} : { json }),
  };
}
