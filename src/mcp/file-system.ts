export interface McpPaths {
  readonly sep: string;
  resolve(base: string, path: string): string;
  relative(from: string, to: string): string;
  join(directory: string, name: string): string;
  isAbsolute(path: string): boolean;
}

export interface McpEntry {
  readonly name: string;
  readonly kind: 'file' | 'directory' | undefined;
}

export interface McpFileSystem {
  readonly paths: McpPaths;
  realPath(path: string): string;
  kind(path: string): 'file' | 'directory' | undefined;
  readFile(path: string): string | undefined;
  list(directory: string): readonly McpEntry[];
  hash(text: string): string;
}
