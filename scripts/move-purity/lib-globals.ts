import { ts } from '../../src/compiler/ts/api/index.js';

const EMPTY_ROOT = '/lib-globals-empty-root.ts';
let constructors: ReadonlySet<string> | undefined;

function collect(): ReadonlySet<string> {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    noEmit: true,
    types: [],
    skipLibCheck: true,
  };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, ...rest) =>
    name === EMPTY_ROOT
      ? ts.createSourceFile(name, '', options.target!)
      : getSourceFile(name, ...rest);
  const program = ts.createProgram({ rootNames: [EMPTY_ROOT], options, host });
  const checker = program.getTypeChecker();
  const names = new Set<string>();
  for (const file of program.getSourceFiles()) {
    if (!program.isSourceFileDefaultLibrary(file)) continue;
    for (const symbol of checker.getSymbolsInScope(file, ts.SymbolFlags.Value)) {
      const declarations = symbol.declarations ?? [];
      if (!declarations.every((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))) {
        continue;
      }
      if (checker.getTypeOfSymbol(symbol).getConstructSignatures().length > 0) {
        names.add(symbol.name);
      }
    }
  }
  return names;
}

export function isLibConstructor(name: string): boolean {
  constructors ??= collect();
  return constructors.has(name);
}
