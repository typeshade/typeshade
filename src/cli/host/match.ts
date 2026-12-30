import { isExternFn } from '../../core/ir/host-functions.js';
import { typeKey, type ModuleDecl, type ShaderType } from '../../core/ir/index.js';
import { shownNameOf } from '../../core/ir/shown-name.js';
import type { HostDefinitions } from '../../core/host-definitions.js';
import type { Declaration } from './declarations.js';
import type { Definition } from './exports.js';
import type { ReadHost } from './read-host.js';

export interface Match {
  readonly definitions: HostDefinitions;
  readonly problems: readonly string[];
}

const same = (a: ShaderType, b: ShaderType): boolean => typeKey(a) === typeKey(b);

function implementation(
  m: ModuleDecl,
  declaration: Declaration,
  definition: Definition,
): string | undefined | false {
  if (definition.kind !== declaration.kind) return false;
  const { type } = declaration;
  if (type === undefined) return undefined;
  if (!isExternFn(type)) {
    const found = m.consts.find((c) => shownNameOf(c) === definition.local);
    return found !== undefined && same(found.type, type.type) ? found.name : false;
  }
  const [found, ...more] = m.funcs.filter((f) => shownNameOf(f) === definition.local);
  if (found === undefined || more.length > 0) return false;
  const fits =
    found.params.length === type.params.length &&
    found.params.every((p, i) => p.mode !== 'inout' && same(p.type, type.params[i]!.type)) &&
    same(found.ret, type.ret);
  return fits ? found.name : false;
}

function writing(m: ModuleDecl, definition: Definition): string {
  const written = m.funcs
    .filter((f) => shownNameOf(f) === definition.local)
    .flatMap((f) => f.params)
    .find((p) => p.mode === 'inout');
  return written === undefined
    ? ''
    : ` It writes a part of its parameter "${written.name}": copy the parameter to a let and write that.`;
}

function hiding(
  definition: Definition,
  declaration: Declaration,
  types: ReadonlySet<string>,
): string {
  if (definition.signature !== declaration.signature) return '';
  const own = [...types].filter((name) =>
    new RegExp(String.raw`\b${name}\b`).test(definition.signature),
  );
  return own.length === 0
    ? ''
    : ` The host file declares "${own[0]!}" itself, so it is not the built-in type there.`;
}

export function matchHost(
  host: ReadHost,
  declarations: readonly Declaration[],
  shown: (path: string) => string,
): Match {
  const functions = new Map<string, string>();
  const values = new Map<string, string>();
  const problems: string[] = [];
  for (const declaration of declarations) {
    const definition = host.definitions.exported.get(declaration.name);
    if (definition === undefined) continue;
    const found = implementation(host.module, declaration, definition);
    if (found === false)
      problems.push(
        `${host.label}:${String(definition.line)} does not fit "${declaration.name}" of ` +
          `${shown(declaration.path)}:${String(declaration.line)}. ` +
          `Declared: ${declaration.signature}. Given: ${definition.signature}.` +
          (hiding(definition, declaration, host.definitions.types) ||
            writing(host.module, definition)),
      );
    else if (found !== undefined)
      (declaration.kind === 'function' ? functions : values).set(declaration.name, found);
  }
  return { definitions: { module: host.module, functions, values }, problems };
}
