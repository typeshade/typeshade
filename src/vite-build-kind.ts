interface HookContext {
  readonly environment?: { readonly config?: { readonly consumer?: string } };
  readonly meta?: { readonly rolldownVersion?: string };
}

export function holdsEveryPart(context: unknown, ssr: boolean): boolean {
  const { environment, meta } = (context ?? {}) as HookContext;
  if (meta?.rolldownVersion !== undefined) return true;
  const consumer = environment?.config?.consumer;
  return consumer === undefined ? ssr : consumer === 'server';
}
