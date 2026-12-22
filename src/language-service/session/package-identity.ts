import type { PackageId } from 'typescript/sync';
import { packageOf, type ReadDocument } from '../../compiler/ts/specifier.js';

export function packageIdOf(
  resolvedUri: string,
  readManifest: ReadDocument,
): PackageId | undefined {
  const pkg = packageOf(resolvedUri, readManifest);
  if (pkg === undefined || pkg.version === undefined) return undefined;
  return { name: pkg.name, subModuleName: pkg.path, version: pkg.version, peerDependencies: '' };
}
