import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { boolT, type ShaderType } from '../ir/types.js';
import { stageOf } from '../ir/index.js';
import { UnsupportedFeatureError } from '../backend.js';
import { checkUnsupported } from '../check-message.js';
import { collectCheckSites, type CheckSite } from '../check-sites.js';
import { reachFrom } from './stage-bindings.js';
import { DEFAULT_STORAGE_BUFFERS_PER_STAGE } from './console-buffer.js';
import { ERROR_NAMES, ERROR_SITE_LIMIT } from './error-record/names.js';
import {
  failingFunctions,
  hasCheck,
  rewriteChecks,
  stopAfterFailures,
} from './error-record/rewrite.js';

export { ERROR_NAMES } from './error-record/names.js';

export interface ErrorRecord {
  readonly group: 0;
  readonly binding: number;
  readonly sites: readonly CheckSite[];
}

export interface ErrorRecordResult {
  readonly module: ModuleDecl;
  readonly record?: ErrorRecord;
}

const notYet = (why: string): UnsupportedFeatureError =>
  new UnsupportedFeatureError(`A run-time check ${why} is not supported yet (change 0161).`);

export function errorRecord(m: ModuleDecl): ErrorRecordResult {
  if (!m.funcs.some((f) => hasCheck(f.body))) return { module: m };
  const sites = collectCheckSites(m.funcs);
  if (sites.length > ERROR_SITE_LIMIT) throw notYet('in a program of more than 16777215 sites');
  const taken = [
    ...m.bindings.map((b) => b.name),
    ...m.structs.map((s) => s.name),
    ...m.funcs.map((f) => f.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...m.consts.map((c) => c.name),
  ].find((n) => (Object.values(ERROR_NAMES) as string[]).includes(n));
  if (taken !== undefined)
    throw notYet(`in a module that declares "${taken}", a name the record takes`);
  const failing = failingFunctions(m.funcs);
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const reaching = m.funcs.filter(
    (f) => stageOf(f) !== undefined && [...reachFrom(m, [f]).fns].some((g) => failing.has(g)),
  );
  for (const e of reaching) {
    if (stageOf(e) === 'vertex') throw notYet(`in the vertex entry "${e.name}"`);
    const bound = m.bindings.filter(
      (b) => b.space === 'storage' && reachFrom(m, [e]).bindings.has(b.name),
    ).length;
    if (bound >= DEFAULT_STORAGE_BUFFERS_PER_STAGE)
      throw notYet(
        `in "${e.name}" (it binds ${bound} storage buffers, the default limit of a stage)`,
      );
  }
  const entryNames = new Set(reaching.map((f) => f.name));
  const funcs = m.funcs.map((f): FuncDecl => {
    const body = entryNames.has(f.name) ? stopAfterFailures(f, failing, structs) : f.body;
    return { ...f, body: rewriteChecks(body) };
  });
  const group0 = m.bindings.filter((b) => b.group === 0);
  const binding = group0.length === 0 ? 0 : Math.max(...group0.map((b) => b.binding)) + 1;
  const wordT: ShaderType = { kind: 'atomic', elem: 'u32' };
  const module: ModuleDecl = {
    ...m,
    structs: [...m.structs, { name: ERROR_NAMES.struct, fields: [{ name: 'word', type: wordT }] }],
    bindings: [
      ...m.bindings,
      {
        group: 0,
        binding,
        name: ERROR_NAMES.binding,
        space: 'storage',
        access: 'read_write',
        type: { kind: 'struct', name: ERROR_NAMES.struct },
      },
    ],
    vars: [...(m.vars ?? []), { name: ERROR_NAMES.stop, space: 'private', type: boolT }],
    funcs,
  };
  return { module, record: { group: 0, binding, sites } };
}

export function refuseChecks(m: ModuleDecl, target: string): ModuleDecl {
  if (!m.funcs.some((f) => hasCheck(f.body))) return m;
  const failing = failingFunctions(m.funcs);
  const reached = m.funcs.some(
    (f) => stageOf(f) !== undefined && [...reachFrom(m, [f]).fns].some((g) => failing.has(g)),
  );
  if (reached) throw checkUnsupported(target);
  return m;
}
