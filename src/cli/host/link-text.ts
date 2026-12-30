import { emitGlslFragment } from '../../core/backends/glsl.js';
import { CHECK_FN } from '../../core/check-message.js';
import type { HostDefinitions } from '../../core/host-definitions.js';
import { authoredOf, hostSpelling } from '../../core/host-spelling.js';
import { hostSymbolsUsed } from '../../core/ir/host-functions.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import { apartNames, declaredNames, renameIn } from './rename-text.js';
import { hostSlice } from './slice.js';

export interface StageText {
  readonly text: string;
  readonly functions: readonly string[];
  readonly values: readonly string[];
}

const HEADER = /^(?:#version|#extension|precision) /;

function afterHeader(shader: string, inserted: string): string {
  const lines = shader.split('\n');
  const at = lines.findIndex((line) => !HEADER.test(line));
  const header = lines.slice(0, at).join('\n');
  const source = lines.slice(at).join('\n');
  return `${header}\n${inserted}#line ${String(at + 1)}\n${source}`;
}

function givenText(given: HostDefinitions, used: readonly string[], m: ModuleDecl, shader: string) {
  const externs = new Map((m.externs ?? []).map((x) => [authoredOf(x.name), x]));
  const slice = hostSlice(given, used, (name) => hostSpelling(externs.get(name)!, 'glsl'));
  const emitted = emitGlslFragment(slice.module);
  if (emitted.requires.includes(CHECK_FN))
    throw new Error(
      'the host file has a recursive call or a checked cast, which the link cannot hold',
    );
  if (emitted.preamble.some((line) => line.startsWith('#extension')))
    throw new Error('the host file needs an #extension directive, which the link cannot hold');
  const own = [...declaredNames(emitted.source)].filter((name) => !slice.renamed.has(name));
  const taken = [shader, ...slice.renamed.values()].join('\n');
  const renamed = new Map([...apartNames(taken, own), ...slice.renamed]);
  return { ...slice, text: renameIn(emitted.source, renamed) };
}

export function linkedStage(
  shader: string,
  m: ModuleDecl,
  entry: string,
  given: HostDefinitions,
): StageText {
  const used = hostSymbolsUsed(m, entry)
    .map(authoredOf)
    .filter((n) => given.functions.has(n) || given.values.has(n));
  if (used.length === 0) return { text: shader, functions: [], values: [] };
  const { text, functions, values } = givenText(given, used, m, shader);
  return { text: afterHeader(shader, text), functions, values };
}
