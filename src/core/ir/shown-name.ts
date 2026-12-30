export const shownNameOf = (f: { readonly name: string }): string =>
  (f as { readonly shownName?: string }).shownName ?? f.name;

export const renamedDecl = <T extends { readonly name: string }>(decl: T, name: string): T => {
  const { shownName: _shown, ...rest } = decl as T & { shownName?: string };
  const shown = shownNameOf(decl);
  return { ...rest, name, ...(shown === name ? {} : { shownName: shown }) } as unknown as T;
};
