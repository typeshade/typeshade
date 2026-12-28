import { fuseSlot } from './fuse-scope.js';
import { isResource } from './host-record.js';
import { hostTextRefusal } from './host-refusal.js';

export function refuseHostCall(
  file: string,
  names: readonly string[],
  bindings?: unknown,
): Promise<never> {
  const refused = hostTextRefusal(file, names);
  const onResource =
    typeof bindings === 'object' && bindings !== null && Object.values(bindings).some(isResource);
  if (fuseSlot.active !== undefined || onResource) throw refused;
  return Promise.reject(refused);
}
