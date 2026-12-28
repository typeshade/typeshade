export function localsStartingAtOne(wgsl: string, locals: number): string {
  let n = 0;
  const out = wgsl.replace(/var (_fs\d+): f32;/g, (_, name: string) => {
    n += 1;
    return `var ${name}: f32 = 1.0;`;
  });
  if (n !== locals)
    throw new Error(`the entry declares ${n} scratch locals, and the group holds ${locals}`);
  return out;
}
