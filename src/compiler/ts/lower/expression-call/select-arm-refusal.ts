import type { ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';

const HANDLE_KINDS: ReadonlySet<string> = new Set([
  'texture',
  'storage-texture',
  'depth-texture',
  'sampler',
  'sampler-comparison',
]);

const holdsRuntimeSizedArray = (
  type: ShaderType,
  scope: LoweringScope,
  seen: ReadonlySet<string>,
): boolean => {
  if (type.kind === 'array') {
    return (
      (type.size === undefined && type.sizeOverride === undefined) ||
      holdsRuntimeSizedArray(type.elem, scope, seen)
    );
  }
  if (type.kind !== 'struct' || seen.has(type.name)) return false;
  const next = new Set(seen).add(type.name);
  return (
    scope
      .structByName(type.name)
      ?.fields.some((f) => holdsRuntimeSizedArray(f.type, scope, next)) ?? false
  );
};

// Why: select lowers to an `if` over a function-scope `var`, and Tint (Chromium 1243, 2026-12-08)
// refuses that `var` for these types: "function-scope 'var' must have a constructible type" for a
// texture or a sampler, "runtime-sized arrays cannot be used in the <function> address space" for a
// runtime-sized array or a struct that holds one. It takes a matrix, a fixed array and a vector.
export function selectArmRefusal(
  type: ShaderType,
  scope: LoweringScope,
  subject = 'select',
): string | undefined {
  const shown = authorTypeText(type);
  const head = `${subject} cannot take ${shown} arms: `;
  if (HANDLE_KINDS.has(type.kind)) {
    return (
      `${head}a resource handle is not a value, and no variable can hold one. ` +
      'Read each resource where it is used, and select between the results.'
    );
  }
  if (!holdsRuntimeSizedArray(type, scope, new Set())) return undefined;
  if (type.kind === 'array' && type.size === undefined && type.sizeOverride === undefined) {
    return (
      `${head}a runtime-sized array has no size to copy, and no variable can hold one. ` +
      'Select between the elements you read.'
    );
  }
  return (
    `${head}${shown} holds a runtime-sized array, which has no size to copy, and no variable ` +
    'can hold it. Select between the values you read from it.'
  );
}
