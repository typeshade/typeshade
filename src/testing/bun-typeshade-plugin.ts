import { plugin as bunPlugin } from 'bun';
import { typeshade } from '../vite.js';

const SHADE = /\.shade\.ts(\?.*)?$/;
const QUERY = /\?typeshade-(gl|cpu)$/;
const NAMESPACE = 'typeshade-query';

const transformer = typeshade();
transformer.configResolved({ command: 'serve', root: process.cwd() });

bunPlugin({
  name: 'typeshade',
  setup(build) {
    build.onResolve({ filter: QUERY }, (args) => {
      const resolved = transformer.resolveId(args.path, args.importer);
      return resolved === undefined ? undefined : { path: resolved, namespace: NAMESPACE };
    });
    build.onLoad({ filter: /.*/, namespace: NAMESPACE }, async (args) => {
      const code = await transformer.load(args.path);
      const out = await transformer.transform(code ?? '', args.path);
      return { contents: out?.code ?? code ?? '', loader: 'ts' };
    });
    build.onLoad({ filter: SHADE }, async (args) => {
      const code = await Bun.file(args.path.split('?')[0]!).text();
      const out = await transformer.transform(code, args.path);
      return { contents: out?.code ?? code, loader: 'ts' };
    });
  },
});
