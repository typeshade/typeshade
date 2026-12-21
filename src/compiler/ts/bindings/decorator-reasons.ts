export const BINDING_SLOT_REASON =
  "is WGSL's attribute, and is not applied: reflect() reports the group and slot each " +
  'binding gets. Remove it, and read the slot from reflect() on the host.';

export const GROUP_DECORATOR_REASON =
  "is WGSL's attribute, and is not applied: write the group as a type, " +
  '"declare const obj: group<1, uniform<Obj>>". reflect() reports the group and slot each ' +
  'binding gets.';
