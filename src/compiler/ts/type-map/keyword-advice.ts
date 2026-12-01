import ts from 'typescript';

export const KEYWORD_ADVICE: Readonly<Partial<Record<ts.SyntaxKind, string>>> = {
  [ts.SyntaxKind.NumberKeyword]:
    'A number on the GPU has a width. Write f32 for a float, i32 or u32 for an integer.',
  [ts.SyntaxKind.BooleanKeyword]: 'TypeShade spells the boolean "bool".',
  [ts.SyntaxKind.StringKeyword]:
    'A string has no GPU representation: there is nothing for it to be at run time. Text that ' +
    'picks between cases is a key type, a union of string literals such as "a" | "b", whose ' +
    'values the GPU holds as ids.',
  [ts.SyntaxKind.SymbolKeyword]:
    'A symbol is a JS runtime value, and the GPU has no such type. A symbol used only as a ' +
    'brand key is erased, so "f32 & { readonly [k]: \'m\' }" is an f32; a symbol held as a ' +
    'value is not.',
  [ts.SyntaxKind.NullKeyword]:
    'null alone is an absent value and no payload type. Write "T | null" for a value that may be absent: ' +
    'the compiler carries whether the value is there (Rule 7.10).',
  [ts.SyntaxKind.UndefinedKeyword]:
    'undefined alone is the absent value and no type. Write "T | undefined" for a value that ' +
    'may be absent: the compiler carries whether the value is there (Rule 7.10).',
};
