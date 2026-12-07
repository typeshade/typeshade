export const INTERPOLATE_PLACE = 'The interpolate option belongs on a location<…> field:';
export const INVARIANT_PLACE = 'The invariant option belongs on builtin<"position">:';
export const INVARIANT_SENTENCE =
  `${INVARIANT_PLACE} it is WGSL's promise that this position is computed the same way in ` +
  `two pipelines, and no other output has that meaning.`;
export const INTERPOLATE_ON_BUILTIN_RESULT =
  'The interpolate option belongs on a location<…> value: it says how a VARYING is ' +
  'interpolated, and a builtin<…> carries its own rule.';
export const BLEND_SRC_ON_BUILTIN =
  "The blend_src option belongs on a location<…> field of a fragment entry's output: it picks " +
  'one source of a dual-source blend, and a builtin<…> has no source to pick.';
