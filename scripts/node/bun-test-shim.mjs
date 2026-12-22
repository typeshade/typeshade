// Lets `node --test` run a test file written for `bun test`: `--import ./scripts/node/bun-test-shim.mjs`
// resolves `bun:test` to `bun-test.mjs` beside this file. The Node leg of `scripts/run-tests.ts`
// (`NODE` of `scripts/test-groups.ts`) uses it for the tests whose point is the native transport of
// `typescript/sync`, which fails under Bun (change 0198, "Bun and the transport").
import { registerHooks } from 'node:module';

const BUN_TEST = new URL('./bun-test.mjs', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'bun:test') return { url: BUN_TEST, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
