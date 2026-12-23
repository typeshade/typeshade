import type { GeneratedModuleJs } from '../../../core/cpu-codegen.js';

export interface FormPart {
  readonly decls: readonly string[];
  readonly fns: readonly string[];
}

export interface FormSplit {
  readonly host: FormPart;
  readonly cpu: FormPart;
}

const FUNCTION_KEY = /^\[?("(?:[^"\\]|\\.)*")\]?: function/;
const CONST_DECL = /^const (\$[A-Za-z_]\w*) = ([\s\S]*)$/;
const IDENTIFIER = /\$[A-Za-z_]\w*/g;

const nameOf = (fn: string): string => JSON.parse(FUNCTION_KEY.exec(fn)![1]!) as string;

function needed(
  decls: ReadonlyMap<string, string>,
  fns: readonly string[],
  seeds: readonly string[],
): Set<string> {
  const out = new Set<string>();
  const visit = (text: string): void => {
    for (const id of text.match(IDENTIFIER) ?? [])
      if (decls.has(id) && !out.has(id)) {
        out.add(id);
        visit(decls.get(id)!);
      }
  };
  for (const id of seeds) visit(id);
  for (const fn of fns) visit(fn);
  return out;
}

export function splitForms(
  gen: Pick<GeneratedModuleJs, 'decls' | 'fns'>,
  cpuNames: ReadonlySet<string>,
  hostSeeds: readonly string[],
): FormSplit {
  const cpuFns = gen.fns.filter((fn) => cpuNames.has(nameOf(fn)));
  const hostFns = gen.fns.filter((fn) => !cpuNames.has(nameOf(fn)));
  const consts = new Map<string, string>();
  for (const d of gen.decls) {
    const m = CONST_DECL.exec(d);
    if (m !== null) consts.set(m[1]!, m[2]!);
  }
  const hostNeeds = needed(consts, hostFns, hostSeeds);
  const cpuNeeds = needed(consts, cpuFns, []);
  const declsFor = (needs: ReadonlySet<string>, effects: boolean): string[] =>
    gen.decls.filter((d) => {
      const m = CONST_DECL.exec(d);
      if (m !== null) return needs.has(m[1]!);
      return effects || d.startsWith('let ');
    });
  return {
    host: { decls: declsFor(hostNeeds, true), fns: hostFns },
    cpu: { decls: declsFor(cpuNeeds, false), fns: cpuFns },
  };
}
