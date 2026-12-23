// Runs a TypeScript script of this repository under Node:
// `node --import ./scripts/node/register.mjs <file>.ts`.
// A script that loads the front end runs here because the native sync transport of
// `typescript/sync` fails under Bun (change 0198, "Bun and the transport").
// Why: Node's own type stripping refuses a parameter property, and Node 26 removed the flag that
// transformed one, so this hook transforms each `.ts` file with esbuild on every Node version.
// The hook also resolves a `.js` specifier to the `.ts` file beside it.
import { transformSync } from 'esbuild';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

process.setSourceMapsEnabled(true);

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
  load(url, context, nextLoad) {
    if (!url.startsWith('file:') || !url.endsWith('.ts') || url.includes('/node_modules/'))
      return nextLoad(url, context);
    const path = fileURLToPath(url);
    const { code } = transformSync(readFileSync(path, 'utf8'), {
      loader: 'ts',
      format: 'esm',
      target: 'node24',
      sourcefile: path,
      sourcemap: 'inline',
      tsconfigRaw: {
        compilerOptions: { useDefineForClassFields: true, verbatimModuleSyntax: true },
      },
    });
    return { format: 'module', source: code, shortCircuit: true };
  },
});
