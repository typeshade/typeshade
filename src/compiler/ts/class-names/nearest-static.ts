// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { LoweringScope } from '../context.js';
import { classHolding, staticBodies } from './static-chain.js';
import { emittedClassName, namedClassesOf } from './static-fields.js';
import { nearestIn, nearestStatic, type FoundStatic } from './static-member.js';

type OwnedStatic = FoundStatic & { readonly owner: string };

function nearestAsWritten(
  owner: string,
  written: string,
  sourceFile: SourceFile,
): OwnedStatic | undefined {
  const cls = namedClassesOf(sourceFile).find((c) => c.emitted === owner)?.cls;
  if (cls === undefined) return undefined;
  const bodies = staticBodies(cls);
  const found = nearestIn(bodies, written);
  const holder = found && classHolding(bodies, found.body);
  const name = holder && emittedClassName(holder);
  return found && name !== undefined ? { ...found, owner: name } : undefined;
}

export function nearestStaticOf(
  owner: string,
  written: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): OwnedStatic | undefined {
  const structs = scope.classOrigins();
  if (!structs.some((s) => s.decl.name === owner)) {
    return nearestAsWritten(owner, written, sourceFile);
  }
  const chain = [owner, ...scope.ancestorsOf(owner)].flatMap(
    (name) => structs.find((s) => s.decl.name === name) ?? [],
  );
  const found = nearestStatic(chain, written);
  return found && { ...found, owner: found.struct.decl.name };
}
