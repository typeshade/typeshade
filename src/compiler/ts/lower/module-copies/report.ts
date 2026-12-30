// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isBindingElement,
  isBlock,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isIdentifier,
  isModuleBlock,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { FuncDecl, ModuleVarDecl } from '../../../../core/ir/nodes.js';
import { sourceSpanOf } from '../../../../core/ir/span.js';
import { staticFieldsByVariable } from '../../class-names/static-variables.js';
import { TS_CODES } from '../../codes.js';
import { diagnosticAtSpan, makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { moduleVarSourceName } from '../../module-var-names.js';
import { declarationNamed as declarationSeenAt } from '../../lost-writes/resolve.js';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { heldRefusal } from '../pending-shares.js';
import { ObjectEffects } from './effects.js';
import { type Place } from './place.js';
import {
  StaleReads,
  type CopyOfModule,
  type StaleArgument,
  type WriteSeen,
} from './stale-reads.js';
import { shownParamName } from '../function-signature/pattern-parameter.js';
import { isObjectOrList } from '../../object-type.js';
import { SELF } from '../../receiver-name.js';

const NOT_YET = 'which is not supported yet (change 0142, stage 2)';

interface Declared {
  readonly name: Identifier;
  readonly from: Expression;
  readonly isPart: boolean;
}

function declarationNamed(copy: CopyOfModule, sourceFile: SourceFile): Declared | undefined {
  const span = copy.statement === undefined ? undefined : sourceSpanOf(copy.statement);
  if (span === undefined) return undefined;
  let found: Declared | undefined;
  const visit = (n: Node, from: Expression | undefined): void => {
    if (n.end <= span.start || n.pos >= span.start + span.length) return;
    const value = isVariableDeclaration(n) ? n.initializer : from;
    if (
      (isVariableDeclaration(n) || isBindingElement(n)) &&
      value !== undefined &&
      n.name !== undefined &&
      isIdentifier(n.name) &&
      n.name.getStart(sourceFile) >= span.start &&
      (copy.name === n.name.text || copy.name.startsWith(`${n.name.text}_`))
    ) {
      found ??= { name: n.name, from: value, isPart: isBindingElement(n) };
    }
    n.forEachChild((child) => visit(child, value));
  };
  visit(sourceFile, undefined);
  return found;
}

const isLocalScope = (n: Node): boolean =>
  isCodeSignature(n) ||
  isModuleBlock(n) ||
  isBlock(n) ||
  isForStatement(n) ||
  isForOfStatement(n) ||
  isForInStatement(n);

function canBeNamedAt({ steps }: Place, variable: string, at: Identifier): boolean {
  const [root] = variable.split('.');
  if (variable.includes('#') || steps.includes(undefined) || root === at.text) return false;
  const seen = declarationSeenAt(root!, at);
  return seen === undefined || findAncestor(seen, isLocalScope) === undefined;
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
  const objects = vars.filter((v) => isObjectOrList(v.type));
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
      if (declared === undefined) return;
      const name = declared.name.text;
      if (heldRefusal(diagnostics, name, copy.type)) return;
      const isSole = copy.objects.length === 1;
      const isNameable =
        isSole &&
        !effects.replacements.isReplaced(object.root) &&
        canBeNamedAt(object, variable, declared.name);
      const remedy = isNameable
        ? `Name the variable itself, "const ${name} = ${shownPlace(object)}", or read`
        : 'Read';
      const text = textOf(declared.from, sourceFile);
      const place = shownPlace(object);
      const source = place.startsWith(text)
        ? `"${place}"`
        : `${declared.isPart ? 'a part of ' : ''}the object that "${text}" gives back, which ` +
          `${isSole ? 'is' : 'may be'} "${place}"`;
      const message =
        `"${name}" would name ${source}, and ${writer(write, variable)} before "${name}" ` +
        `is read: one object under two names, ${NOT_YET}. ` +
        `${remedy} what you need from "${name}" before that.`;
      once(makeDiagnostic(sourceFile, declared.name, message, TS_CODES.UNSUPPORTED));
    },
    (f, call, stale, object) => {
      const span = sourceSpanOf(call);
      const isSaid = diagnostics.some(
        (d) => d.code === TS_CODES.REFERENCE_ALIAS && d.start === span?.start,
      );
      if (isSaid) return;
      const callee = effects.byName.get(call.fn)!;
      const shown = shownOf(call.fn);
      const param = shownParamName(callee.params[stale.param]!);
      const variable = written.get(stale.write.place.root as string)!;
      const { name } = callee.params[stale.param]!;
      const mayHoldAnother = callee.body.some(
        (s) => s.s === 'var' && s.init?.op === 'param' && s.init.name === name,
      );
      const remedy =
        mayHoldAnother || effects.replacements.isReplaced(object.root)
          ? `Read the parameter before that.`
          : `Read "${variable}" by its name inside "${shown}" after the write, or read the ` +
            `parameter before it.`;
      const message =
        callee.span !== undefined
          ? `This call hands "${shownPlace(object)}" to "${shown}", which reads ` +
            `${param === SELF ? '"this"' : `its parameter "${param}"`} after ` +
            `${writer(stale.write, variable)} by its name: one object under two names inside ` +
            `"${shown}", ${NOT_YET}. ${remedy}`
          : `"${shown}" walks "${shownPlace(object)}", and the function it is handed writes ` +
            `"${variable}" by its name: one object under two names, ${NOT_YET}. ` +
            (shown.startsWith(`${variable}.`) || shown.startsWith(`${variable}[`)
              ? `Put another "${variable}" in place on a line of its own, before the call or after it.`
              : `Call the method on "${shownPlace(object)}" by its name.`);
      once(
        diagnosticAtSpan(sourceFile, span, fallbackOf(f.name), message, TS_CODES.REFERENCE_ALIAS),
      );
    },
  );
}
