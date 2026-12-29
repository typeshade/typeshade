// Implements: Rule 8.8, Rule 8.23, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { FunctionLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import { isForOfStatement, isIdentifier, isVariableDeclarationList } from 'typescript/ast/is';
import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { scopedNamesOf } from '../../../core/ir/scoped-names.js';
import { sourceSpanOf } from '../../../core/ir/span.js';
import { diagnosticAtSpan, makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { writtenName } from '../written-context.js';
import { isObjectType } from '../new-object.js';
import type { Declared } from '../object-reference/origins.js';
import { objectWrites } from '../object-reference/written.js';
import { authoredParamName } from './authored-param-name.js';
import { effectsOnObjects, followObject, type ReachedWrite } from './object-flow.js';
import { isCodeSignature } from '../syntax/code-signature.js';
import { SELF } from '../receiver-name.js';

type Var = Stmt & { readonly s: 'var' };

interface Source {
  readonly name: string;
  readonly declared: Declared;
  readonly scope: Node;
}

const KERNEL =
  `the host's object is not written back after the call yet (change 0142, stage 2). Write into ` +
  `an array<T> parameter, or return a new value.`;
const COPY =
  `the write would change a copy, and the caller's object would keep its value. This form is ` +
  `not supported yet (change 0142, stage 2). Write the field through the parameter's own name, ` +
  `or return the new value.`;

export function refuseLostObjectWrites(
  funcs: readonly FuncDecl[],
  nodeOf: (fn: string) => Node | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (diagnostics.some((d) => d.category === 'error')) return;
  let effects: ReturnType<typeof effectsOnObjects> | undefined;
  const reached = (f: FuncDecl, names: readonly string[], begin?: Stmt): readonly ReachedWrite[] =>
    followObject(f, names, (effects ??= effectsOnObjects(funcs)), begin).writes;

  for (const f of funcs) {
    const node = nodeOf(f.name);
    for (const p of f.params) {
      const hosts = f.kernel === true;
      if (!isObjectType(p.type) || (hosts ? false : p.mode === 'inout' || f.stage !== undefined))
        continue;
      const id = parameterNamed(node, authoredParamName(p))?.declared?.name;
      const authored = id && isIdentifier(id) ? writtenName(id) : authoredParamName(p);
      const local = scopedNamesOf(f)?.find((n) => n.param && n.source === authored)?.ir;
      const writes = reached(f, [p.name, local ?? p.name]);
      if (writes.length === 0) continue;
      const source = parameterNamed(node, authoredParamName(p));
      const whole = source === undefined ? undefined : reassignment(source, writes, sourceFile);
      if (whole !== undefined) {
        diagnostics.push(whole);
        continue;
      }
      const shown = p.name === SELF ? 'this' : authoredParamName(p);
      const message = hosts
        ? `Cannot write through parameter "${shown}" of a kernel function: ${KERNEL}`
        : `Cannot write through parameter "${shown}": ${COPY}`;
      const said = new Set<number | undefined>();
      for (const { at, statement } of writes) {
        const span = sourceSpanOf(at) ?? sourceSpanOf(statement);
        if (said.has(span?.start)) continue;
        said.add(span?.start);
        diagnostics.push(diagnosticAtSpan(sourceFile, span, node, message, TS_CODES.ASSIGN_TARGET));
      }
    }
    for (const element of elementCopies(f.body)) {
      const writes = reached(f, [element.name], element);
      const source = writes.length === 0 ? undefined : loopNameOf(element, sourceFile);
      const whole = source === undefined ? undefined : reassignment(source, writes, sourceFile);
      if (whole !== undefined) diagnostics.push(whole);
    }
  }
}

function parameterNamed(node: Node | undefined, name: string): Source | undefined {
  if (node === undefined || !isCodeSignature(node)) return undefined;
  const { body } = node as FunctionLikeDeclaration;
  const declared = node.parameters.find((q) => isIdentifier(q.name) && q.name.text === name);
  return declared === undefined || body === undefined ? undefined : { name, declared, scope: body };
}

function* elementCopies(body: readonly Stmt[]): Generator<Var> {
  for (const st of body) {
    if (st.s === 'if') {
      for (const arm of st.arms) yield* elementCopies(arm.body);
      yield* elementCopies(st.elseBody ?? []);
    } else if (st.s === 'switch') {
      for (const c of st.cases) yield* elementCopies(c.body);
      yield* elementCopies(st.defaultBody ?? []);
    } else if (st.s === 'for') {
      const [first] = st.body;
      if (
        first?.s === 'var' &&
        isObjectType(first.type) &&
        first.init?.op === 'index' &&
        first.init.idx.op === 'varref' &&
        first.init.idx.name === st.counted?.name
      )
        yield first;
      yield* elementCopies(st.body);
    }
  }
}

function loopNameOf(element: Var, sourceFile: SourceFile): Source | undefined {
  const start = sourceSpanOf(element)?.start;
  const find = (n: Node): Source | undefined => {
    if (isForOfStatement(n) && isVariableDeclarationList(n.initializer)) {
      const [declared] = n.initializer.declarations;
      if (n.initializer.getStart(sourceFile) === start && declared && isIdentifier(declared.name))
        return { name: declared.name.text, declared, scope: n.statement };
    }
    return n.forEachChild(find);
  };
  return start === undefined ? undefined : find(sourceFile);
}

function reassignment(
  { name, declared, scope }: Source,
  writes: readonly ReachedWrite[],
  sourceFile: SourceFile,
): TsCompilerDiagnostic | undefined {
  const { wholeAt } = objectWrites(name, declared, scope, sourceFile);
  if (wholeAt.length === 0) return undefined;
  const first = Math.min(
    ...writes.map(({ at, statement }) => (sourceSpanOf(at) ?? sourceSpanOf(statement))?.start ?? 0),
  );
  const after = wholeAt.find((w) => w.getStart(sourceFile) > first);
  return makeDiagnostic(
    sourceFile,
    after ?? wholeAt[0]!,
    after !== undefined
      ? `"${name}" is assigned another object here, after a write to the object it named until ` +
          `now. A name that stops naming the caller's object part of the way through is not ` +
          `supported yet (change 0142, stage 2). Declare a local for the other object.`
      : `"${name}" is assigned another object here, and a later write may still reach the object ` +
          `it named until now. A name that names one object on one path and another object on ` +
          `another is not supported yet (change 0142, stage 2). Declare a local for the other ` +
          `object.`,
    TS_CODES.UNSUPPORTED,
  );
}
