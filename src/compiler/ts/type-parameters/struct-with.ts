import ts from 'typescript';
import { nameAt } from '../abstract-const/name-at.js';
import { sameFile, writtenName } from '../written-context.js';

type Struct = ts.ClassDeclaration | ts.InterfaceDeclaration;

const HIDDEN = ts.ModifierFlags.Static | ts.ModifierFlags.Private | ts.ModifierFlags.Protected;

const isStruct = (n: ts.Node): n is Struct =>
  ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n);

const isShown = (n: ts.Declaration): boolean => (ts.getCombinedModifierFlags(n) & HIDDEN) === 0;

function membersOf(struct: Struct): Set<string> {
  const out = new Set<string>();
  for (const m of struct.members) {
    if (m.name !== undefined && isShown(m)) out.add(m.name.getText());
    if (!ts.isConstructorDeclaration(m)) continue;
    for (const p of m.parameters)
      if (ts.isParameterPropertyDeclaration(p, m) && isShown(p)) out.add(p.name.getText());
  }
  return out;
}

export function structWith(members: ReadonlySet<string>, at: ts.Node): string | undefined {
  const { statements } = at.getSourceFile();
  const found = statements.filter((st): st is Struct => {
    if (!isStruct(st) || st.typeParameters !== undefined || st.name === undefined) return false;
    if (!sameFile(st.name, at)) return false;
    const own = membersOf(st);
    return [...members].every((m) => own.has(m));
  });
  const [only, second] = found;
  if (only?.name === undefined || second !== undefined) return undefined;
  return nameAt(only.name.text, at, 'type') === only ? writtenName(only.name) : undefined;
}
