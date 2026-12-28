export function takeName(base: string, taken: Set<string>): string {
  let name = base;
  if (taken.has(name)) name = `${name}_e`;
  while (taken.has(name)) name = `${name}e`;
  taken.add(name);
  return name;
}
