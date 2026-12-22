// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).

import type { Node, SourceFile } from 'typescript/ast';
import { isFunctionLike } from 'typescript/ast/is';
import { entryNode } from '../../compiler/ts/entry-locations/entry-node.js';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { DeclaredSymbol } from '../../compiler/ts/symbols.js';
import { ioAttrOf, retIoAttrOf } from '../../core/ir/entry-io.js';
import type { FuncDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { ROLES, fieldLine, type FieldFacts } from './field-line.js';
import { linkedFieldAt } from './linked-field.js';
import { nodeAt } from './node-at.js';
import { refusalCode } from './refusal-code.js';
import { shownNames } from './shown-names.js';
import type { DefinitionPlace, HoverProgram, HoverPrograms } from './types.js';

const isRenderEntry = (f: FuncDecl): boolean => f.stage === 'vertex' || f.stage === 'fragment';

function rolesOfStruct(analysis: CompileTsSourceResult, struct: string): string[] {
  const is = (t: ShaderType): boolean => t.kind === 'struct' && t.name === struct;
  const entries = analysis.funcs.filter(isRenderEntry);
  const attribute = entries.some((f) => f.stage === 'vertex' && f.params.some((p) => is(p.type)));
  const between = entries.some((f) =>
    f.stage === 'vertex' ? is(f.ret) : f.params.some((p) => is(p.type)),
  );
  const target = entries.some((f) => f.stage === 'fragment' && is(f.ret));
  return ROLES.filter((_, i) => [attribute, between, target][i]);
}

function fieldFacts(
  analysis: CompileTsSourceResult,
  struct: string | undefined,
  name: string,
): FieldFacts | undefined {
  const decl = analysis.structs.find((s) => s.decl.name === struct)?.decl;
  const field = decl?.fields.find((f) => f.name === name);
  if (decl === undefined || field === undefined) return undefined;
  const attr = ioAttrOf(field);
  return {
    roles: rolesOfStruct(analysis, decl.name),
    location: attr.location,
    builtin: attr.builtin !== undefined,
  };
}

function fieldLinesAcross(
  programs: readonly HoverProgram[],
  fileName: string,
  start: number,
): readonly string[] {
  const found: {
    readonly uri: string;
    readonly facts: FieldFacts;
    readonly refusal: string | undefined;
  }[] = [];
  for (const program of programs) {
    const field = linkedFieldAt(program.analysis, fileName, start);
    const facts = field && fieldFacts(program.analysis, field.struct, field.name);
    if (facts !== undefined)
      found.push({
        uri: program.uri,
        facts,
        refusal: refusalCode(program.analysis, facts, fileName, start),
      });
  }
  const used = found.filter((f) => f.facts.roles.length > 0);
  const deciding = used.length > 0 ? used : found;
  const first = deciding[0];
  if (first === undefined) return [];
  const refused = deciding.some((f) => f.refusal !== undefined);
  if (!refused && deciding.every((f) => f.facts.location === first.facts.location)) {
    const line = fieldLine({
      roles: ROLES.filter((role) => deciding.some((f) => f.facts.roles.includes(role))),
      location: first.facts.location,
    });
    return line === undefined ? [] : [line];
  }
  const shown = deciding
    .filter((f) => f.facts.location !== undefined || f.refusal !== undefined)
    .sort((a, b) => (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0));
  const names = shownNames(shown.map((f) => f.uri));
  return shown.map((f) =>
    f.facts.location !== undefined
      ? `${fieldLine(f.facts)!} in ${names.get(f.uri)!}`
      : `no location in ${names.get(f.uri)!} (${f.refusal!})`,
  );
}

function locationLine(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  declared: DeclaredSymbol,
): string | undefined {
  const at = (what: string, location: number | undefined): string | undefined =>
    location === undefined ? undefined : `${what} at @location(${String(location)})`;
  if (declared.kind !== 'param' && declared.kind !== 'function') return undefined;
  let node: Node | undefined = nodeAt(sourceFile, declared.start);
  while (node !== undefined && !isFunctionLike(node)) node = node.parent;
  if (node === undefined) return undefined;
  const entry = analysis.funcs.find(
    (f) => isRenderEntry(f) && entryNode(sourceFile, f.name) === node,
  );
  if (entry === undefined) return undefined;
  if (declared.kind === 'function') {
    if (entry.stage !== 'fragment' || entry.ret.kind === 'struct') return undefined;
    return at('returns a render target', retIoAttrOf(entry).location);
  }
  const param = entry.params.find((p) => p.name === declared.name);
  if (param === undefined || param.type.kind === 'struct') return undefined;
  return at(
    entry.stage === 'vertex' ? 'vertex attribute' : 'value between stages',
    ioAttrOf(param).location,
  );
}

export function entryLocationLines(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  uri: string,
  defs: readonly DefinitionPlace[],
  declared: DeclaredSymbol | undefined,
  programs: HoverPrograms,
): readonly string[] {
  const one = (line: string | undefined): readonly string[] => (line === undefined ? [] : [line]);
  if (declared !== undefined && declared.kind !== 'field')
    return one(locationLine(analysis, sourceFile, declared));
  const places =
    declared !== undefined
      ? [{ fileName: uri, start: declared.start }]
      : defs.map((d) => ({ fileName: d.fileName, start: d.start }));
  for (const at of places) {
    const field = declared ?? linkedFieldAt(analysis, at.fileName, at.start);
    const own = field && fieldFacts(analysis, field.struct, field.name);
    if (own !== undefined && own.roles.length > 0) return one(fieldLine(own));
    const across = fieldLinesAcross(programs.linking(at.fileName), at.fileName, at.start);
    const lines = across.length > 0 ? across : one(fieldLine(own));
    if (lines.length > 0) return lines;
  }
  return [];
}
