import type { Identifier, Node, Statement } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isExportDeclaration,
  isExpressionWithTypeArguments,
  isHeritageClause,
  isImportDeclaration,
  isPropertyAccessExpression,
  isQualifiedName,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SyntaxKind } from 'typescript/ast';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  isArraySize,
  readsConstantLength,
  sizeThatNames,
  symbolRead,
  type ArraySizes,
} from './array-sizes.js';
import { diagnosticInFile } from './host-diagnostic.js';
import { identifiersIn, isUse } from './identifiers.js';
import type { LinkSymbols } from './link-symbols.js';
import { writtenKeyOf } from '../patterns/by-parts.js';
import { isBindingKey, patternsOver, takersFrom } from './patterns-over.js';
import { isModuleAlias } from './module-syntax.js';
import type { PlainUses } from './plain-uses.js';
import { attributeRefusesAlone, readsValue, typeOnlyRefusal } from './type-only.js';
import type { ProgramFile, SilencedUse, Unit } from './types.js';
import type { NameSpace, Units } from './units.js';

export interface Use {
  readonly id: Identifier;
  readonly span?: Node;
  readonly unit: Unit;
  readonly name: string;
  readonly key?: string;
}

export interface UnresolvedSize {
  readonly file: ProgramFile;
  readonly id: Identifier;
}

export interface TypeOnlyRead {
  readonly file: ProgramFile;
  readonly id: Identifier;
  readonly at: Unit | undefined;
  readonly refusal: TsCompilerDiagnostic;
}

export interface UseTable {
  readonly typeOnlyReads: readonly TypeOnlyRead[];
  readonly written: ReadonlySet<string>;
  readonly globalsOf: ReadonlyMap<Statement, ReadonlyMap<string, Identifier[]>>;
  readonly usesOf: ReadonlyMap<ProgramFile, readonly Use[]>;
  readonly unresolvedSizes: readonly UnresolvedSize[];
  readonly unread: ReadonlyMap<ProgramFile, readonly Identifier[]>;
  readonly byParts: ReadonlySet<string>;
}

export interface UseInputs {
  readonly files: readonly ProgramFile[];
  readonly symbols: LinkSymbols;
  readonly units: Units;
  readonly sizes: ArraySizes;
  readonly importsTypeOnly: (symbol: Symbol) => boolean;
  readonly dead: ReadonlySet<Symbol>;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly silenced: SilencedUse[];
  readonly plain: PlainUses;
}

function spaceOf(name: Node): NameSpace {
  const at = name.parent;
  if (isTypeReferenceNode(at)) return 'type';
  if (!isExpressionWithTypeArguments(at) || !isHeritageClause(at.parent)) return 'value';
  const { parent: clause } = at;
  const isBaseClass =
    clause.token === SyntaxKind.ExtendsKeyword && isClassLikeDeclaration(clause.parent);
  return isBaseClass ? 'value' : 'type';
}

export function silenceUse(
  silenced: SilencedUse[],
  file: ProgramFile,
  id: Identifier,
  only?: Pick<SilencedUse, 'nameOnly'>,
): void {
  const start = id.getStart(file.sf);
  silenced.push({ file: file.name, start, end: id.getEnd(), name: id.text, ...only });
}

