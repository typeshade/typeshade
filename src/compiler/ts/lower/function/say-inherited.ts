import ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { structT } from '../../../../core/ir/types.js';
import { buildsCallerClass } from '../../class-names/static-this.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import { keepUses, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { calleeNamesOf } from '../../function-call-graph.js';
import { memberCopyOrigin, type ClassFunction } from '../class-methods/model.js';

interface InheritedSaid {
  readonly cf: ClassFunction;
  readonly said: TsCompilerDiagnostic[];
}

export type SaidFor = (cf: ClassFunction) => TsCompilerDiagnostic[];

export function inheritedSayings(diagnostics: TsCompilerDiagnostic[]): {
  readonly inheritedSaid: readonly InheritedSaid[];
  readonly saidFor: SaidFor;
} {
  const inheritedSaid: InheritedSaid[] = [];
  const saidOf = new Map<ClassFunction, TsCompilerDiagnostic[]>();
  const saidFor = (cf: ClassFunction): TsCompilerDiagnostic[] => {
    if (cf.inherited !== true) return diagnostics;
    let said = saidOf.get(cf);
    if (said === undefined) {
      said = [];
      saidOf.set(cf, said);
      inheritedSaid.push({ cf, said });
    }
    return said;
  };
  return { inheritedSaid, saidFor };
}

export function sayInherited(
  inherited: readonly InheritedSaid[],
  funcs: FuncDecl[],
  classStubs: ReadonlySet<FuncDecl>,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const onlyLowering = (cf: ClassFunction): boolean =>
    (cf.kind !== 'static' || (cf.node !== undefined && buildsCallerClass(cf.node))) &&
    cf.node !== undefined &&
    ts.isClassLike(cf.node.parent) &&
    (cf.node.parent.modifiers?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword) ?? false);
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const copiesAskedBy = new Map<string, string[]>();
  const askersOf = (f: FuncDecl): string[] | undefined => {
    const askers = memberCopyOrigin(f)?.askers;
    if (askers === undefined || askers.size === 0) return undefined;
    const names = [...askers].map((asker) => asker?.name);
    return names.every((name) => name !== undefined && byName.has(name))
      ? (names as string[])
      : undefined;
  };
  for (const f of funcs) {
    for (const asker of askersOf(f) ?? []) {
      copiesAskedBy.set(asker, [...(copiesAskedBy.get(asker) ?? []), f.name]);
    }
  }
  const live = new Set<string>();
  const visit = (names: Iterable<string>): void => {
    for (const name of names) {
      if (live.has(name)) continue;
      live.add(name);
      const f = byName.get(name);
      if (f !== undefined) visit(calleeNamesOf(f.body));
      visit(copiesAskedBy.get(name) ?? []);
    }
  };
  for (const f of funcs) if (!classStubs.has(f) && askersOf(f) === undefined) visit([f.name]);
  const reachedStubs = new Set(
    funcs.filter((f) => live.has(f.name)).map((f) => memberCopyOrigin(f)?.source ?? f),
  );
  const dropped = new Set(
    inherited
      .filter(
        ({ cf, said }) =>
          !onlyLowering(cf) &&
          !live.has(cf.stub.name) &&
          !reachedStubs.has(cf.stub) &&
          said.some((d) => d.category === 'error'),
      )
      .map(({ cf }) => cf.stub.name),
  );
  for (const f of funcs) {
    const source = memberCopyOrigin(f)?.source;
    if (source !== undefined && dropped.has(source.name)) dropped.add(f.name);
  }
  for (let grew = dropped.size > 0; grew;) {
    grew = false;
    for (const f of funcs) {
      if (dropped.has(f.name) || live.has(f.name)) continue;
      if ([...calleeNamesOf(f.body)].some((n) => dropped.has(n))) {
        dropped.add(f.name);
        grew = true;
      }
    }
  }
  for (let i = funcs.length - 1; i >= 0; i--) if (dropped.has(funcs[i]!.name)) funcs.splice(i, 1);
  const key = (d: TsCompilerDiagnostic, message = d.message): string =>
    JSON.stringify([d.fileName, d.start, d.length, d.category, d.code, message]);
  const said = new Set(diagnostics.map((d) => key(d)));
  const fields = new Map<string, { index: number; classes: string[] }>();
  for (const { cf, said: own } of inherited) {
    if (dropped.has(cf.stub.name)) continue;
    for (const d of own) {
      if (said.has(key(d))) continue;
      said.add(key(d));
      const prefix = d.message.match(/^Unknown field "[^"]+" on /)?.[0];
      const name = authorTypeText(structT(cf.struct.decl.name));
      if (
        onlyLowering(cf) &&
        d.code === TS_CODES.UNKNOWN_NAME &&
        prefix !== undefined &&
        d.message.startsWith(`${prefix}${name}.`)
      ) {
        const suffix = d.message.slice(prefix.length + name.length);
        const id = key(d, `${prefix}${suffix}`);
        const group = fields.get(id);
        if (group !== undefined) {
          if (!group.classes.includes(name)) group.classes.push(name);
          const names = group.classes;
          const together =
            names.length === 1
              ? names[0]!
              : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
          const joined = { ...d, message: `${prefix}${together}${suffix}` };
          keepUses(joined, diagnostics[group.index]!);
          diagnostics[group.index] = joined;
          continue;
        }
        fields.set(id, { index: diagnostics.length, classes: [name] });
      }
      diagnostics.push(d);
    }
  }
}
