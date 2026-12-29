import { SyntaxKind } from 'typescript/ast';
import type { BindingName, Node, PropertyName, SourceFile } from 'typescript/ast';
import {
  isConstructorDeclaration,
  isExportDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isNamedExports,
  isPrivateIdentifier,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import type { StructField } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { structT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { authorTypeText, programFileOf } from '../context.js';
import { optionalInner } from '../optional.js';
import { unionMembers } from '../union/registry.js';
import type { CollectedStruct } from '../struct-model.js';
import type { Candidate } from './candidate.js';
import { diag } from './diagnostics.js';

function heldStructs(t: ShaderType): string[] {
  if (t.kind === 'array') return heldStructs(t.elem);
  if (t.kind !== 'struct') return [];
  const members = unionMembers(t);
  if (members !== undefined) return members.flatMap(heldStructs);
  const inner = optionalInner(t);
  return inner === undefined ? [t.name] : heldStructs(inner);
}

function exportedNamesOf(sourceFile: SourceFile): Set<string> {
  const out = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (
      (isInterfaceDeclaration(stmt) || isTypeAliasDeclaration(stmt)) &&
      stmt.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
    )
      out.add(stmt.name.text);
    if (
      isExportDeclaration(stmt) &&
      stmt.moduleSpecifier === undefined &&
      stmt.exportClause !== undefined &&
      isNamedExports(stmt.exportClause)
    ) {
      for (const e of stmt.exportClause.elements) out.add((e.propertyName ?? e.name).text);
    }
  }
  return out;
}

// Why: Tint refuses a struct that holds itself, `cyclic dependency found: 'R' -> 'R'`
// (measured in headless Chromium 156 on 2026-11-10, Rule 13.3).
export function refuseStructCycles(
  structs: CollectedStruct[],
  candidates: ReadonlyMap<string, Candidate>,
  reachable: ReadonlySet<string>,
  nodeOf: ReadonlyMap<string, Node>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): CollectedStruct[] {
  const collected = new Map(structs.map((s) => [s.decl.name, s]));
  const exported = exportedNamesOf(sourceFile);
  const uncollected = new Map<string, readonly StructField[]>();
  const fieldsOf = (name: string): readonly StructField[] => {
    const struct = collected.get(name);
    if (struct !== undefined) return struct.decl.fields;
    const known = uncollected.get(name);
    if (known !== undefined) return known;
    const candidate = candidates.get(name);
    if (candidate === undefined || candidate.generic) return [];
    const fields: StructField[] = [];
    uncollected.set(name, fields);
    for (const member of candidate.members) {
      if (!isPropertySignatureDeclaration(member) || !isIdentifier(member.name)) continue;
      const type = mapTsTypeToShaderType(member.type, sourceFile, []);
      if (type !== undefined) fields.push({ name: member.name.text, type });
    }
    return fields;
  };
  const checked = [
    ...structs.map((s) => s.decl.name),
    ...[...candidates.keys()].filter((name) => !reachable.has(name) && exported.has(name)),
  ];
  const roots = new Set<string>();
  const reach = (name: string): void => {
    if (roots.has(name) || (!collected.has(name) && !candidates.has(name))) return;
    roots.add(name);
    for (const field of fieldsOf(name)) heldStructs(field.type).forEach(reach);
  };
  checked.forEach(reach);
  const positionOf = (name: string): number =>
    (nodeOf.get(name) ?? candidates.get(name)?.nameNode)?.getStart(sourceFile) ?? 0;
  const order = [...roots].sort((a, b) => positionOf(a) - positionOf(b));
  const fileIndex = new Map<string, number>();
  const fileOf = (name: string): number => {
    let at = fileIndex.get(name);
    if (at === undefined) {
      const node = nodeOf.get(name) ?? candidates.get(name)?.nameNode;
      fileIndex.set(name, (at = node === undefined ? 0 : programFileOf(node)));
    }
    return at;
  };
  interface Edge {
    readonly from: string;
    readonly field: string;
    readonly to: string;
  }
  const keyOf = (from: string, field: string): string => `${from}\u0000${field}`;
  const edgesOf = (name: string, cuts: ReadonlySet<string>): Edge[] =>
    fieldsOf(name).flatMap((field) =>
      cuts.has(keyOf(name, field.name))
        ? []
        : heldStructs(field.type)
            .filter((to) => roots.has(to))
            .map((to) => ({ from: name, field: field.name, to })),
    );
  const cycleThrough = (start: string, cuts: ReadonlySet<string>): Edge[] | undefined => {
    const seen = new Set<string>([start]);
    const path: Edge[] = [];
    const find = (name: string): boolean => {
      for (const edge of edgesOf(name, cuts)) {
        path.push(edge);
        if (edge.to === start) return true;
        if (!seen.has(edge.to)) {
          seen.add(edge.to);
          if (find(edge.to)) return true;
        }
        path.pop();
      }
      return false;
    };
    return find(start) ? path : undefined;
  };
  const ownCuts = (file: number): { cycle: Edge[]; at: number }[] => {
    const cuts = new Set<string>();
    const out: { cycle: Edge[]; at: number }[] = [];
    for (const start of order) {
      if (fileOf(start) !== file) continue;
      for (let cycle = cycleThrough(start, cuts); cycle; cycle = cycleThrough(start, cuts)) {
        let at = cycle.length - 1;
        while (at > 0 && fileOf(cycle[at]!.from) !== file) at--;
        cuts.add(keyOf(cycle[at]!.from, cycle[at]!.field));
        out.push({ cycle, at });
      }
    }
    return out;
  };
  const onCycle = (edge: Edge, cuts: ReadonlySet<string>): boolean => {
    const seen = new Set<string>();
    const reaches = (name: string): boolean => {
      if (name === edge.from) return true;
      if (seen.has(name)) return false;
      seen.add(name);
      return edgesOf(name, cuts).some((e) => reaches(e.to));
    };
    return reaches(edge.to);
  };

  const cut = new Map<string, Set<string>>();
  const shownStruct = (name: string): string => authorTypeText(structT(name));
  const report = (cycle: readonly Edge[], at: number): void => {
    const { from: name, field, to: held } = cycle[at]!;
    const path = [...cycle.slice(at + 1), ...cycle.slice(0, at + 1)].map((e) => e.from);
    const written = collected.get(name)?.privateFields?.get(field)?.written ?? field;
    const root = shownStruct(held);
    diagnostics.push(
      diag(
        sourceFile,
        fieldNodeOf(name, field, collected, candidates) ?? nodeOf.get(name) ?? sourceFile,
        `Field "${shownStruct(name)}.${written}" makes "${root}" contain itself, through ` +
          `${[...path, held].map((n) => `"${shownStruct(n)}"`).join(' -> ')}. A struct has a ` +
          `fixed size, so it cannot hold itself: hold an index into an array of "${root}" ` +
          `instead, or remove the field.`,
      ),
    );
    let fields = cut.get(name);
    if (fields === undefined) cut.set(name, (fields = new Set()));
    fields.add(field);
  };
  const applied = new Set<string>();
  const files = [...new Set(order.map(fileOf))].sort((a, b) => a - b);
  for (const file of files) {
    for (const { cycle, at } of ownCuts(file)) {
      const edge = cycle[at]!;
      if (file !== 0 && !onCycle(edge, applied)) continue;
      applied.add(keyOf(edge.from, edge.field));
      report(cycle, at);
    }
  }
  if (cut.size === 0) return structs;
  return structs.map((s) => {
    const fields = cut.get(s.decl.name);
    if (fields === undefined) return s;
    return {
      ...s,
      decl: { ...s.decl, fields: s.decl.fields.filter((f) => !fields.has(f.name)) },
      withheld: new Set([...(s.withheld ?? []), ...fields]),
    };
  });
}

function fieldNodeOf(
  name: string,
  field: string,
  collected: ReadonlyMap<string, CollectedStruct>,
  candidates: ReadonlyMap<string, Candidate>,
  seen: Set<string> = new Set(),
): Node | undefined {
  if (seen.has(name)) return undefined;
  seen.add(name);
  const struct = collected.get(name);
  const written = struct?.privateFields?.get(field)?.written ?? field;
  const named = (n: PropertyName | BindingName | undefined): boolean =>
    n !== undefined && (isIdentifier(n) || isPrivateIdentifier(n)) && n.text === written;
  const cls = struct?.classNode;
  if (cls !== undefined) {
    for (const member of cls.members) {
      if (isPropertyDeclaration(member) && named(member.name)) return member;
      if (isConstructorDeclaration(member)) {
        const param = member.parameters.find(
          (p) => p.getModifiers()?.length !== undefined && named(p.name),
        );
        if (param !== undefined) return param;
      }
    }
  }
  const candidate = candidates.get(name);
  const member = candidate?.members.find((m) => isPropertySignatureDeclaration(m) && named(m.name));
  if (member !== undefined) return member;
  for (const base of struct?.bases ?? []) {
    const found = fieldNodeOf(base, field, collected, candidates, seen);
    if (found !== undefined) return found;
  }
  return undefined;
}
