// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import { isIdentifier, isVariableDeclaration } from 'typescript/ast/is';
import type { FuncDecl, ModuleVarDecl } from '../../../../core/ir/nodes.js';
import { sourceSpanOf } from '../../../../core/ir/span.js';
import { staticFieldsByVariable } from '../../class-names/static-variables.js';
import { TS_CODES, type TsCode } from '../../codes.js';
import { diagnosticAtSpan, makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { moduleVarSourceName } from '../../module-var-names.js';
import { heldRefusal } from '../pending-shares.js';
import { ObjectEffects } from './effects.js';
import { isObject, type Place } from './place.js';
import {
  StaleReads,
  type CopyOfModule,
  type StaleArgument,
  type WriteSeen,
} from './stale-reads.js';

const NOT_YET = 'which is not supported yet (change 0142, stage 2)';

function declarationNamed(
  copy: CopyOfModule,
  sourceFile: SourceFile,
): VariableDeclaration | undefined {
  const span = copy.statement === undefined ? undefined : sourceSpanOf(copy.statement);
  if (span === undefined) return undefined;
  let found: VariableDeclaration | undefined;
  const visit = (n: Node): void => {
    if (n.end <= span.start || n.pos >= span.start + span.length) return;
    if (
      isVariableDeclaration(n) &&
      isIdentifier(n.name) &&
      n.name.getStart(sourceFile) >= span.start &&
      (copy.name === n.name.text || copy.name.startsWith(`${n.name.text}_`))
    ) {
      found ??= n;
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

const textOf = (e: Expression, sourceFile: SourceFile): string =>
  e.getText(sourceFile).replace(/\s+/g, ' ');

export function checkModuleCopies(
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  shownOf: (fn: string) => string,
  fallbackOf: (fn: string) => Node | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const objects = vars.filter((v) => isObject(v.type));
  if (objects.length === 0) return;
  const statics = staticFieldsByVariable(sourceFile);
  const written = new Map(
    objects.map((v) => [v.name, statics.get(v.name) ?? moduleVarSourceName(v)]),
  );
  const effects = new ObjectEffects(funcs, new Set(written.keys()));
  const shownPlace = ({ root, steps }: Place): string =>
    steps.reduce<string>(
      (text, s) => (typeof s === 'string' ? `${text}.${s}` : `${text}[${s ?? '…'}]`),
      written.get(root as string)!,
    );
  const staleArguments = new Map<string, readonly StaleArgument[]>();
  const nothing = (): void => {};
  const readAll = (
    onStaleCopy: (f: FuncDecl, copy: CopyOfModule, write: WriteSeen) => void,
    onStaleCall: (
      f: FuncDecl,
      ...stale: Parameters<ConstructorParameters<typeof StaleReads>[4]>
    ) => void,
  ): number => {
    let found = 0;
    for (const f of funcs) {
      const reads = new StaleReads(
        f,
        effects,
        (fn) => staleArguments.get(fn) ?? [],
        (copy, write) => onStaleCopy(f, copy, write),
        (...stale) => onStaleCall(f, ...stale),
      );
      staleArguments.set(f.name, [...reads.arguments.values()]);
      found += reads.arguments.size;
    }
    return found;
  };
  let known = -1;
  for (let found = 0; found > known;) {
    known = found;
    found = readAll(nothing, nothing);
  }
  const said = new Set<string>();
  const once = (d: TsCompilerDiagnostic): void => {
    const key = `${d.start}:${d.code}`;
    if (said.has(key)) return;
    said.add(key);
    diagnostics.push(d);
  };
  const writer = (write: WriteSeen, variable: string): string =>
    write.by === undefined
      ? `"${variable}" is written`
      : `"${shownOf(write.by)}" writes "${variable}"`;
  readAll(
    (_, copy, write) => {
      const declared = declarationNamed(copy, sourceFile);
      const object = copy.objects.find((o) => o.root === write.place.root)!;
      const variable = written.get(write.place.root as string)!;
      if (declared?.initializer === undefined) return;
      const name = (declared.name as { readonly text?: string }).text!;
      if (heldRefusal(diagnostics, name, copy.type)) return;
      const isSole = copy.objects.length === 1;
      const remedy = isSole
        ? `Name the variable itself, "const ${name} = ${shownPlace(object)}", or read`
        : 'Read';
      const message =
        `"${name}" would name the object that "${textOf(declared.initializer, sourceFile)}" gives ` +
        `back, which ${isSole ? 'is' : 'may be'} "${shownPlace(object)}", and ${writer(write, variable)} before "${name}" ` +
        `is read: one object under two names, ${NOT_YET}. ` +
        `${remedy} what you need from "${name}" before that.`;
      once(makeDiagnostic(sourceFile, declared.name, message, TS_CODES.UNSUPPORTED));
    },
    (f, call, stale, object) => {
      const callee = effects.byName.get(call.fn)!;
      const shown = shownOf(call.fn);
      const param = callee.params[stale.param]!.name;
      const variable = written.get(stale.write.place.root as string)!;
      const code: TsCode = TS_CODES.REFERENCE_ALIAS;
      const receiver = param === 'self_';
      once(
        diagnosticAtSpan(
          sourceFile,
          sourceSpanOf(call),
          fallbackOf(f.name),
          `This call hands "${shownPlace(object)}" to "${shown}", which reads ` +
            `${receiver ? '"this"' : `its parameter "${param}"`} after ` +
            `${writer(stale.write, variable)} by its name: one object under two names inside ` +
            `"${shown}", ${NOT_YET}. Read "${variable}" by its name inside "${shown}" after the ` +
            `write, or read the parameter before it.`,
          code,
        ),
      );
    },
  );
}
