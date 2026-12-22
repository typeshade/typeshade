import { ScriptTarget } from 'typescript/ast';
import { SignatureKind, SymbolFlags } from 'typescript/sync';
import type { RawCompilerOptions } from 'typescript/sync';
import { withOpenProject } from '../../src/compiler/ts/program/open-project.js';

const EMPTY_ROOT = '/lib-globals-empty-root.ts';
let constructors: ReadonlySet<string> | undefined;

const COMPILER_OPTIONS: RawCompilerOptions = {
  target: ScriptTarget.ES2022,
  noEmit: true,
  types: [],
  skipLibCheck: true,
};

function collect(): ReadonlySet<string> {
  return withOpenProject(
    {
      files: [{ fileName: EMPTY_ROOT, text: '' }],
      compilerOptions: COMPILER_OPTIONS,
      disk: 'read',
    },
    ({ program, checker }) => {
      const root = program.getSourceFile(EMPTY_ROOT);
      if (root === undefined) throw new Error('The empty root file is not part of the program.');
      const isLibrary = (
        path: Parameters<typeof program.getSourceFileMetadataByPath>[0],
      ): boolean => program.getSourceFileMetadataByPath(path)?.isDefaultLibrary === true;
      const names = new Set<string>();
      for (const symbol of checker.getSymbolsInScope(root, SymbolFlags.Value)) {
        if (!symbol.declarations.every((declaration) => isLibrary(declaration.path))) continue;
        const construct = checker.getSignaturesOfType(
          checker.getTypeOfSymbol(symbol),
          SignatureKind.Construct,
        );
        if (construct.length > 0) names.add(symbol.name);
      }
      return names;
    },
  );
}

export function isLibConstructor(name: string): boolean {
  constructors ??= collect();
  return constructors.has(name);
}
