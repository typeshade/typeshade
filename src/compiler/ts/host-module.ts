import type { ConsoleLog } from '../../core/console.js';
import { generateModuleJs } from '../../core/cpu-codegen.js';
import { HOST_BUILTINS } from '../../core/cpu-codegen-host-runtime.js';
import type { HostType } from '../../core/host-values.js';
import { jsonLiteral, objectKey } from '../../core/js-object-text.js';
import { isMadeParam, madeOf } from '../../core/kernel-made-face.js';
import { type Pack } from '../../core/manifest.js';
import { hostContentReads } from './host-content-access.js';
import type { HostFaceOptions } from './host-face/contracts.js';
import { splitForms, type FormPart } from './host-face/cpu-split.js';
import { holdsCpuTier } from './host-face/tiers.js';
import type { HostFill } from './host-face/param-fill.js';
import { type ClassExport, type FaceExport, type MemberCall } from './host-face-contracts.js';
import { compactExport, compactPack, compactText } from './compact-shader-text.js';
import { cpuModuleText } from './host-module-cpu.js';
import { glLoaderLines, glModuleText, jsonWithGlsl, splitGlsl } from './host-module-gl.js';
import { REASON, baseClass, exportIdentifier, header, isRefused } from './host-face-shared.js';

function holdsStructs(t: HostType): boolean {
  if (t.k === 'arr') return t.e.k === 'struct';
  if (t.k === 'struct') return t.f.some(([, ft]) => holdsStructs(ft));
  if (t.k === 'rec') return holdsStructs(t.e);
  return false;
}

const RT = '__ts_rt';

const MOD = '__ts_m';

export interface ModuleExtras {
  readonly log?: ConsoleLog | undefined;
  readonly glModule?: string | undefined;
  readonly glScope?: string | undefined;
  readonly compact?: boolean | undefined;
  readonly cpu?: boolean | undefined;
  readonly cpuModule?: string | undefined;
  readonly cpuNames?: ReadonlySet<string> | undefined;
}

export function moduleExtras(
  options: HostFaceOptions,
  log: ConsoleLog | undefined,
  cpuNames?: ReadonlySet<string>,
): ModuleExtras {
  return {
    log,
    glModule: options.glModule,
    glScope: options.origin ?? options.fileName,
    compact: options.compact === true && options.ir !== true,
    cpu: holdsCpuTier(options.tiers),
    cpuModule: options.cpuModule,
    cpuNames,
  };
}

const LIBM_TABLE_USE = /\$\.L\b|\$\.B\[("(?:[^"\\]|\\.)*")\]/g;

function runtimeOf(gen: FormPart, cpu: boolean | undefined): string {
  if (cpu !== false) return 'createCodegenRuntime';
  for (const m of `${gen.decls.join('\n')}\n${gen.fns.join('\n')}`.matchAll(LIBM_TABLE_USE))
    if (m[1] === undefined || !HOST_BUILTINS.has(JSON.parse(m[1]) as string))
      return 'createCodegenRuntime';
  return 'createHostRuntime';
}

