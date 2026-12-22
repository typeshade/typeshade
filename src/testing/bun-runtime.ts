export interface LoadArguments {
  readonly path: string;
}

export interface PluginBuilder {
  onLoad(
    options: { readonly filter: RegExp },
    handler: (args: LoadArguments) => Promise<{ contents: string; loader: 'ts' }>,
  ): void;
}

interface BunRuntime {
  readonly plugin: (options: {
    readonly name: string;
    readonly setup: (build: PluginBuilder) => void;
  }) => void;
  readonly file: (path: string) => { text(): Promise<string> };
  readonly TOML: { parse(text: string): unknown };
}

export const bun = (globalThis as unknown as { Bun: BunRuntime }).Bun;
