import type { CallExpression, FunctionDeclaration, Node } from 'typescript/ast';
import { isCallExpression, isFunctionDeclaration } from 'typescript/ast/is';
import { COREDEF } from '../core/builtins/coredef.js';
import type { CoreDefRow } from '../core/builtins/coredef-types.js';
import { claimOf, OVERLAID_COREDEF } from '../core/builtins/overlay.js';
import { HEAD, instancesOf, witnessOf, type Instance } from './coredef-witness.js';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { SHADE_DTS } from '../language-service/ambient.js';
import { LanguageSession } from '../language-service/session/language-session.js';
import { AMBIENT_PROGRAM_PATH } from '../language-service/session/program-paths.js';
import type { ProgramView } from '../language-service/session/program-view.js';
import { request } from '../language-service/session/request.js';

export interface ServedForm {
  readonly node: FunctionDeclaration;
  readonly rows: Map<string, CoreDefRow>;
}

const SUFFIX: Readonly<Record<string, string>> = { f32: '', i32: 'i', u32: 'u', bool: 'b' };
const SCALARS: Readonly<Record<string, string>> = {
  f32: 'v.uv.x',
  i32: 'i32(v.uv.x)',
  u32: 'u32(v.uv.x)',
  bool: 'v.uv.x > 0.5',
};

type Shape = Instance['ret'];

const spelled = (t: Shape): string =>
  t.k === 'scalar' ? t.s : t.k === 'vec' ? `vec${t.n}${SUFFIX[t.s] ?? ''}` : '';

const valueOf = (t: Shape): string => {
  const s = t.k === 'scalar' || t.k === 'vec' ? (SCALARS[t.s] ?? 'v.uv.x') : 'v.uv.x';
  return t.k === 'scalar' ? s : `${spelled(t)}(${s})`;
};

function constructorWitness(inst: Instance, index: number): { text: string; call: string } {
  const call = `${spelled(inst.ret)}(${inst.params.map((_, j) => `a${String(j)}`).join(', ')})`;
  const decls = inst.params.map((p, j) => `  const a${String(j)}: ${spelled(p)} = ${valueOf(p)};`);
  const text = [
    '@fragment',
    `export function fs_c${String(index)}(v: V): vec4 {`,
    ...decls,
    `  const r = ${call};`,
    '  return vec4(0., 0., 0., 1.);',
    '}',
    '',
  ].join('\n');
  return { text, call };
}

export function witnessedInstances(): { functions: Instance[]; constructors: Instance[] } {
  const rows = OVERLAID_COREDEF.rows;
  const supported = (r: CoreDefRow): boolean =>
    claimOf(r, OVERLAID_COREDEF.matchers)?.status === 'SUPPORTED';
  const all = (r: CoreDefRow): Instance[] => instancesOf(r, OVERLAID_COREDEF.matchers) ?? [];
  return {
    functions: rows.filter((r) => r.kind === 'fn' && supported(r)).flatMap(all),
    constructors: rows
      .filter(
        (r) =>
          (r.kind === 'ctor' || r.kind === 'conv') &&
          claimOf(r, COREDEF.matchers)?.status !== 'REFUSED',
      )
      .flatMap(all)
      .filter((i) => i.ret.k === 'scalar' || i.ret.k === 'vec')
      .filter((i) => i.params.every((p) => p.k === 'scalar' || p.k === 'vec')),
  };
}

function inAmbientProgram<T>(source: string, uri: string, use: (view: ProgramView) => T): T {
  const session = new LanguageSession({ ambientLib: SHADE_DTS });
  session.openDocument(uri, source, undefined);
  try {
    return request(session, use);
  } finally {
    session.closeDocument(uri);
  }
}

function callsOf(view: ProgramView, uri: string): CallExpression[] {
  const file = view.sourceFile(uri)!;
  const found: CallExpression[] = [];
  const visit = (node: Node): void => {
    if (isCallExpression(node)) found.push(node);
    node.forEachChild(visit);
  };
  visit(file);
  return found;
}

function ambientDeclarationStart(view: ProgramView, call: CallExpression): number | undefined {
  const declaration = view.checker.getResolvedSignature(call)?.declaration?.resolve(view.project);
  return declaration !== undefined &&
    isFunctionDeclaration(declaration) &&
    declaration.getSourceFile().fileName === AMBIENT_PROGRAM_PATH
    ? declaration.getStart()
    : undefined;
}

export function formsServed(): Map<number, ServedForm> {
  const { functions, constructors } = witnessedInstances();
  const witnesses = [
    ...functions.map((inst, i) => ({ inst, ...witnessOf(inst, i) })),
    ...constructors.map((inst, i) => ({ inst, ...constructorWitness(inst, i) })),
  ];
  const source = HEAD + witnesses.map((w) => w.text).join('');
  const uri = '/form-map.shade.ts';
  const ambient = new Map(
    parseSourceFile('shade.d.ts', SHADE_DTS)
      .statements.filter(isFunctionDeclaration)
      .map((d) => [d.getStart(), d]),
  );
  return inAmbientProgram(source, uri, (view) => {
    const projection = view.plan.projectionOf(uri)!;
    const file = view.sourceFile(uri)!;
    const calls = callsOf(view, uri);
    const served = new Map<number, ServedForm>();
    let offset = HEAD.length;
    for (const w of witnesses) {
      const from = projection.toProjected(offset + w.text.indexOf(w.call));
      const call = calls.find((c) => c.getStart(file) === from)!;
      offset += w.text.length;
      const at = ambientDeclarationStart(view, call);
      const node = at === undefined ? undefined : ambient.get(at);
      if (at === undefined || node === undefined) continue;
      const entry = served.get(at) ?? { node, rows: new Map() };
      entry.rows.set(w.inst.row.signature, w.inst.row);
      served.set(at, entry);
    }
    return served;
  });
}

export function reachedByPrograms(sources: readonly string[]): Set<number> {
  const reached = new Set<number>();
  sources.forEach((source, i) => {
    const uri = `/parity-${String(i)}.shade.ts`;
    inAmbientProgram(source, uri, (view) => {
      for (const call of callsOf(view, uri)) {
        const at = ambientDeclarationStart(view, call);
        if (at !== undefined) reached.add(at);
      }
    });
  });
  return reached;
}
