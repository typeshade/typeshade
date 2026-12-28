import { gateBrowserSettings } from '../gate-browser.js';
import { withBlankPage } from './browser.js';
import { emitCorpus } from './emit-corpus.js';
import { linkInPage, type Link } from './links-page.js';
import { cell, publish, table } from './report.js';
import type { Args } from './args.js';

const SLOW_MS = 2000;

function launchOptions(): Parameters<typeof withBlankPage>[0] {
  const uncached = ['--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache'];
  const { launch } = gateBrowserSettings(process.env);
  if (process.platform !== 'win32')
    return {
      executablePath: launch.executablePath,
      args: [...launch.args, ...uncached],
    };
  return {
    ...(launch.executablePath === undefined
      ? { channel: 'chromium' }
      : { executablePath: launch.executablePath }),
    args: [
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      ...uncached,
    ],
  };
}

export async function links(args: Args, root: string, scratch: string): Promise<number> {
  const corpus = await emitCorpus(root, scratch, 'links');
  const rows = await withBlankPage(launchOptions(), async (page) => {
    const measured: (Link & { id: string })[] = [];
    for (const { id, vertex, fragment } of corpus.gl)
      measured.push({
        id,
        ...(await page.evaluate(linkInPage, { vertex, fragment })),
      });
    return measured;
  });
  rows.sort((a, b) => b.ms - a.ms);
  const renderer = rows.find((r) => r.renderer !== '')?.renderer;
  if (renderer === undefined) throw new Error('no WebGL2 program was linked');
  const slow = rows.filter((r) => r.ms > SLOW_MS).length;
  publish(
    args,
    [
      '## WebGL2 link time',
      `Renderer: ${renderer}${renderer.includes('D3D11') ? '' : ' (not Direct3D 11: these times are no FXC cost)'}`,
      `${String(rows.length)} programs, ${String(slow)} above ${String(SLOW_MS / 1000)} s.`,
      table(
        ['program', 'link ms', 'note'],
        rows.map((r) => [
          cell(r.id),
          r.ms.toFixed(0),
          r.error === undefined ? (r.ms > SLOW_MS ? 'above 2 s' : '') : cell(r.error),
        ]),
      ),
    ].join('\n\n'),
    { renderer, rows },
  );
  return rows.some((r) => r.error !== undefined) ? 1 : 0;
}