export function collectUses(inputs: UseInputs): UseTable {
  const { files, symbols, units, sizes, dead, diagnostics, silenced, plain } = inputs;
  const typeOnlyReads: TypeOnlyRead[] = [];
  const written = new Set<string>();
  const globalsOf = new Map<Statement, Map<string, Identifier[]>>();
  const usesOf = new Map<ProgramFile, Use[]>();
  const unresolvedSizes: UnresolvedSize[] = [];
  const unread = new Map<ProgramFile, Identifier[]>();
  const byParts = new Set<string>();
  const silence = (f: ProgramFile, id: Identifier): void => silenceUse(silenced, f, id);
  for (const f of files) {
    const uses: Use[] = [];
    usesOf.set(f, uses);
    for (const stmt of f.sf.statements) {
      if (
        isImportDeclaration(stmt) ||
        (isExportDeclaration(stmt) && stmt.moduleSpecifier !== undefined) ||
        isModuleAlias(stmt)
      ) {
        continue;
      }
      const from = units.unitOfStatement.get(stmt);
      const g = new Map<string, Identifier[]>();
      globalsOf.set(stmt, g);
      for (const id of identifiersIn(stmt)) {
        written.add(id.text);
        const taken = isBindingKey(id) ? symbols.memberTaken(id) : undefined;
        for (const u of taken ? units.unitsOf(taken) : []) from?.refs.add(u);
        if (!isUse(id)) continue;
        const p = id.parent;
        if (isArraySize(id)) {
          if (plain.use(f, id, symbols.valueAt(id), true)) continue;
          const size = sizes.sizeValueOf(id);
          if (size === 'refused') {
            silence(f, id);
            continue;
          }
          const named = symbolRead(symbols, id);
          const target = named && symbols.resolveAlias(named);
          for (const u of target ? units.unitsOf(target) : []) from?.refs.add(u);
          if (size === 'local') continue;
          if (size !== undefined) {
            uses.push({ id, unit: size.unit, name: size.name });
            continue;
          }
          unresolvedSizes.push({ file: f, id });
          continue;
        }
        let symbol = symbolRead(symbols, id);
        if (plain.use(f, id, symbol, false)) continue;
        if (symbol === undefined) {
          const list = g.get(id.text) ?? [];
          list.push(id);
          g.set(id.text, list);
          continue;
        }
        if ((symbol.flags & SymbolFlags.Alias) !== 0) {
          if (dead.has(symbol)) {
            silence(f, id);
            continue;
          }
          const target = symbols.resolveAlias(symbol);
          if (target === undefined) {
            silence(f, id);
            continue;
          }
          const isValue = readsValue(id) || readsConstantLength(symbols, id);
          if (isValue && inputs.importsTypeOnly(symbol)) {
            const named = isPropertyAccessExpression(p) && symbols.isModule(target) ? p.name : id;
            const read = named === id ? target : symbols.symbolAt(named);
            const top = read && units.topNameOf(symbols.resolveAlias(read) ?? read);
            if (!attributeRefusesAlone(id, top)) {
              const refusal = typeOnlyRefusal(f, id, symbols.declarationsOf(symbol)[0]);
              typeOnlyReads.push({ file: f, id, at: from, refusal });
            }
          }
          symbol = target;
        }
        if (symbols.isModule(symbol)) {
          const member =
            isPropertyAccessExpression(p) && p.expression === id
              ? p.name
              : isQualifiedName(p) && p.left === id
                ? p.right
                : undefined;
          const topOf = (found: Symbol | undefined) => {
            const target = found && symbols.resolveAlias(found);
            return target && units.topNameOf(target, spaceOf(p));
          };
          const takers = member === undefined ? takersFrom(id) : undefined;
          const taken = takers?.map(({ key }) => ({
            key,
            top: topOf(symbols.memberNamed(symbol!, key)),
          }));
          if (taken !== undefined && taken.every((t) => t.top !== undefined)) {
            byParts.add(writtenKeyOf(f.name, patternsOver(id)!.decl));
            if (taken.length === 0) unread.set(f, [...(unread.get(f) ?? []), id]);
            for (const { key, top } of taken) {
              uses.push({ id, span: id, unit: top!.unit, name: top!.name, key });
              from?.refs.add(top!.unit);
            }
            continue;
          }
          const top =
            member &&
            (topOf(symbols.symbolAt(member)) ??
              (sizeThatNames(id) && topOf(symbols.memberNamed(symbol, member.text))));
          if (member === undefined || top === undefined) {
            diagnostics.push(
              diagnosticInFile(
                f,
                member === undefined ? id : p,
                `"${id.text}" is a module namespace, read one name at a time ` +
                  `(${id.text}.name). It is not a value.`,
                TS_CODES.IMPORT,
              ),
            );
            silence(f, id);
            continue;
          }
          uses.push({ id, span: p, unit: top.unit, name: top.name });
          from?.refs.add(top.unit);
          continue;
        }
        const top = units.topNameOf(symbol, spaceOf(id));
        if (sizeThatNames(id) !== undefined)
          for (const u of units.unitsOf(symbol)) from?.refs.add(u);
        if (top !== undefined) {
          uses.push({ id, unit: top.unit, name: top.name });
          from?.refs.add(top.unit);
          continue;
        }
        for (const u of units.unitsOf(symbol)) from?.refs.add(u);
      }
    }
  }
  return { written, globalsOf, usesOf, unresolvedSizes, typeOnlyReads, unread, byParts };
}
