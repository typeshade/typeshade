import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { externFnsOf } from '../../../core/ir/host-functions.js';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

type Kind = 'function' | 'global' | 'symbol';

function kindOf(m: ModuleDecl, names: readonly string[]): Kind {
  const functions = new Set(externFnsOf(m).map((f) => f.name));
  const count = names.filter((n) => functions.has(n)).length;
  return count === names.length ? 'function' : count === 0 ? 'global' : 'symbol';
}

export const runtimeBuildRefusal = (m: ModuleDecl, names: readonly string[]): string =>
  `The module needs ${listed(names)}, which the host's shader text supplies. A build for ` +
  `typeshade/runtime with a host ${kindOf(m, names)} is not supported yet: join the text of ` +
  `emitGlslFragment() or compile() with yours in the build.`;
