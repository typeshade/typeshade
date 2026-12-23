export interface LinkFs {
  lstatSync(
    path: string,
    options: { throwIfNoEntry: false },
  ): { isSymbolicLink(): boolean } | undefined;
}

export const isSymbolicLink = (fs: LinkFs, path: string): boolean =>
  fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;

export const linkedViewRefusal = (view: string): string =>
  `${view} is a symbolic link, and a host view is not written through one. Remove the link, then write the view again.`;
