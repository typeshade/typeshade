// Runs a TypeScript script of this repository under Node:
// `node --experimental-transform-types --disable-warning=ExperimentalWarning --import ./scripts/node/register.mjs <file>.ts`.
// A script that loads the front end runs here because the native sync transport of
// `typescript/sync` fails under Bun (change 0198, "Bun and the transport").
// Node strips the types itself. This hook only resolves a `.js` specifier to the `.ts` file beside it.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.endsWith('.js') &&
      /^\.{1,2}\//.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const js = new URL(specifier, context.parentURL);
      const ts = new URL(`${js.href.slice(0, -3)}.ts`);
      if (!existsSync(fileURLToPath(js)) && existsSync(fileURLToPath(ts)))
        return nextResolve(ts.href, context);
    }
    return nextResolve(specifier, context);
  },
});
