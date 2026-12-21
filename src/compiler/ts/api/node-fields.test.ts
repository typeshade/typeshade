import { afterAll, describe, expect, it } from 'vitest';
import { ts } from './index.js';

afterAll(() => ts.closeSharedApi());

function classMembers(text: string): readonly ts.ClassElement[] {
  const sourceFile = ts.createSourceFile(
    '/node-fields.ts',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const declaration = sourceFile.statements[0];
  if (declaration === undefined || !ts.isClassDeclaration(declaration))
    throw new Error('expected a class');
  return declaration.members;
}

describe('the 7.1 postfix token', () => {
  it('reads a question token that the old field name hides', () => {
    const [optional, definite, method] = classMembers(
      'class A { x?: number; y!: string; m?(): void }',
    );
    expect((optional as unknown as { questionToken?: unknown }).questionToken).toBeUndefined();
    expect(ts.questionTokenOf(optional!)?.kind).toBe(ts.SyntaxKind.QuestionToken);
    expect(ts.exclamationTokenOf(optional!)).toBeUndefined();
    expect(ts.questionTokenOf(definite!)).toBeUndefined();
    expect(ts.exclamationTokenOf(definite!)?.kind).toBe(ts.SyntaxKind.ExclamationToken);
    expect(ts.questionTokenOf(method!)?.kind).toBe(ts.SyntaxKind.QuestionToken);
  });

  it('reads the question token of a parameter by its own field', () => {
    const sourceFile = ts.createSourceFile('/parameter.ts', 'function f(a?: number) {}');
    const fn = sourceFile.statements[0];
    if (fn === undefined || !ts.isFunctionDeclaration(fn)) throw new Error('expected a function');
    const parameter = fn.parameters[0]!;
    expect(ts.isParameter(parameter)).toBe(true);
    expect(ts.questionTokenOf(parameter)?.kind).toBe(ts.SyntaxKind.QuestionToken);
  });

  it('reads a type parameter default under its 7.1 name', () => {
    const sourceFile = ts.createSourceFile('/default.ts', 'type T<A = number> = A;');
    const alias = sourceFile.statements[0];
    if (alias === undefined || !ts.isTypeAliasDeclaration(alias))
      throw new Error('expected a type alias');
    const parameter = alias.typeParameters![0]!;
    expect((parameter as unknown as { default?: unknown }).default).toBeUndefined();
    expect(ts.typeParameterDefault(parameter)?.getText()).toBe('number');
  });
});

describe('the classic names', () => {
  it('walks children with the free forEachChild', () => {
    const sourceFile = ts.createSourceFile('/walk.ts', 'const a = 1; let b = 2;');
    const kinds: ts.SyntaxKind[] = [];
    ts.forEachChild(sourceFile, (child) => {
      kinds.push(child.kind);
    });
    expect(kinds).toEqual([
      ts.SyntaxKind.VariableStatement,
      ts.SyntaxKind.VariableStatement,
      ts.SyntaxKind.EndOfFile,
    ]);
  });

  it('reads decorators apart from the other modifiers', () => {
    const [member] = classMembers('class A { @d static x = 1 }');
    expect(ts.getDecorators(member!)?.map((d) => d.getText())).toEqual(['@d']);
    expect(ts.getModifiers(member!)?.map((m) => m.kind)).toEqual([ts.SyntaxKind.StaticKeyword]);
  });

  it('sets the text range of a factory node', () => {
    const node = ts.setTextRange(ts.factory.createIdentifier('x'), { pos: 3, end: 4 });
    expect([node.pos, node.end]).toEqual([3, 4]);
    expect(ts.factory.createTrue().kind).toBe(ts.SyntaxKind.TrueKeyword);
  });

  it('flattens a diagnostic message chain', () => {
    const chain = {
      messageText: 'a',
      category: ts.DiagnosticCategory.Error,
      code: 1,
      next: [{ messageText: 'b', category: ts.DiagnosticCategory.Error, code: 2 }],
    };
    expect(ts.flattenDiagnosticMessageText(chain, '\n')).toBe('a\n  b');
  });
});
