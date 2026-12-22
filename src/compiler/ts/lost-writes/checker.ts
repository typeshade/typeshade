import ts from 'typescript';

export function checkerOf(sourceFile: ts.SourceFile): ts.TypeChecker {
  const root = sourceFile.fileName;
  const host: ts.CompilerHost = {
    getSourceFile: (name) => (name === root ? sourceFile : undefined),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name) => name === root,
    readFile: () => undefined,
  };
  const options = { noLib: true, noResolve: true, allowNonTsExtensions: true };
  return ts.createProgram([root], options, host).getTypeChecker();
}
