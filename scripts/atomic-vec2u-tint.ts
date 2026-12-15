// The measurement of Rule 13.3 for change 0194: what Tint says of the WGSL that `compile()` writes
// for an `atomic<vec2u>`, and of each program that the front end refuses on Tint's behalf. Needs a
// browser with the WebGPU feature `atomic-vec2u-min-max` (set TYPESHADE_CHROMIUM). A device
// without the feature gets "not run" and exit code 0: Tint then refuses the extension itself.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright';
import { compile } from '../src/compiler/ts/compile.js';
import { gateBrowserSettings } from './gate-browser.js';

const KEYS = 'declare const vis: storage<array<atomic<vec2u>>, "read_write">;\n';
const compute = (body: string, declarations = KEYS): string =>
  `"use typeshade";\n${declarations}@compute([64])\nexport function main(g: builtin<"global_invocation_id">): void {\n${body}\n}\n`;

export const ACCEPTED: Readonly<Record<string, string>> = {
  'atomicStoreMax on an element': compute('  atomicStoreMax(vis[g.x % 64], vec2u(g.x, g.x * 7));'),
  'atomicStoreMin on an element': compute('  atomicStoreMin(vis[g.x % 64], vec2u(g.x, g.x * 7));'),
  'a struct field and a bare binding': compute(
    '  atomicStoreMax(k.best, vec2u(1, 2));\n  atomicStoreMin(one, vec2u(3, 4));',
    'class Keys { best: atomic<vec2u>; }\ndeclare const k: storage<Keys, "read_write">;\ndeclare const one: storage<atomic<vec2u>, "read_write">;\n',
  ),
  'a neighbour: atomicAdd on an atomic<u32>': compute(
    '  atomicAdd(b[0], 1);',
    'declare const b: storage<array<atomic<u32>>, "read_write">;\n',
  ),
};

export const WGSL_OF_REFUSED: Readonly<Record<string, string>> = {
  'atomicLoad on an atomic<vec2u>':
    'enable atomic_vec2u_min_max;\n@group(0) @binding(0) var<storage, read_write> vis: array<atomic<vec2u>>;\n@compute @workgroup_size(64)\nfn main() {\n  let v = atomicLoad(&vis[0]);\n}\n',
  'atomicAdd on an atomic<vec2u>':
    'enable atomic_vec2u_min_max;\n@group(0) @binding(0) var<storage, read_write> vis: array<atomic<vec2u>>;\n@compute @workgroup_size(64)\nfn main() {\n  let v = atomicAdd(&vis[0], vec2<u32>(1u, 2u));\n}\n',
  'an atomic<vec2u> in workgroup memory':
    'enable atomic_vec2u_min_max;\nvar<workgroup> t: array<atomic<vec2u>, 4>;\n@compute @workgroup_size(64)\nfn main() {\n  atomicStoreMax(&t[0], vec2<u32>(1u, 2u));\n}\n',
  'atomicStoreMax on an atomic<u32>':
    'enable atomic_vec2u_min_max;\n@group(0) @binding(0) var<storage, read_write> b: array<atomic<u32>>;\n@compute @workgroup_size(64)\nfn main() {\n  atomicStoreMax(&b[0], 1u);\n}\n',
};

async function main(): Promise<void> {
  const settings = gateBrowserSettings(process.env);
  const server = createServer((_, response) => response.end('<html></html>'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
  const browser = await chromium.launch({
    ...(settings.launch.executablePath === undefined
      ? {}
      : { executablePath: settings.launch.executablePath }),
    args: [...settings.launch.args, '--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(url);
    const accepted = Object.entries(ACCEPTED).map(([name, source]) => {
      const wgsl = compile(source).wgsl;
      if (wgsl === undefined) throw new Error(`${name}: compile() gave no WGSL`);
      return [name, wgsl] as const;
    });
    const verdicts = await page.evaluate(
      async ({ accepted, refused }) => {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter === null) return { notRun: 'no adapter' };
        if (!adapter.features.has('atomic-vec2u-min-max' as GPUFeatureName))
          return { notRun: 'the adapter lacks the atomic-vec2u-min-max feature' };
        const device = await adapter.requestDevice({
          requiredFeatures: ['atomic-vec2u-min-max' as GPUFeatureName],
        });
        const read = async (code: string): Promise<string[]> =>
          (await device.createShaderModule({ code }).getCompilationInfo()).messages
            .filter((m) => m.type === 'error')
            .map((m) => m.message);
        const out: { name: string; kind: 'accepted' | 'refused'; errors: string[] }[] = [];
        for (const [name, code] of accepted)
          out.push({ name, kind: 'accepted', errors: await read(code) });
        for (const [name, code] of refused)
          out.push({ name, kind: 'refused', errors: await read(code) });
        return { out };
      },
      { accepted, refused: Object.entries(WGSL_OF_REFUSED) },
    );
    if ('notRun' in verdicts) {
      console.log(`not run: ${String(verdicts.notRun)}`);
      return;
    }
    let bad = 0;
    for (const v of verdicts.out) {
      const ok = v.kind === 'accepted' ? v.errors.length === 0 : v.errors.length > 0;
      if (!ok) bad++;
      console.log(
        `${ok ? 'ok  ' : 'FAIL'} Tint ${v.kind === 'accepted' ? 'takes' : 'refuses'}: ${v.name}`,
      );
      for (const e of v.errors) console.log(`       ${e}`);
    }
    if (bad > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].split('/').pop()!))
  await main();
