interface HookContext {
  readonly environment?: {
    readonly config?: { readonly consumer?: string; readonly build?: BuildConfig['build'] };
  };
  readonly meta?: { readonly rolldownVersion?: string };
}

export function holdsEveryPart(context: unknown, ssr: boolean): boolean {
  const { environment, meta } = (context ?? {}) as HookContext;
  if (meta?.rolldownVersion !== undefined) return true;
  const consumer = environment?.config?.consumer;
  return consumer === undefined ? ssr : consumer === 'server';
}

interface Output {
  readonly format?: string;
  readonly inlineDynamicImports?: boolean;
}

export interface BuildConfig {
  readonly isWorker?: boolean;
  readonly worker?: { readonly format?: string };
  readonly build?: {
    readonly ssr?: unknown;
    readonly lib?: false | { readonly formats?: readonly string[] };
  };
}

export function configOfEnvironment(
  context: unknown,
  config: BuildConfig | undefined,
): BuildConfig | undefined {
  const build = ((context ?? {}) as HookContext).environment?.config?.build;
  return config === undefined || build === undefined ? config : { ...config, build };
}

export function writesOneFile(output: unknown, config: BuildConfig | undefined): boolean {
  if (config === undefined) return true;
  const outputs = [(output ?? {}) as Output | readonly Output[]].flat();
  const lib = config.isWorker === true || Array.isArray(output) ? undefined : config.build?.lib;
  const own = config.isWorker === true ? [config.worker?.format ?? 'iife'] : [];
  const formats = lib ? (lib.formats ?? ['es', 'umd']) : own;
  return (
    outputs.some((o) => o.inlineDynamicImports === true) ||
    [...formats, ...outputs.map((o) => o.format)].some((f) => f === 'umd' || f === 'iife')
  );
}
