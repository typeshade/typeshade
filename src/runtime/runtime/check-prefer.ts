export function checkPrefer(prefer: unknown): asserts prefer is readonly ('webgpu' | 'webgl2')[] {
  if (!Array.isArray(prefer) || prefer.length === 0)
    throw new TypeError('createRuntime(): prefer takes a non-empty list of tiers.');
  for (const t of prefer)
    if (t !== 'webgpu' && t !== 'webgl2')
      throw new TypeError(
        `createRuntime(): "${String(t)}" is not a tier of the program runtime; its tiers are webgpu and webgl2.`,
      );
  if (new Set(prefer).size !== prefer.length)
    throw new TypeError('createRuntime(): prefer names a tier twice.');
}
