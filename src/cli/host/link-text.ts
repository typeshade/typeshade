import { emitGlslFragment } from '../../core/backends/glsl.js';
import { CHECK_FN } from '../../core/check-message.js';
import type { HostDefinitions } from '../../core/host-definitions.js';
import { authoredOf, hostSpelling } from '../../core/host-spelling.js';
import { hostSymbolsUsed } from '../../core/ir/host-functions.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import { stemApartFrom } from './rename-ir.js';
import { apartNames, declaredNames, renameIn } from './rename-text.js';
import { hostSlice } from './slice.js';

export interface HostText {
  readonly text: string;
  readonly functions: readonly string[];
  readonly values: readonly string[];
}

const HEADER = /^(?:#version|#extension|precision) /;
const INSERTED = '1';
const GUARD = /^uniform highp sampler2D _fp64;$/m;

function insertedAfter(shader: string, lines: number, inserted: string): string {
  const all = shader.split('\n');
  const before = all.slice(0, lines).join('\n');
  const after = all.slice(lines).join('\n');
  return `${before}\n#line 1 ${INSERTED}\n${inserted}#line ${String(lines + 1)} 0\n${after}`;
}

export function placed(shader: string, inserted: string): string {
  if (inserted === '') return shader;
  const lines = shader.split('\n');
  const guard = lines.findIndex((line) => GUARD.test(line));
  if (guard >= 0 && GUARD.test(inserted))
    return insertedAfter(shader, guard + 1, inserted.replace(GUARD, ''));
  return insertedAfter(
    shader,
    lines.findIndex((line) => !HEADER.test(line)),
    inserted,
  );
}

function givenText(given: HostDefinitions, used: readonly string[], m: ModuleDecl, shader: string) {
  const externs = new Map((m.externs ?? []).map((x) => [authoredOf(x.name), x]));
  const spelled = (name: string): string => hostSpelling(externs.get(name)!, 'glsl');
  const stem = stemApartFrom([shader, ...used.map(authoredOf).map(spelled)].join('\n'));
  const slice = hostSlice(given, used, spelled, stem);
  const emitted = emitGlslFragment(slice.module);
  if (emitted.requires.includes(CHECK_FN))
    throw new Error(
      'the host file has a recursive call or a checked cast, which the link cannot hold',
    );
  if (emitted.preamble.some((line) => line.startsWith('#extension')))
    throw new Error('the host file needs an #extension directive, which the link cannot hold');
  const made = [...declaredNames(emitted.source)].filter(
    (name) => !slice.renamed.has(name) && !name.startsWith(`${stem}_`),
  );
  const renamed = new Map([...apartNames(stem, made), ...slice.renamed]);
  return { ...slice, text: renameIn(emitted.source, renamed) };
}

export function hostText(
  shader: string,
  m: ModuleDecl,
  entry: string,
  given: HostDefinitions | undefined,
): HostText {
  const used = hostSymbolsUsed(m, entry)
    .map(authoredOf)
    .filter((n) => given?.functions.has(n) || given?.values.has(n));
  if (given === undefined || used.length === 0) return { text: '', functions: [], values: [] };
  const { text, functions, values } = givenText(given, used, m, shader);
  return { text, functions, values };
}
