// ═══ Shader DSL — registry generation from a set of discovered modules (X-GIS #1716) ═══
//
// At 20+ programs the hand-written wiring file becomes the bottleneck: a consumer reported
// 762 lines of import → key → emitter → reflection boilerplate, and adding a program means
// editing it in three places. This is the reusable half of the fix.
//
// It is a PURE RENDERER + VALIDATOR, deliberately: no filesystem, no glob, nothing that
// stops the package being browser-safe. The scan belongs to the caller, because the
// discovery convention is the caller's — their directory layout, their export names, their
// id scheme. What everyone would otherwise re-invent (and re-invent slightly differently)
// is the part below: checking the discovered set against the curated one, and rendering a
// deterministic module from it.
//
// The split matters, and scoping this increment is what surfaced why. The obvious dogfood
// was `shader-dsl/examples/index.ts` — 36 hand-maintained imports, exactly this issue's
// problem statement. But the part of that file which is genuinely hand-maintained is not
// the imports; it is the ORDER:
//
//     /** All examples, cartographic first (they belong on a map site), then generic … */
//
// A scan can enumerate modules. It cannot know that cartographic examples lead because the
// site is a map site. That curation is editorial value a generator does not produce — the
// same thing X-GIS #1700 says about the reference page's grouping. So `order` is an INPUT here,
// not an output, and the gate's job is to prove the curated list and the discovered set
// describe the same programs.

/** One discovered module, as the caller's scan found it. */
export interface RegistryEntry {
  /** The stable id: the registry key, and what a pipeline cache or baked artifact names. */
  readonly id: string;
  /** Module specifier to import from, exactly as it should appear in the generated file. */
  readonly importPath: string;
  /** The exported binding to import from `importPath`. */
  readonly exportName: string;
}

/** Options for {@link buildRegistry}. */
export interface BuildRegistryOptions {
  /** The curated id order. When given, it must name every discovered id and no others:
   *  a new module nobody registered, or a registered id whose module was deleted, both make
   *  {@link buildRegistry} throw. Omit to use discovery order. */
  readonly order?: readonly string[] | undefined;
  /** Name of the generated union type. Default `RegistryKey`. */
  readonly typeName?: string | undefined;
  /** Name of the generated id → module record. Default `REGISTRY`. */
  readonly recordName?: string | undefined;
  /** Type annotation for a registry value, e.g. `ShaderExample`. Default `unknown`. */
  readonly valueType?: string | undefined;
  /** Extra import line(s) placed above the generated ones, where `valueType` comes from. */
  readonly imports?: readonly string[] | undefined;
  /** The command that regenerates this file. It is named in the generated file's banner and
   *  in the error message when `order` and the discovered set disagree, so a reader who hits
   *  that failure knows what to run. */
  readonly regenerateWith?: string | undefined;
  /** The emit identity the registry's shader artifacts were produced with; pass the string
   *  returned by {@link emitIdentity}. It is recorded in the generated file's banner, so a
   *  committed registry says which emit configuration wrote it. When two builds produce
   *  different output from the same modules, the first line of the diff then names the
   *  difference. */
  readonly stamp?: string | undefined;
}

/** What {@link buildRegistry} produced. */
export interface BuiltRegistry {
  /** The rendered TypeScript module. */
  readonly source: string;
  /** The ids, in the order they appear in the rendered file. */
  readonly ids: readonly string[];
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Validate a discovered module set against a curated order and render a registry module
 * from it: a union type of the ids, a record from id to module, and the imports feeding it.
 *
 * The function does not touch the filesystem. The caller scans its own directories,
 * builds one {@link RegistryEntry} per module, and writes the returned source to a file.
 *
 * ```ts
 * // `scanExamples` and `CURATED_IDS` are the caller's: a directory walk that returns
 * // RegistryEntry[], and the hand-written id order it must agree with.
 * const { source } = buildRegistry(scanExamples('./examples'), {
 *   order: CURATED_IDS,
 *   valueType: 'ShaderExample',
 *   imports: ["import type { ShaderExample } from './_shared.js'"],
 *   regenerateWith: 'bun scripts/gen-registry.ts > examples/registry.generated.ts',
 * })
 * ```
 *
 * @param entries - every module the caller's scan discovered.
 * @param opts - curated order, naming, and banner details.
 * @returns the rendered source and the ids in file order.
 * @throws when two entries share an id, when an export name is not an identifier, or when
 *   `order` and the discovered set disagree in either direction: a curated id that names no
 *   module, or a module that no curated id names. The error message lists both kinds of
 *   mismatch, and the `regenerateWith` command when one was given.
 */
export function buildRegistry(
  entries: readonly RegistryEntry[],
  opts?: BuildRegistryOptions,
): BuiltRegistry {
  const byId = new Map<string, RegistryEntry>();
  for (const e of entries) {
    if (byId.has(e.id)) throw new Error(`typeshade: buildRegistry duplicate id '${e.id}'`);
    if (!IDENT.test(e.exportName))
      throw new Error(
        `typeshade: buildRegistry export name '${e.exportName}' for '${e.id}' is not an identifier`,
      );
    byId.set(e.id, e);
  }

  let ids: readonly string[] = [...byId.keys()];
  if (opts?.order) {
    const curated = new Set(opts.order);
    const unknown = opts.order.filter((id) => !byId.has(id));
    const unregistered = ids.filter((id) => !curated.has(id));
    if (unknown.length || unregistered.length)
      throw new Error(
        `typeshade: buildRegistry order does not match the discovered modules.` +
          (unknown.length ? `\n  curated but not discovered: ${unknown.join(', ')}` : '') +
          (unregistered.length
            ? `\n  discovered but not curated: ${unregistered.join(', ')}`
            : '') +
          (opts.regenerateWith ? `\n  regenerate with: ${opts.regenerateWith}` : ''),
      );
    ids = opts.order;
  }

  const typeName = opts?.typeName ?? 'RegistryKey';
  const recordName = opts?.recordName ?? 'REGISTRY';
  const valueType = opts?.valueType ?? 'unknown';
  const rows = ids.map((id) => byId.get(id)!);

  const source = [
    `// GENERATED — DO NOT EDIT.`,
    ...(opts?.regenerateWith ? [`// Regenerate with: ${opts.regenerateWith}`] : []),
    ...(opts?.stamp ? [`// Emit identity: ${opts.stamp}`] : []),
    `//`,
    `// The id ORDER is curated, not discovered — see the generator's \`order\` input.`,
    ``,
    ...(opts?.imports ?? []),
    ...rows.map((r) => `import { ${r.exportName} } from '${r.importPath}'`),
    ``,
    `/** Every registry id. */`,
    `export type ${typeName} =`,
    ...ids.map((id) => `  | ${JSON.stringify(id)}`),
    ``,
    `/** Every registered module, keyed by id. */`,
    `export const ${recordName}: Readonly<Record<${typeName}, ${valueType}>> = {`,
    ...rows.map((r) => `  ${JSON.stringify(r.id)}: ${r.exportName},`),
    `}`,
    ``,
  ].join('\n');

  return { source, ids };
}
