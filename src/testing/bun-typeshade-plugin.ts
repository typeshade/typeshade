import { plugin as bunPlugin } from 'bun';

const SHADE = /\.shade\.ts(\?.*)?$/;

let made: Promise<ReturnType<typeof import('../vite.js').typeshade>> | undefined;

const transformer = (): NonNullable<typeof made> =>
  (made ??= import('../vite.js').then(({ typeshade }) => {
    const plugin = typeshade();
    plugin.configResolved({ command: 'serve' });
    return plugin;
  }));

bunPlugin({
  name: 'typeshade',
  setup(build) {
    build.onLoad({ filter: SHADE }, async (args) => {
      const code = await Bun.file(args.path.split('?')[0]!).text();
      const out = await (await transformer()).transform(code, args.path);
      return { contents: out?.code ?? code, loader: 'ts' };
    });
  },
});
