import { describe, expect, it } from 'bun:test';
import { packageIdOf } from './package-identity.js';

const manifest = (version?: string): string => JSON.stringify({ name: 'lib', version });
const files: Record<string, string> = {
  '/p/a/node_modules/lib/package.json': manifest('1.0.0'),
  '/p/b/node_modules/lib/package.json': manifest('1.0.0'),
  '/p/c/node_modules/lib/package.json': manifest('2.0.0'),
  '/p/d/node_modules/lib/package.json': manifest(),
};
const read = (uri: string): string | undefined => files[uri];

describe('the package id of a resolved file', () => {
  it('names the package, the version and the file inside the package', () => {
    expect(packageIdOf('/p/a/node_modules/lib/x.ts', read)).toEqual({
      name: 'lib',
      subModuleName: 'x.ts',
      version: '1.0.0',
      peerDependencies: '',
    });
  });

  it('is one value for two copies of one package version', () => {
    expect(packageIdOf('/p/b/node_modules/lib/x.ts', read)).toEqual(
      packageIdOf('/p/a/node_modules/lib/x.ts', read),
    );
  });

  it('differs for another version and for another file of the package', () => {
    const first = packageIdOf('/p/a/node_modules/lib/x.ts', read);
    expect(packageIdOf('/p/c/node_modules/lib/x.ts', read)).not.toEqual(first);
    expect(packageIdOf('/p/a/node_modules/lib/y.ts', read)).not.toEqual(first);
  });

  it('is absent for a file outside node_modules and for a package with no version', () => {
    expect(packageIdOf('/p/a/main.ts', read)).toBeUndefined();
    expect(packageIdOf('/p/d/node_modules/lib/x.ts', read)).toBeUndefined();
  });
});
