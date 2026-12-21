import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { reflectModule } from './module.js';

const SOURCE =
  '"use typeshade"\n@fragment export function fs(): vec4 { console.log("x"); return vec4(1., 0., 0., 1.) }\n';

describe('a reflect option that is present with the value undefined reads as absent', () => {
  const { module } = compile(SOURCE);

  it('console: undefined gives the reflection of no options', () => {
    expect(reflectModule(module, { console: undefined })).toEqual(reflectModule(module, undefined));
  });

  it('a console of gpu changes the reflection, so the option is read', () => {
    expect(reflectModule(module, { console: 'gpu' })).not.toEqual(reflectModule(module, undefined));
  });
});