export function moduleText(
  stem: string,
  readable: readonly FaceExport[],
  gen: ReturnType<typeof generateModuleJs>,
  runtime: string,
  plainWgsl: string,
  plainWgslInteger: string | undefined,
  plainPack: Pack,
  contentReads: ReturnType<typeof hostContentReads>,
  { log, glModule, glScope, compact, cpu, cpuModule, cpuNames }: ModuleExtras = {},
): { readonly code: string; readonly gl?: string; readonly cpu?: string } {
  const unsplit = compact === true ? readable.map(compactExport) : readable;
  const wgsl = compact === true ? compactText(plainWgsl) : plainWgsl;
  const wgslInteger =
    compact === true && plainWgslInteger !== undefined
      ? compactText(plainWgslInteger)
      : plainWgslInteger;
  const pack = compact === true ? compactPack(plainPack) : plainPack;
  const split = glModule === undefined ? undefined : splitGlsl(unsplit, glScope ?? stem);
  const lazy = split !== undefined && split.texts.size > 0;
  const exports = lazy ? split.exports : unsplit;
  const q = (s: string): string => JSON.stringify(s);
  const consts = exports.filter((e) => e.kind === 'const');
  const constTable = consts
    .map((e) => `${objectKey(e.const)}: ${gen.constIds.get(e.const)}`)
    .join(', ');
  const hasPrivates = gen.fns.some((f) => f.startsWith('"$initPrivates"'));
  const specializes = pack.overrides.length !== 0 && exports.some((e) => e.kind === 'compute');
  const splitCpu = cpuModule !== undefined && cpuNames !== undefined && cpuNames.size > 0;
  const form = splitCpu
    ? splitForms(
        gen,
        cpuNames,
        consts.map((e) => gen.constIds.get(e.const)!),
      )
    : undefined;
  const hostForm = form?.host ?? gen;
  const classes = exports.filter((e): e is FaceExport & { kind: 'class' } => e.kind === 'class');
  const outOf = classes.length > 0 ? 'fromShaderIn' : 'fromShader';
  const protos = classes.length > 0 ? ', __ts_P' : '';
  const out: string[] = [
    header(stem),
    `import * as ${RT} from ${q(runtime)};`,
    ...(specializes
      ? ['function __ts_cpu(__ts_overrides) {', 'return (function ($) {']
      : [`const ${MOD} = /*#__PURE__*/ (function ($) {`]),
    ...hostForm.decls,
    `$.F = {\n${hostForm.fns.join(',\n')}\n};`,
    `return { F: $.F, C: { ${constTable} }, $: $${splitCpu ? `, load: ${RT}.cpuForm($, () => import(${q(cpuModule)}))` : ''}${specializes ? ', specialize: __ts_cpu' : ''} };`,
    `})(/*#__PURE__*/ ${RT}.${runtimeOf(hostForm, splitCpu ? false : cpu)}({ consoleSink: ${RT}.hostConsole${specializes ? ', overrides: __ts_overrides' : ''} }));`,
    ...(specializes ? ['}', `const ${MOD} = /*#__PURE__*/ __ts_cpu();`] : []),
    `export default ${jsonLiteral(pack)};`,
    ...(lazy ? glLoaderLines(glModule!) : []),
  ];
  if (exports.some((e) => e.kind === 'compute' || e.kind === 'fragment')) {
    out.push(`const __ts_wgsl = ${q(wgsl)};`);
    if (wgslInteger !== undefined) out.push(`const __ts_wgsl_integer = ${q(wgslInteger)};`);
  }
  const texts =
    wgslInteger === undefined
      ? 'wgsl: __ts_wgsl'
      : 'wgsl: __ts_wgsl, wgslInteger: __ts_wgsl_integer';
  if (log !== undefined) out.push(`const __ts_console = ${jsonLiteral(log)};`);
  let t = 0;
  const bound: string[] = [];
  const bind = (name: string): string => {
    const id = `__ts_x${bound.length}`;
    bound.push(`${id} as ${exportIdentifier(name)}`);
    return id;
  };
  const callable = (name: string, params: readonly string[], body: readonly string[]): string[] => [
    `const ${bind(name)} = { ${q(name)}(${params.join(', ')}) {`,
    ...body.map((line) => `  ${line}`),
    `} }[${q(name)}];`,
  ];
  const needs = pack.requires?.map((r) => r.name);
  for (const e of exports) {
    if (needs !== undefined && (e.kind === 'compute' || e.kind === 'fragment')) {
      const [params, given] =
        e.kind === 'compute' ? [['bindings'], ', bindings'] : [['target', 'bindings'], ''];
      const refused = `${RT}.refuseHostCall(${q(stem)}, ${JSON.stringify(needs)}${given})`;
      out.push(...callable(e.name, params, [`return ${refused};`]));
      continue;
    }
    switch (e.kind) {
      case 'function': {
        const types = e.params.map((p) => {
          const id = `__ts_t${t++}`;
          out.push(`const ${id} = ${jsonLiteral(p.type)};`);
          return id;
        });
        const ret = `__ts_t${t++}`;
        out.push(`const ${ret} = ${jsonLiteral(e.result)};`);
        const ps = e.params.map((_, i) => `__ts_p${i}`);
        const defaulted = new Map(e.fill?.optional.map((o) => [o.name, o.decl.name]));
        const args = e.params.map((p, i) => {
          const given = `${RT}.toShader(${q(e.name)}, ${q(p.name)}, ${types[i]}, ${ps[i]})`;
          const fn = defaulted.get(p.name);
          return fn === undefined
            ? given
            : `${ps[i]} === undefined ? ${MOD}.F[${q(fn)}]() : ${given}`;
        });
        const held = hasPrivates ? args.map((_, i) => `__ts_a${i}`) : args;
        out.push(
          ...callable(e.name, ps, [
            e.fill === undefined
              ? `if (arguments.length !== ${ps.length}) ${RT}.arity(${q(e.name)}, ${ps.length}, arguments.length);`
              : arityLine(e.name, ps.length, e.fill, e.params),
            ...(hasPrivates && args.length > 0
              ? [`const ${args.map((a, i) => `${held[i]} = ${a}`).join(', ')};`]
              : []),
            ...(hasPrivates ? [`${MOD}.F.$initPrivates();`] : []),
            `return ${RT}.${outOf}(${ret}, ${MOD}.F[${q(e.fn)}](${held.join(', ')})${protos});`,
          ]),
        );
        break;
      }
      case 'const':
        out.push(
          `const ${bind(e.name)} = /*#__PURE__*/ ${RT}.constantOf(${jsonLiteral(e.type)}, ${MOD}.C[${q(e.const)}]);`,
        );
        break;
      case 'enum': {
        const fwd = e.members.map(([n, v]) => `${objectKey(n)}: ${v}`);
        const back = e.members.map(([n, v]) => `${q(String(v))}: ${q(n)}`);
        out.push(`const ${bind(e.name)} = Object.freeze({ ${[...fwd, ...back].join(', ')} });`);
        break;
      }
      case 'struct':
      case 'class':
      case 'shape':
      case 'resource':
        break;
      case 'compute': {
        const id = `__ts_e${t++}`;
        const reads = `__ts_reads${t}`;
        out.push(
          `const ${id} = { ...${jsonLiteral(e.entry)}, ${texts}${e.entry.console === true ? ', log: __ts_console' : ''} };`,
          `const ${reads} = ${JSON.stringify([...contentReads.get(e.entry.fn)!.bindings])};`,
          ...callable(
            e.name,
            ['bindings', 'workgroups', 'options = undefined'],
            [
              `return ${RT}.callCompute(${MOD}, ${id}, arguments.length, bindings, workgroups, options, ${reads}, ${RT}.siteWantedFor(${id}.bindings, bindings) ? new Error() : undefined);`,
            ],
          ),
        );
        break;
      }
      case 'kernel': {
        const id = `__ts_e${t++}`;
        const reads = `__ts_reads${t}`;
        const made = madeOf(e.face);
        const ps = e.face.params
          .filter((p) => !isMadeParam(made, p.name))
          .map((_, i) => `__ts_p${i}`);
        const structs = holdsStructs(e.face.result) || made?.struct !== undefined;
        const members = [
          ...(structs && classes.length > 0 ? ['P: () => __ts_P'] : []),
          ...(structs ? [`structResults: ${RT}.structResults`] : []),
        ];
        const face =
          members.length > 0
            ? `{ ...${jsonWithGlsl(e.face)}, ${members.join(', ')} }`
            : jsonWithGlsl(e.face);
        const visible = e.face.params.filter((p) => !isMadeParam(made, p.name));
        const filled = new Map(e.fill?.optional.map((o) => [o.name, o.decl.name]));
        const given = visible.map((p, i) => {
          const fn = filled.get(p.name);
          return fn === undefined || p.k !== 'value'
            ? ps[i]!
            : `${ps[i]} === undefined ? ${RT}.fromShader(${jsonLiteral(p.type)}, ${MOD}.F[${q(fn)}]()) : ${ps[i]}`;
        });
        out.push(
          `const ${id} = ${face};`,
          `const ${reads} = ${JSON.stringify([...contentReads.get(e.face.fn)!.params])};`,
          ...callable(e.name, ps, [
            ...(e.fill === undefined ? [] : [arityLine(e.name, ps.length, e.fill, visible)]),
            `return ${RT}.${made === undefined ? 'callKernel' : 'callMadeKernel'}(${MOD}, ${id}, ${e.fill === undefined ? 'arguments.length' : ps.length}, [${given.join(', ')}], ${reads}, ${RT}.siteWanted(${made === undefined ? `${id}.params` : 'undefined'}, [${ps.join(', ')}]) ? new Error() : undefined);`,
          ]),
        );
        break;
      }
      case 'fragment': {
        const id = `__ts_e${t++}`;
        const reads = `__ts_reads${t}`;
        out.push(
          `const ${id} = { ...${jsonWithGlsl(e.entry)}, ${texts}${e.entry.console === true ? ', log: __ts_console' : ''} };`,
          `const ${reads} = ${JSON.stringify([...contentReads.get(e.entry.fn)!.bindings])};`,
          ...callable(
            e.name,
            ['target', 'bindings'],
            [
              `return ${RT}.callDraw(${MOD}, ${id}, arguments.length, target, bindings, ${reads}, new Error());`,
            ],
          ),
        );
        break;
      }
      case 'never':
        if (e.typeOnly) break;
        out.push(
          `const ${bind(e.name)} = /*#__PURE__*/ ${RT}.notCallable(${q(e.name)}, ${q(e.reason)});`,
        );
        break;
    }
  }
  const classIds = new Map<string, string>();
  if (classes.length > 0) out.push(...classModule(classes, exports, bind, classIds));
  for (const e of exports)
    if (e.kind === 'resource')
      out.push(
        `const ${bind(e.name)} = ${RT}.exportedBinding(${q(e.name)}, ${q(stem)}, ${classIds.get(e.cls)}${e.length !== undefined ? `, ${String(e.length)}` : ''});`,
      );
  if (bound.length > 0) out.push(`export { ${bound.join(', ')} };`);
  return {
    code: `${out.join('\n')}\n`,
    ...(lazy ? { gl: glModuleText(split.texts) } : {}),
    ...(form !== undefined ? { cpu: cpuModuleText(stem, runtime, form.cpu) } : {}),
  };
}

