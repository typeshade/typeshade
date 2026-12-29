export const shownNameOf = (f: { readonly name: string }): string =>
  (f as { readonly shownName?: string }).shownName ?? f.name;
