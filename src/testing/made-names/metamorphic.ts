import { compile, type CompileResult } from '../../compiler/ts/compile.js';
import { reflect } from '../../core/reflect.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import type { TypeshadeTextEdit } from '../../language-service/types.js';
import { alphaDifference } from './alpha.js';
import { authoredIn, type Binding } from './bindings.js';
import { KINDS, type Kind } from './kinds.js';
import { reflectNamesDiffer } from './reflect-names.js';
import { declaredNames, tokensOf, type Target, type Token } from './outputs.js';
import type { Program } from './programs.js';

const URI = 'a.shade.ts';
const UNWRITABLE = /^(?:__|gl_)/;

export interface Failure {
  readonly program: string;
  readonly from: string;
  readonly to: string;
  readonly symptom: string;
}

export interface Run {
  readonly missing: readonly string[];
  readonly pairs: number;
  readonly failures: readonly Failure[];
}

interface Reading {
  readonly result: CompileResult;
  readonly errors: readonly string[];
}

interface Emitted {
  readonly stage: 'wgsl' | (typeof GLSL_TARGETS)[number];
  readonly target: Target;
  readonly tokens: readonly Token[] | undefined;
}

const GLSL_TARGETS = ['vertex', 'fragment', 'library'] as const;

export function createMetamorphicRunner(): (program: Program) => Run {
  const service = createTypeshadeLanguageService();

  const read = (source: string): Reading => {
    const result = compile(source, { fileName: URI });
    return {
      result,
      errors: result.diagnostics.filter((d) => d.category === 'error').map((d) => d.message),
    };
  };

  const editor = (source: string): readonly string[] => {
    service.openDocument(URI, source);
    return service.getDiagnostics(URI).map((d) => d.message);
  };

  const renaming = (source: string, binding: Binding): ((to: string) => string) => {
    service.openDocument(URI, source);
    const at = service.positionAt(URI, binding.offset);
    const spans = (service.rename(URI, at, `${binding.name}_`)[URI] ?? [])
      .map((e: TypeshadeTextEdit) => ({
        from: service.offsetAt(URI, e.range.start),
        to: service.offsetAt(URI, e.range.end),
        around: e.newText.split(`${binding.name}_`),
      }))
      .sort((a, b) => b.from - a.from);
    if (spans.length === 0) throw new Error(`no rename of "${binding.name}" at ${binding.offset}`);
    return (to) =>
      spans.reduce(
        (text, e) => text.slice(0, e.from) + e.around.join(to) + text.slice(e.to),
        source,
      );
  };

  return ({ name: program, source, targets, renames, also = [] }) => {
    const base = read(source);
    const refused = [...base.errors, ...editor(source)];
    if (refused.length > 0) throw new Error(`${program} is refused: ${refused.join('; ')}`);
    const emitted = emittedBy(base.result);
    const authored = authoredIn(source);
    const made = madeNames(base.result, authored.names);
    const failures: Failure[] = [];
    const missing: string[] = [];
    const madeAs = (kind: Kind): string | undefined => {
      const found = made.find((name) => KINDS[kind].test(name));
      if (found === undefined) missing.push(`${program}: ${kind}`);
      return found;
    };
    const everywhere = targets.map(madeAs);
    const wanted = new Map<string, Set<string>>();
    const want = (from: string, to: string | undefined): void => {
      if (to !== undefined) wanted.set(from, (wanted.get(from) ?? new Set()).add(to));
    };
    for (const from of renames) for (const to of everywhere) want(from, to);
    for (const [from, kind] of also) want(from, madeAs(kind));
    const reflected = reflect(base.result.module);
    let pairs = 0;
    for (const [from, names] of wanted) {
      const binding = authored.bindings.find((b) => b.name === from);
      if (binding === undefined) {
        missing.push(`${program}: ${from}`);
        continue;
      }
      const renamed = renaming(source, binding);
      let unread = true;
      for (const to of names) {
        pairs++;
        const text = renamed(to);
        const after = read(text);
        const complaint = unread ? editor(text)[0] : undefined;
        unread = false;
        const symptom =
          complaint === undefined
            ? (difference(emitted, after) ??
              (reflectNamesDiffer(reflected, reflect(after.result.module), from, to)
                ? 'reflect() differs'
                : undefined))
            : `editor: ${complaint}`;
        if (symptom !== undefined) failures.push({ program, from, to, symptom });
      }
    }
    return { missing, pairs, failures };
  };
}

const textOf = (result: CompileResult, stage: Emitted['stage']): string | undefined =>
  stage === 'wgsl' ? result.wgsl : result.glsl?.[stage];

function emittedBy(result: CompileResult): Emitted[] {
  return (['wgsl', ...GLSL_TARGETS] as const).map((stage) => {
    const target: Target = stage === 'wgsl' ? 'wgsl' : 'glsl';
    const text = textOf(result, stage);
    return { stage, target, tokens: text === undefined ? undefined : tokensOf(text, target) };
  });
}

function madeNames(result: CompileResult, authored: ReadonlySet<string>): string[] {
  const names = declaredNames(result.wgsl ?? '', 'wgsl');
  for (const stage of GLSL_TARGETS) {
    for (const name of declaredNames(result.glsl?.[stage] ?? '', 'glsl')) names.add(name);
  }
  return [...names].filter((n) => !authored.has(n) && !UNWRITABLE.test(n)).sort();
}

function difference(emitted: readonly Emitted[], after: Reading): string | undefined {
  if (after.errors.length > 0) return `compile(): ${after.errors[0]}`;
  for (const { stage, target, tokens } of emitted) {
    const text = textOf(after.result, stage);
    if ((tokens === undefined) !== (text === undefined)) return `${stage} appeared or went`;
    if (tokens === undefined) continue;
    const changed = alphaDifference(tokens, text!, target);
    if (changed !== undefined) return changed;
  }
  return undefined;
}