function arityLine(
  name: string,
  total: number,
  fill: HostFill,
  params: readonly { readonly name: string }[],
): string {
  const gaps = fill.gaps.map((g) => [g, params.findIndex((p) => p.name === g)]);
  return `if (arguments.length < ${total - fill.optional.length} || arguments.length > ${total}) ${RT}.arityRange(${JSON.stringify(name)}, ${total - fill.optional.length}, ${total}, arguments.length, ${JSON.stringify(gaps)});`;
}

function classModule(
  classes: readonly ClassExport[],
  exports: readonly FaceExport[],
  bind: (name: string) => string,
  idOf: Map<string, string>,
): string[] {
  const q = (s: string): string => JSON.stringify(s);
  const out: string[] = ['const __ts_skip = {};'];
  const ids = new Map<ClassExport, string>();
  let n = 0;
  const spec = (fields: readonly string[]): string => {
    const id = `__ts_c${n++}`;
    out.push(`const ${id} = { ${fields.join(', ')} };`);
    return id;
  };
  const refusal = (name: string, reason: string): string => {
    const id = `__ts_c${n++}`;
    out.push(`const ${id} = /*#__PURE__*/ ${RT}.notCallable(${q(name)}, ${q(reason)});`);
    return id;
  };
  const call = (call: MemberCall, shown: string, object: string | undefined): string =>
    spec([
      `n: ${q(shown)}`,
      `fn: ${q(call.fn)}`,
      `p: ${JSON.stringify(call.params.map((p) => [p.name, p.type]))}`,
      `r: ${jsonLiteral(call.result)}`,
      ...(object !== undefined ? [`o: ${object}`] : []),
      ...(call.writes ? ['w: 1'] : []),
      ...(call.self ? ['s: 1'] : []),
    ]);
  const run = (id: string, self: string, args: string): string =>
    `${RT}.callMember(${MOD}, __ts_P, ${id}, ${self}, ${args})`;
  const bases = new Set(classes.map((e) => baseClass(e, exports)).filter((b) => b !== undefined));
  const emit = (e: ClassExport): void => {
    if (ids.has(e)) return;
    const base = baseClass(e, exports);
    if (base !== undefined) emit(base);
    const object = `__ts_o${ids.size}`;
    out.push(`const ${object} = ${jsonLiteral(e.type)};`);
    const body: string[] = [];
    const head = [
      ...(base !== undefined ? ['super(__ts_skip);'] : []),
      ...(bases.has(e) ? ['if (arguments[0] === __ts_skip) return;'] : []),
    ];
    const ctor = e.ctor;
    const built =
      ctor === undefined
        ? `${refusal(`new ${e.name}`, REASON.abstract)}();`
        : 'reason' in ctor
          ? `${refusal(`new ${e.name}`, ctor.reason)}();`
          : 'zero' in ctor
            ? `${run(spec([`n: ${q(`new ${e.name}`)}`, 'p: []', `o: ${object}`, 'c: 1', `z: ${jsonLiteral(ctor.zero)}`]), 'this', 'arguments')};`
            : `${run(spec([`n: ${q(`new ${e.name}`)}`, `fn: ${q(ctor.fn)}`, `p: ${JSON.stringify(ctor.params.map((p) => [p.name, p.type]))}`, `o: ${object}`, 'c: 1']), 'this', 'arguments')};`;
    body.push(`constructor() { ${[...head, built].join(' ')} }`);
    for (const m of e.members) {
      if (e.abstract && !m.static && !isRefused(m)) continue;
      const lead = m.static ? 'static ' : '';
      const self = m.static ? 'undefined' : 'this';
      const shown = `${e.name}.${m.name}`;
      const object_ = m.static ? undefined : object;
      if (m.kind === 'method') {
        const id =
          'reason' in m.call ? refusal(shown, m.call.reason) : call(m.call, shown, object_);
        body.push(
          'reason' in m.call
            ? `${lead}${q(m.name)}() { return ${id}(); }`
            : `${lead}${q(m.name)}() { return ${run(id, self, 'arguments')}; }`,
        );
        continue;
      }
      if (m.reason !== undefined) {
        const id = refusal(shown, m.reason);
        body.push(`${lead}get ${q(m.name)}() { return ${id}(); }`);
        body.push(`${lead}set ${q(m.name)}(__ts_v) { ${id}(); }`);
        continue;
      }
      if (m.get !== undefined)
        body.push(
          `${lead}get ${q(m.name)}() { return ${run(call(m.get, shown, object_), self, '[]')}; }`,
        );
      if (m.set !== undefined)
        body.push(
          `${lead}set ${q(m.name)}(__ts_v) { ${run(call(m.set, shown, object_), self, '[__ts_v]')}; }`,
        );
    }
    body.push(`static [Symbol.for("typeshade.layout")] = ${jsonLiteral(e.layouts)};`);
    const id = bind(e.name);
    ids.set(e, id);
    idOf.set(e.name, id);
    out.push(
      `const ${id} = { ${objectKey(e.name)}: class${base !== undefined ? ` extends ${ids.get(base)}` : ''} {`,
      ...body.map((line) => `  ${line}`),
      `} }[${q(e.name)}];`,
    );
  };
  for (const e of classes) emit(e);
  const concrete = classes.filter((e) => !e.abstract);
  out.push(
    `const __ts_P = new Map([${concrete.map((e) => `[${q(e.type.s)}, ${ids.get(e)}.prototype]`).join(', ')}]);`,
  );
  return out;
}
