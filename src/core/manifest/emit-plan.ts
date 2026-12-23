import type { EmitOptions, ParenMode } from '../emit.js';
import type { Fp64Flavor } from '../passes/fp64-lower.js';
import type { OptLevel } from '../passes/opt/index.js';
import type { Pack } from '../manifest-types.js';
import type { PackOptions } from '../manifest.js';

const wordsOf = <T extends string>(record: Record<T, true>): readonly T[] =>
  Object.keys(record) as T[];
const LEVELS = wordsOf<OptLevel>({ O0: true, O1: true, O2: true });
const PARENS = wordsOf<ParenMode>({ full: true, minimal: true });
const FLAVORS = wordsOf<Fp64Flavor>({ float: true, integer: true });

export interface EmitPlan {
  readonly options: EmitOptions | undefined;
  readonly level: OptLevel | undefined;
  readonly record: Pack['emit'];
}

function wordOf<T extends string>(
  name: string,
  given: unknown,
  words: readonly T[],
): T | undefined {
  if (given === undefined) return undefined;
  if ((words as readonly unknown[]).includes(given)) return given as T;
  const list = `${words
    .slice(0, -1)
    .map((w) => `"${w}"`)
    .join(', ')} or "${words[words.length - 1]!}"`;
  const got =
    typeof given === 'string'
      ? JSON.stringify(given)
      : given === null
        ? 'null'
        : `a ${typeof given}`;
  throw new TypeError(`packModule(): emit.${name} takes ${list}; got ${got}.`);
}

export function emitPlanOf(options: PackOptions): EmitPlan {
  const emit = options.emit;
  if (emit === undefined) return { options: undefined, level: undefined, record: undefined };
  if (typeof emit !== 'object' || emit === null)
    throw new TypeError(
      'packModule(): emit takes an object of options, { level, parens, fp64Flavor, plugins }.',
    );
  const level = wordOf('level', emit.level, LEVELS);
  const parens = wordOf('parens', emit.parens, PARENS);
  const fp64Flavor = wordOf('fp64Flavor', emit.fp64Flavor, FLAVORS);
  const plugins = emit.plugins;
  if (plugins !== undefined && !Array.isArray(plugins))
    throw new TypeError(
      'packModule(): emit.plugins takes a list of plugins, such as the one obfuscate() returns.',
    );
  if (options.ir === true && plugins !== undefined && plugins.length > 0)
    throw new TypeError(
      'packModule(): { ir: true } cannot go with emit.plugins: a plugin is a function, which a manifest cannot record, so the load-time emitter could not emit the program again under it. Pack the program without ir, or without the plugins.',
    );
  const record = {
    ...(level !== undefined ? { level } : {}),
    ...(parens !== undefined ? { parens } : {}),
    ...(fp64Flavor !== undefined ? { fp64Flavor } : {}),
  };
  return {
    options: {
      ...(parens !== undefined ? { parens } : {}),
      ...(fp64Flavor !== undefined ? { fp64Flavor } : {}),
      ...(plugins !== undefined ? { plugins } : {}),
    },
    level,
    record: Object.keys(record).length > 0 ? record : undefined,
  };
}
