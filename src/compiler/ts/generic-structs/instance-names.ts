import type { SourceFile, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import { emittedNameOf } from '../declared-name.js';
import { instanceName } from '../generics.js';
import { identityKey } from '../optional/logical-key.js';
import { fileRunTable } from '../source-file/run-state.js';

interface InstanceNames {
  readonly taken: Set<string>;
  readonly given: Map<string, string>;
}

const NAMES = fileRunTable<InstanceNames>();

const declaredStructs = (statements: readonly Statement[]): string[] =>
  statements.flatMap((stmt) => {
    if (isModuleDeclaration(stmt)) {
      const { body } = stmt;
      if (body === undefined) return [];
      if (isModuleBlock(body)) return declaredStructs(body.statements);
      return isModuleDeclaration(body) ? declaredStructs([body]) : [];
    }
    const declares =
      isClassDeclaration(stmt) ||
      isInterfaceDeclaration(stmt) ||
      (isTypeAliasDeclaration(stmt) && isTypeLiteralNode(stmt.type));
    return declares && stmt.name !== undefined ? [emittedNameOf(stmt, stmt.name.text)] : [];
  });

export function structInstanceName(
  sourceFile: SourceFile,
  generic: string,
  args: readonly ShaderType[],
): string {
  let names = NAMES.get(sourceFile);
  if (names === undefined) {
    names = { taken: new Set(declaredStructs(sourceFile.statements)), given: new Map() };
    NAMES.set(sourceFile, names);
  }
  const key = JSON.stringify([generic, ...args.map(identityKey)]);
  const had = names.given.get(key);
  if (had !== undefined) return had;
  const base = instanceName(generic, args);
  let name = base;
  for (let n = 1; names.taken.has(name); n++) name = `${base}_${String(n)}`;
  names.taken.add(name);
  names.given.set(key, name);
  return name;
}
