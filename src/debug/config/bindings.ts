import type { CpuValue } from '../../core/cpu-runtime.js';
import type { FuncDecl, ModuleDecl, StructDecl } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { typeKey } from '../../core/ir/types.js';
import { nameTable } from '../../core/name-table.js';
import { coerceValue, isUnsized, shapeError, zeroValueOf } from '../../core/debug/value.js';

/** The module's bindings by declared name, checked against their declared types.
 *
 *  An omitted binding reads as the zero of its type. A runtime-sized array has no zero, since
 *  its length is the host's buffer, so omitting one is an error naming it rather than an empty
 *  array whose every read would be `undefined`. A texture or sampler binding cannot be
 *  supplied at all: a CPU run has no texture memory, and `docs/debugging.md` §4.4 specifies
 *  the shapes for when the language surface grows them.
 *
 *  **Only what `entry` reaches is judged.** A module is a compilation unit, not a run: a
 *  fullscreen vertex entry in a file that also declares a sampled texture never touches that
 *  texture, and refusing to debug it would be refusing over a fact about a sibling. So the
 *  unsupported-type and no-zero problems are raised for a binding the entry or one of its
 *  transitive callees actually reads, and a binding it does not read is left out of the
 *  result entirely. `startDebugSession` has always run such an entry; this is the layer above
 *  catching up with it.
 *
 *  Exported from `typeshade/debug`.
 *
 *  @param m - the module whose bindings are being filled.
 *  @param given - the values, by declared name.
 *  @param structs - the module's struct declarations.
 *  @param problems - collected rather than thrown, as in {@link resolveInvocation}.
 *  @param entry - the entry being debugged, so only the bindings it reaches are judged. Omit
 *    to judge every binding the module declares, which is what a caller with no entry in hand
 *    wants.
 *  @returns a value for every binding the entry reaches.
 */
export function resolveBindings(
  m: ModuleDecl,
  given: Readonly<Record<string, CpuValue>>,
  structs: ReadonlyMap<string, StructDecl>,
  problems: string[],
  entry?: FuncDecl,
): Record<string, CpuValue> {
  const declared = new Map(m.bindings.map((b) => [b.name, b.type]));
  const reached = entry ? bindingsReachedBy(m, entry, new Set(declared.keys())) : undefined;
  for (const name of Object.keys(given)) {
    if (!Object.hasOwn(given, name)) continue;
    if (!declared.has(name)) {
      const list = [...declared.keys()].sort().join(', ');
      problems.push(
        `"${name}" is not a binding this module declares; it declares ${list || 'none'}`,
      );
    }
  }
  const out = nameTable<CpuValue>();
  for (const [name, type] of declared) {
    if (reached && !reached.has(name)) continue;
    if (
      type.kind === 'texture' ||
      type.kind === 'sampler' ||
      type.kind === 'depth-texture' ||
      type.kind === 'sampler-comparison'
    ) {
      problems.push(
        `binding "${name}" is a ${typeKey(type)}, which a CPU run cannot supply: texture and ` +
          'sampler values are unsupported in this milestone (docs/debugging.md §4.4)',
      );
      continue;
    }
    const value = Object.hasOwn(given, name) ? given[name] : undefined;
    if (value === undefined) {
      if (isUnsized(type)) {
        problems.push(
          `binding "${name}" is ${typeKey(type)}, whose length only the host's buffer knows, ` +
            'so it has no zero to stand in; supply a value for it',
        );
        continue;
      }
      out[name] = zeroValueOf(type, structs);
      continue;
    }
    const bad = shapeError(value, type, structs);
    if (bad) problems.push(`binding "${name}": ${bad}`);
    else out[name] = coerceValue(value, type, structs);
  }
  return out;
}

function bindingsReachedBy(
  m: ModuleDecl,
  entry: FuncDecl,
  names: ReadonlySet<string>,
): Set<string> {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const hit = new Set<string>();
  const seen = new Set<string>();
  const walk = (fn: FuncDecl): void => {
    if (seen.has(fn.name)) return;
    seen.add(fn.name);
    for (const stmt of fn.body) {
      eachStmtExpr(stmt, (e) => {
        eachExpr(e, (x) => {
          if ((x.op === 'varref' || x.op === 'param') && names.has(x.name)) hit.add(x.name);
          if (x.op === 'call') {
            const callee = x.declRef ?? byName.get(x.fn);
            if (callee) walk(callee);
          }
        });
      });
    }
  };
  walk(entry);
  return hit;
}
