// The user-journey gate: TypeShade used the way a user uses it, from the tarball npm would ship.
//
//   bun run build && bun run gate:journeys
//
// The unit suite and the compile gate check the compiler from inside the repository, through
// its source. A user never sees that: they install the package, write `.shade.ts` files in an
// editor, maybe type-check them with the README's `tsconfig.shade.json`, compile them with
// `compile()`, and run the output on a GPU. Each of those steps has failed in ways no test here
// saw: the README's tsconfig did not load the ambient types at all (#211), and the first loop a
// TypeScript author writes did not compile (#209). This gate walks that path:
//
//   1. pack the tarball the way `.github/workflows/publish.yml` does (`dist/` built, the
//      manifest rewritten onto it by `derivePublishManifest`), in a staging copy, so the
//      working tree is not touched;
//   2. install it into a fresh `npm init` project, with `tsconfig.shade.json` copied verbatim
//      from the README;
//   3. copy `journeys/` in and run `journeys/_harness.mjs` there with Node. The harness imports
//      only `typeshade`, and checks each journey through the compiler, the language service,
//      plain `tsc`, WebGPU (headless Chromium on SwiftShader) and the CPU oracle;
//   4. the import path (change 0009): `journeys/_host-import/` becomes a fresh Vite project with
//      the documented setup, whose `prepare` runs `typeshade sync`. Its host file type-checks
//      with plain `tsc` (and a wrong call is caught), `vite build` bundles it, and Node runs the
//      bundle, which must print what the plain-JavaScript reference computes and ship no compiler.
//      One of its shader modules imports a package by its name (Rule 3.9, change 0024):
//      `journeys/_shade-package/`, packed and installed with npm beside the tarball, so every
//      path reads a package from a real `node_modules`.
//   5. the host examples (change 0061): `examples/hosts/` is built with Vite in that project, and
//      each host's `run()` is called in a page with WebGPU, held to `examples/hosts/_reference.ts`,
//      the reference the unit suite holds the CPU tier to.
//   6. compile() in a page (change 0198): `scripts/browser-compile-journey.ts` runs
//      `journeys/_browser-compile/` from `vite build`, under a Content Security Policy and from
//      `vite dev`, on the main thread and in a Worker, after `initCompiler()` of `typeshade/wasm`.
//   7. an older TypeScript at the root (change 0198): `scripts/older-typescript-journey.ts`
//      installs the tarball beside `typescript@6.0.3`, and `typeshade/vite` builds there.
//
// TYPESHADE_CHROMIUM points at a Chromium binary, as for the compile gate; without it Playwright
// launches its own. TYPESHADE_JOURNEY_KEEP=1 keeps the temporary project for inspection.

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { derivePublishManifest } from './publish-manifest.js';
import { stampBuildInfo } from './build-info.js';
import { automaticFusion } from './automatic-fuse-journey.js';
import { initializedProject } from './project-init-journey.js';
import { consoleVariants } from './console-variant-journey.js';
import { compilerEntry } from './compiler-entry-journey.js';
import { browserCompile } from './browser-compile-journey.js';
import { olderTypescriptHost } from './older-typescript-journey.js';
import {
  gateBrowserSettings,
  verifyGateGpu,
  withGateBrowser,
  type GateBrowserSettings,
} from './gate-browser.js';
import { stageGateBrowser } from './stage-gate-browser.js';
import { portIsHeld, startChild, stopChild, stopLiveChildren } from './gate-children.js';
import { HOST_ORDER } from '../examples/hosts/_order.js';
import {
  compare,
  INPUTS,
  type Drive,
  type Outputs,
  type Surface,
} from '../examples/hosts/_reference.js';
import { compare as compareGallery } from '../examples/gallery/_reference.js';
import { readManifest, type Tier } from '../examples/_manifest.js';
import { KERNEL_TREE } from '../src/core/kernel-tree.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function sh(cmd: string, args: readonly string[], cwd: string): string {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed in ${cwd}:\n${r.stdout}\n${r.stderr}`);
  }
  return r.stdout;
}

/** The README's `tsconfig.shade.json`, exactly as a user would copy it. */
export function readmeTsconfig(readme: string): string {
  const at = readme.indexOf('// tsconfig.shade.json');
  if (at < 0) throw new Error('README.md has no `// tsconfig.shade.json` block to copy');
  const start = readme.lastIndexOf('```jsonc', at);
  const end = readme.indexOf('```', at);
  if (start < 0 || end < 0)
    throw new Error('README.md: the tsconfig.shade.json block is not fenced');
  return readme.slice(readme.indexOf('\n', start) + 1, end);
}

async function main(): Promise<number> {
  const browserSettings = gateBrowserSettings(process.env);
  if (!existsSync(join(REPO, 'dist', 'src', 'index.js'))) {
    console.error('user journeys: dist/ is missing. Run `bun run build` first.');
    return 1;
  }
  const work = mkdtempSync(join(tmpdir(), 'typeshade-journeys-'));
  try {
    // 1. The tarball, from a staging copy carrying the publish-shaped manifest.
    const stage = join(work, 'stage');
    mkdirSync(stage);
    const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
    for (const entry of pkg.files as string[]) {
      if (entry.startsWith('!')) continue;
      const from = join(REPO, entry);
      if (existsSync(from)) cpSync(from, join(stage, entry), { recursive: true });
    }
    const buildRevision = stampBuildInfo(REPO, stage);
    writeFileSync(
      join(stage, 'package.json'),
      `${JSON.stringify(derivePublishManifest(pkg), null, 2)}\n`,
    );
    const tarball = sh('npm', ['pack', '--silent', '--pack-destination', work], stage)
      .trim()
      .split('\n')
      .pop()!;
    const cliTarball = join(
      work,
      sh('npm', ['pack', '--silent', '--pack-destination', work], join(REPO, 'packages', 'cli'))
        .trim()
        .split('\n')
        .pop()!,
    );
    // The shader package a module of the import path imports (change 0024), packed from a copy
    // the way npm publishes it.
    const shadeStage = join(work, 'shade-package');
    cpSync(join(REPO, 'journeys', '_shade-package'), shadeStage, { recursive: true });
    const shadePackage = join(
      work,
      sh('npm', ['pack', '--silent', '--pack-destination', work], shadeStage)
        .trim()
        .split('\n')
        .pop()!,
    );

    // 2. A fresh project that installs it, with the README's tsconfig.
    const app = join(work, 'app');
    mkdirSync(app);
    writeFileSync(
      join(app, 'package.json'),
      `${JSON.stringify({ name: 'journeys', version: '1.0.0', private: true, type: 'module' }, null, 2)}\n`,
    );
    // The shader package too: plain `tsc` reads the import path's module that imports it, through
    // the README's `customConditions` (change 0024).
    sh(
      'npm',
      ['install', '--silent', '--no-audit', '--no-fund', join(work, tarball), shadePackage],
      app,
    );
    writeFileSync(
      join(app, 'tsconfig.shade.json'),
      readmeTsconfig(readFileSync(join(REPO, 'README.md'), 'utf8')),
    );
    writeFileSync(
      join(app, 'tsconfig.shade.json'),
      readFileSync(join(app, 'tsconfig.shade.json'), 'utf8').replace(
        'src/**/*.shade.ts',
        'journeys/**/*.shade.ts',
      ),
    );

    // The installed artifact exposes the same local build through both entry points, without
    // browser globals, and preserves the CPU owner's snapshot after disposal (change 0083).
    const installed = JSON.parse(
      sh(
        'node',
        [
          '--input-type=module',
          '-e',
          `
      import { buildInfo, createDevice } from 'typeshade/runtime';
      import { buildInfo as root } from 'typeshade';
      const device = await createDevice({ prefer: ['cpu'] });
      const info = device.info;
      await device.dispose();
      if (root !== buildInfo || device.info !== info || !Object.isFrozen(info)) throw Error('build snapshot changed');
      console.log(JSON.stringify({ build: buildInfo, tier: info.tier, webgpu: info.webgpu, webgl: info.webgl }));
    `,
        ],
        app,
      ),
    );
    if (
      installed.build.version !== pkg.version ||
      installed.build.revision !== buildRevision ||
      installed.tier !== 'cpu' ||
      installed.webgpu !== null ||
      installed.webgl !== null
    )
      throw new Error('The packed runtime information disagrees with its source provenance.');

    // 3. The journeys, run there.
    cpSync(join(REPO, 'journeys'), join(app, 'journeys'), { recursive: true });
    const run = spawnSync('node', ['journeys/_harness.mjs'], {
      cwd: app,
      stdio: 'inherit',
      env: {
        ...process.env,
        TYPESHADE_PLAYWRIGHT: join(REPO, 'node_modules', 'playwright', 'index.mjs'),
        TYPESHADE_GATE_BROWSER_MODULE: stageGateBrowser(work),
      },
    });
    if ((run.status ?? 1) !== 0) return run.status ?? 1;

    if (await consoleVariants({ repo: REPO, app, browserSettings })) return 1;

    if (
      compilerEntry({
        work,
        tarball: join(work, tarball),
        typescript: TYPESCRIPT_DEP,
      }) !== 0
    )
      return 1;

    if (
      olderTypescriptHost({
        repo: REPO,
        work,
        tarball: join(work, tarball),
        vite: HOST_DEPS[0]!,
        typescript: TYPESCRIPT_DEP,
      }) !== 0
    )
      return 1;

    if (
      (await browserCompile({
        repo: REPO,
        work,
        tarball: join(work, tarball),
        dependencies: HOST_DEPS,
        typescriptVersion: TYPESCRIPT_DEP.slice('typescript@'.length),
        browserSettings,
      })) !== 0
    )
      return 1;

    // 4. Explicit setup from a clean Vite project, then the manually configured import path.
    const setup = await initializedProject({
      repo: REPO,
      work,
      tarball: join(work, tarball),
      cliTarball,
      dependencies: HOST_DEPS,
      browserSettings,
    });
    const packages = { tarball: join(work, tarball), cliTarball, shadePackage };
    return setup + (await hostImport(work, packages, browserSettings));
  } finally {
    if (process.env['TYPESHADE_JOURNEY_KEEP'] === '1') console.log(`kept ${work}`);
    else rmSync(work, { recursive: true, force: true });
  }
}

/** Versions the import journey installs beside the tarball: the TypeScript the package depends on
 *  (the consumer's own `tsc` is the same install),
 *  and the Vite line the proposal measured (change 0009). */
const TYPESCRIPT_DEP = `typescript@${
  (
    JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    }
  ).dependencies['typescript']
}`;
const HOST_DEPS = ['vite@^7.3.6', TYPESCRIPT_DEP];

/** Step 4: a Vite project that imports a `.shade.ts` and calls it, set up as surface §64 says. */
async function hostImport(
  work: string,
  packages: {
    readonly tarball: string;
    readonly cliTarball: string;
    readonly shadePackage: string;
  },
  browserSettings: GateBrowserSettings,
): Promise<number> {
  const { tarball, cliTarball, shadePackage } = packages;
  const app = join(work, 'host-import');
  cpSync(join(REPO, 'journeys', '_host-import'), app, { recursive: true });
  // Journey shaders that `src/gpu.ts` runs through the import on WebGPU.
  for (const [id, file] of [
    ['particles', 'particles.shade.ts'],
    ['plasma', 'plasma.shade.ts'],
    ['scatter-extremes', 'extremes.shade.ts'],
  ] as const)
    cpSync(join(REPO, 'journeys', id, file), join(app, 'src', file));
  writeFileSync(
    join(app, 'package.json'),
    `${JSON.stringify(
      {
        name: 'host-import',
        version: '1.0.0',
        private: true,
        type: 'module',
        scripts: { prepare: 'typeshade sync' },
      },
      null,
      2,
    )}\n`,
  );
  sh(
    'npm',
    [
      'install',
      '--silent',
      '--no-audit',
      '--no-fund',
      tarball,
      cliTarball,
      shadePackage,
      ...HOST_DEPS,
    ],
    app,
  );
  // A plain `npm install`, as a clone of the project runs it, runs `prepare`, so the views exist
  // before anything reads them. (An install that names packages does not run it.)
  sh('npm', ['install', '--silent', '--no-audit', '--no-fund'], app);
  const failures: string[] = [];
  const check = (ok: boolean, what: string): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} host import: ${what}`);
    if (!ok) failures.push(what);
  };
  check(existsSync(join(app, 'src', 'terrain.shade.typeshade.ts')), 'prepare wrote the host view');
  // `relief.shade.ts` imports `shade-contour` by its name, which `typeshade sync` read from the
  // `node_modules` npm laid out (change 0024).
  check(
    existsSync(join(app, 'node_modules', 'shade-contour', 'src', 'contour.shade.ts')) &&
      existsSync(join(app, 'src', 'relief.shade.typeshade.ts')),
    'npm installed the shader package, and prepare wrote the view of the module that imports it',
  );

  const tsc = (): string[] => {
    const r = spawnSync('npx', ['tsc', '-p', 'tsconfig.json', '--pretty', 'false'], {
      cwd: app,
      encoding: 'utf8',
    });
    return `${r.stdout}${r.stderr}`.split('\n').filter((l) => /error TS\d+/.test(l));
  };
  const clean = tsc();
  check(clean.length === 0, `tsc reports 0 errors (got ${clean.length}: ${clean.join(' | ')})`);
  writeFileSync(
    join(app, 'src', 'wrong.ts'),
    "import { height } from './terrain.shade.ts';\nexport const h = height([0.5], [1, 0.5, 2, 0.25]);\n",
  );
  const wrong = tsc();
  check(
    wrong.length === 1 && /^src\/wrong\.ts\(2,\d+\): error TS2345/.test(wrong[0]!),
    `a wrong-length vector is TS2345 at the host line (got ${wrong.join(' | ')})`,
  );
  rmSync(join(app, 'src', 'wrong.ts'));

  sh('npx', ['vite', 'build', '--ssr', 'src/app.ts', '--outDir', 'out', '--logLevel', 'warn'], app);
  const bundle = readFileSync(join(app, 'out', 'app.js'), 'utf8');
  check(
    !bundle.includes('createSourceFile') && !bundle.includes('new Function'),
    `the bundle ships no compiler and no new Function (${bundle.length} bytes)`,
  );
  const printed = JSON.parse(sh('node', [join('out', 'app.js')], app)) as Record<string, unknown>;
  const reference = spawnSync(
    'node',
    [
      '--input-type=module',
      '-e',
      "console.log(JSON.stringify((await import('./reference.mjs')).default))",
    ],
    { cwd: app, encoding: 'utf8' },
  );
  const want = JSON.parse(reference.stdout) as Record<string, unknown>;
  const flat = (v: unknown): number[] => (Array.isArray(v) ? v.flatMap(flat) : [v as number]);
  for (const key of Object.keys(want)) {
    const got = flat(printed[key]);
    const exp = flat(want[key]);
    const worst = Math.max(
      ...exp.map((e, i) => Math.abs((got[i] ?? NaN) - e) / Math.max(1, Math.abs(e))),
    );
    // f32 arithmetic against the f64 reference: a few f32 ulps, and the normal's difference
    // quotient amplifies them by 1 / (2 EPS).
    check(got.length === exp.length && worst < 2e-3, `${key} match the reference (worst ${worst})`);
  }

  // The GPU half (change 0016, Rule 8.24): the browser bundle of src/gpu.ts calls compute entries
  // in a page with WebGPU. `blockSum` reaches a barrier, which the CPU tier of the call layer does not
  // support yet (Rule 8.24), so it answers only where WebGPU ran it. `markGroups` runs over a count `planGroups` wrote (change 0075), on WebGPU
  // and again on the CPU tier.
  sh('npx', ['vite', 'build', '--config', 'vite.web.config.ts', '--logLevel', 'warn'], app);
  sh('npx', ['vite', 'build', '--config', 'vite.auto.config.ts', '--logLevel', 'warn'], app);
  for (const [ok, message] of await automaticFusion(join(app, 'out-auto'), browserSettings))
    check(ok, message);
  // A host that mentions no `fuse` ships no planner chunk, and a WebGPU page loads none of the
  // face's GLSL: it sits in a chunk of its own (change 0183).
  sh('npx', ['vite', 'build', '--config', 'vite.plain.config.ts', '--logLevel', 'warn'], app);
  const plain = readdirSync(join(app, 'out-plain'), { recursive: true })
    .filter((p): p is string => typeof p === 'string' && p.endsWith('.js'))
    .map(
      (p) => [p.replaceAll('\\', '/'), readFileSync(join(app, 'out-plain', p), 'utf8')] as const,
    );
  check(
    !plain.some(([name]) => /fuse-plan/.test(name)),
    'a build that mentions no fuse ships no fuse-plan chunk',
  );
  check(
    !plain.some(([name]) => /fuse-inorder/.test(name)),
    'the same build ships no in-order executor (change 0220)',
  );
  const glsl = plain.filter(([, code]) => code.includes('float height('));
  check(
    glsl.length > 0 && glsl.every(([name]) => name !== 'plain.js'),
    'the face GLSL of a module is in a chunk of its own, not in the entry',
  );
  // A build that lists the GPU tiers leaves the CPU tier out, in a splitting and in a single-chunk
  // build, and the same build with no list holds it (change 0195, Rules 11.7, 11.11).
  const tiersBuilt = JSON.parse(sh('node', ['tiers-build.mjs'], app)) as Record<
    string,
    Record<'default' | 'gpu', { modules: number; held: Record<string, number> }>
  >;
  for (const [form, built] of Object.entries(tiersBuilt)) {
    for (const [module, count] of Object.entries(built.default.held))
      check(count > 0, `${form} build with no tiers holds ${module} (${count} modules)`);
    for (const [module, count] of Object.entries(built.gpu.held))
      check(count === 0, `${form} build with tiers webgpu, webgl2 holds no ${module} (${count})`);
    check(
      built.gpu.modules < built.default.modules,
      `${form} build with tiers webgpu, webgl2 has fewer modules (${built.gpu.modules} of ${built.default.modules})`,
    );
  }
  // Each copied journey's own starting data and reference (its `journey.mjs`).
  const journeyOf = async (id: string): Promise<Record<string, unknown>> =>
    (
      (await import(pathToFileURL(join(REPO, 'journeys', id, 'journey.mjs')).href)) as {
        default: { runs: Record<string, unknown>[] };
      }
    ).default.runs[0]!;
  const particlesRun = await journeyOf('particles');
  const plasmaRun = await journeyOf('plasma');
  const pa = particlesRun['args'] as Record<string, unknown>;
  const web = await inBrowser(join(app, 'out-web'), {
    sim: pa['sim'],
    particles: pa['particles'],
    frames: particlesRun['repeat'],
    frame: (plasmaRun['bindings'] as Record<string, unknown>)['frame'],
  });
  check(web.webgpu, 'the page has WebGPU, so the entries ran on it');
  const gpuRef = JSON.parse(
    spawnSync(
      'node',
      [
        '--input-type=module',
        '-e',
        "console.log(JSON.stringify((await import('./reference.mjs')).gpuReference()))",
      ],
      { cwd: app, encoding: 'utf8' },
    ).stdout,
  ) as Record<string, number[]>;
  for (const key of Object.keys(gpuRef)) {
    const got = web.result?.[key] ?? [];
    const exp = gpuRef[key]!;
    const worst = Math.max(
      ...exp.map((e, i) => Math.abs((got[i] ?? NaN) - e) / Math.max(1, Math.abs(e))),
    );
    // f32 on both sides, in the same order: WebGPU rounds each add and multiply as IEEE does.
    // An emulated double is held to a double's reference, far inside what an f32 could reach.
    const bound = key.startsWith('double') ? 1e-12 : 1e-6;
    check(
      got.length === exp.length && worst <= bound,
      `WebGPU ${key} match the reference (worst ${worst}${web.error ? `; ${web.error}` : ''})`,
    );
  }

  // The indirect workgroup count (change 0075): WebGPU's `dispatchWorkgroupsIndirect` writes what
  // the CPU tier writes for the same chain, element for element.
  check(
    JSON.stringify(web.result?.['indirectWebgpu']) === JSON.stringify(web.result?.['indirectCpu']),
    `WebGPU's indirect dispatch writes what the CPU tier writes (${JSON.stringify(web.result?.['indirectWebgpu']?.slice(38, 42))})`,
  );

  // The draw (Rule 8.24): each fragment entry drawn on each tier, read back in the task that
  // submitted it. The first context a canvas hands out decides its tier, so the page makes the
  // WebGL2 and 2d canvases' contexts before drawing into them.
  const drawRef = JSON.parse(
    spawnSync(
      'node',
      [
        '--input-type=module',
        '-e',
        "console.log(JSON.stringify((await import('./reference.mjs')).drawReference()))",
      ],
      { cwd: app, encoding: 'utf8' },
    ).stdout,
  ) as {
    plasma: number[];
    tiled: number[];
    ramped: number[];
    deep: number[];
    unbound: number[];
    guarded: number[];
  };
  const drawn = web.draws ?? {};
  const compare = (key: string, want: number[], steps: number): void => {
    const got = drawn[key];
    if (typeof got !== 'object') {
      check(false, `${key} draws (${String(got ?? web.error)})`);
      return;
    }
    const worst = Math.max(...want.map((w, i) => Math.abs((got[i] ?? NaN) - w)));
    check(
      got.length === want.length && worst <= steps,
      `${key} draws the reference frame (worst ${worst.toFixed(2)} of 255)`,
    );
  };
  // f32 against the f64 reference, rounded to 8 bits: two steps of 1/255.
  for (const name of ['unbound', 'guarded'] as const) {
    const tiers =
      name === 'guarded'
        ? ['webgpu float', 'webgpu integer', 'webgl2', 'cpu']
        : ['webgpu float', 'webgl2', 'cpu'];
    for (const tier of tiers) {
      for (const form of ['object', 'omitted', 'undefined'])
        compare(`${name} ${tier} ${form}`, drawRef[name], 2);
      const explicit = drawn[`${name} ${tier} object`];
      for (const form of ['omitted', 'undefined']) {
        const got = drawn[`${name} ${tier} ${form}`];
        check(
          Array.isArray(explicit) &&
            Array.isArray(got) &&
            got.length === explicit.length &&
            got.every((value, i) => value === explicit[i]),
          `${name} ${tier} ${form} is byte-identical to explicit empty bindings`,
        );
      }
    }
  }
  check(
    JSON.stringify(drawn['guarded flavors']) === '[1]',
    `guard-only draw submits distinct float/integer WGSL with the correct guard (${JSON.stringify(drawn['guarded flavors'])})`,
  );
  const aliasRef = JSON.parse(
    spawnSync(
      'node',
      [
        '--input-type=module',
        '-e',
        "console.log(JSON.stringify((await import('./reference.mjs')).aliasReference()))",
      ],
      { cwd: app, encoding: 'utf8' },
    ).stdout,
  ) as Record<'compute' | 'render' | 'empty', number[]>;
  check(
    JSON.stringify(drawn['alias artifacts']) === '[1]',
    `pure aliases preserve binding slots, private entry inventory and actual WGSL/render GLSL (${JSON.stringify(drawn['alias artifacts'])})`,
  );
  for (const name of ['direct', 'alias', 'chain']) {
    for (const tier of ['webgpu', 'webgl2', 'cpu']) {
      for (const kind of ['compute', 'render', 'empty'] as const) {
        for (const suffix of kind === 'empty' ? [' object', ' omitted', ' undefined'] : ['']) {
          const key = `alias ${name} ${kind} ${tier}${suffix}`;
          compare(key, aliasRef[kind], kind === 'compute' ? 0 : 2);
          const got = drawn[key];
          if (name !== 'direct') {
            const direct = drawn[`alias direct ${kind} ${tier}${suffix}`];
            check(
              Array.isArray(got) &&
                Array.isArray(direct) &&
                got.length === direct.length &&
                got.every((value, i) => value === direct[i]),
              `${key} equals its direct target exactly`,
            );
          }
          if (kind === 'empty' && suffix !== ' object') {
            const explicit = drawn[`alias ${name} empty ${tier} object`];
            check(
              Array.isArray(got) &&
                Array.isArray(explicit) &&
                got.length === explicit.length &&
                got.every((value, i) => value === explicit[i]),
              `${key} equals explicit empty bindings exactly`,
            );
          }
        }
      }
    }
  }
  for (const tier of ['webgpu', 'webgl2', '2d']) compare(`plasma ${tier}`, drawRef.plasma, 2);
  // Nearest filtering at texel centres: the image's bytes, exactly.
  for (const tier of ['webgpu', 'webgl2']) compare(`tiled ${tier}`, drawRef.tiled, 0);
  // A Resident a kernel function filled, bound as it is on WebGPU and read on the CPU tier
  // (Rule 11.8): each element k/32 exactly, rounded to 8 bits.
  for (const tier of ['webgpu', '2d']) compare(`ramped ${tier}`, drawRef.ramped, 1);
  for (const key of ['owned ramped a', 'owned ramped a again']) compare(key, drawRef.ramped, 1);
  compare(
    'owned ramped b',
    drawRef.ramped.map((_, i) => [128, 128, 0, 255][i % 4]!),
    1,
  );
  compare(
    'owned tiled',
    drawRef.tiled.map((v, i) => (i % 4 === 3 ? v : 255 - v)),
    0,
  );
  // Emulated doubles on every tier, the `_fp64` guard bound on the GPU ones: a band an f32
  // would smear across the frame, within two 8-bit steps of the double reference.
  for (const tier of ['webgpu', 'webgl2', '2d']) compare(`deep ${tier}`, drawRef.deep, 2);
  const noCpu = drawn['tiled 2d'];
  check(
    typeof noCpu === 'string' &&
      /TypeError: tiled\(\).*"image", which is not supported yet on the CPU tier \(Rule 8\.24\)/.test(
        noCpu,
      ),
    `a sampled texture is not supported yet on the CPU tier, and the draw says so (${String(noCpu)})`,
  );

  // The particles and plasma journeys through the import (change 0016): `step` 20 frames on
  // WebGPU, and `fs` drawn into a 64x64 canvas, each against its journey's own reference.
  const ranParticles = web.journeys?.particles ?? [];
  const wantParticles = (particlesRun['expected'] as () => number[])();
  const worstParticle = Math.max(
    ...wantParticles.map((w, i) => Math.abs((ranParticles[i] ?? NaN) - w)),
  );
  check(
    ranParticles.length === wantParticles.length &&
      worstParticle <= (particlesRun['tolerance'] as number),
    `the particles journey's step, called through the import, matches its reference (worst ${worstParticle})`,
  );
  const ranPlasma = web.journeys?.plasma ?? [];
  const pixel = plasmaRun['expected'] as (x: number, y: number) => number[];
  let worstPlasma = 0;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const want = pixel(x, y).map((v) => Math.min(1, Math.max(0, v)));
      for (let i = 0; i < 4; i++)
        worstPlasma = Math.max(
          worstPlasma,
          Math.abs((ranPlasma[4 * (y * 64 + x) + i] ?? NaN) / 255 - want[i]!),
        );
    }
  check(
    ranPlasma.length === 64 * 64 * 4 && worstPlasma <= (plasmaRun['tolerance'] as number),
    `the plasma journey's fs, drawn through the import, matches its reference (worst ${(worstPlasma * 255).toFixed(2)} of 255)`,
  );

  // Kernel functions (change 0013): each loop the proof accepts runs on WebGPU, one invocation per
  // iteration, and writes back into the caller's arrays in place.
  const loopRef = JSON.parse(
    spawnSync(
      'node',
      [
        '--input-type=module',
        '-e',
        "console.log(JSON.stringify((await import('./reference.mjs')).loopReference()))",
      ],
      { cwd: app, encoding: 'utf8' },
    ).stdout,
  ) as Record<string, number[]>;
  for (const key of Object.keys(loopRef)) {
    const got = web.loops?.[key];
    const want = loopRef[key]!;
    const worst =
      typeof got === 'object'
        ? Math.max(...want.map((w, i) => Math.abs((got[i] ?? NaN) - w)))
        : NaN;
    // f32 on both sides. WGSL gives sin and cos an absolute error of 2^-11 in [-pi, pi], and
    // render sums k.x * sin + k.z * cos with |k.x| + |k.z| = 3; the other kernels are exact.
    // scaleMade scales renderMade's output by 2 and then 0.5, so it carries that error, and the
    // check after this loop holds it to renderMade's output bit for bit.
    // WebGL2's sin and cos carry no bound in GLSL ES 3.00; the driver's are within 2^-10 here.
    // An emulated double is held to a double's reference: 1e-12 of the largest value. The filter
    // bank (change 0109) recurs through 16 samples, and a driver may fuse its multiply and add.
    const bound =
      key === 'render' ||
      key === 'residentRender' ||
      key === 'renderMade' ||
      key === 'scaleMade' ||
      key === 'renderPushed' ||
      key === 'renderKept' ||
      key === 'shadeMade'
        ? 3 * 2 ** -11
        : key === 'glRender' || key === 'glMade'
          ? 3 * 2 ** -10
          : key.startsWith('double')
            ? 1e-12 * Math.max(...want.map(Math.abs))
            : key.startsWith('filter')
              ? 2 ** -18
              : 0;
    check(
      typeof got === 'object' && got.length === want.length && worst <= bound,
      `the kernel function ${key}, called through the import, writes the reference (worst ${worst}${web.error ? `; ${web.error}` : ''})`,
    );
  }
  const pairsGpu = web.loops?.['pairSearch'];
  const pairsCpu = web.loops?.['pairSearchCpu'];
  check(
    typeof pairsGpu === 'object' &&
      typeof pairsCpu === 'object' &&
      pairsGpu.length > 0 &&
      pairsGpu.length === pairsCpu.length &&
      pairsGpu.every((v, i) => Object.is(v, pairsCpu[i])),
    'pairSearch, a push in a nest that Route 2 counts first, returns on WebGPU the CPU tier bit for bit (change 0114, A12)',
  );
  const repeatedGpu = web.loops?.['repeatedRuns'];
  const repeatedCpu = web.loops?.['repeatedRunsCpu'];
  check(
    typeof repeatedGpu === 'object' &&
      typeof repeatedCpu === 'object' &&
      repeatedGpu.length > 0 &&
      repeatedGpu.length === repeatedCpu.length &&
      repeatedGpu.every((v, i) => Object.is(v, repeatedCpu[i])),
    'repeatedRuns and byNRuns, a push whose inner bound reads counts[i], return on WebGPU the CPU tier bit for bit (change 0114, A17)',
  );
  check(
    web.loops?.['repeatedShort'] ===
      'TypeError: repeatedRuns(): parameter "counts" holds 1 elements, and loop 1 reads it at indices 0 to 2.',
    `repeatedRuns with a counts that is too short throws the call's TypeError on WebGPU before anything runs (${String(web.loops?.['repeatedShort'])})`,
  );
  const twiceGpu = web.loops?.['pairTwice'];
  const twiceCpu = web.loops?.['pairTwiceCpu'];
  check(
    typeof twiceGpu === 'object' &&
      typeof twiceCpu === 'object' &&
      twiceGpu.length > 0 &&
      twiceGpu.length === twiceCpu.length &&
      twiceGpu.every((v, i) => Object.is(v, twiceCpu[i])),
    'pairTwice, two pushing nests with a call that pushes nothing, returns on WebGPU the CPU tier bit for bit (change 0114, A12)',
  );
  const insideGpu = web.loops?.['inside'];
  const insideCpu = web.loops?.['insideCpu'];
  check(
    typeof insideGpu === 'object' &&
      typeof insideCpu === 'object' &&
      insideGpu.length > 0 &&
      insideGpu.length === insideCpu.length &&
      insideGpu.every((v, i) => Object.is(v, insideCpu[i])),
    'inside, a counted for with a branch and a counted for under it that pushes, returns on WebGPU the CPU tier bit for bit (change 0114, A12, Route 3 S2)',
  );
  check(
    /a loop of it runs on the CPU \(TS8070\)|only the CPU tier grows an array while it runs/.test(
      String(web.loops?.['evensReason']),
    ),
    `evens, a while that pushes (Route 3), names the proof's reason (TS8070) or the growing reason on a WebGPU-only runtime (${String(web.loops?.['evensReason'])})`,
  );
  const scaledOnResource = web.loops?.['scaleMade'];
  const madeOnDevice = web.loops?.['renderMade'];
  check(
    typeof scaledOnResource === 'object' &&
      typeof madeOnDevice === 'object' &&
      scaledOnResource.length === madeOnDevice.length &&
      scaledOnResource.every((v, i) => Object.is(v, madeOnDevice[i])),
    "scaleMade, chained twice on a resource, returns renderMade's output bit for bit",
  );
  const glMade = web.loops?.['glMade'];
  const glRender = web.loops?.['glRender'];
  check(
    typeof glMade === 'object' &&
      typeof glRender === 'object' &&
      glMade.length === glRender.length &&
      glMade.every((v, i) => Object.is(v, glRender[i])),
    "renderMade on WebGL2 returns render's WebGL2 output bit for bit (change 0114, A1 item 8)",
  );
  check(
    /TypeError: render\(\): parameter "out" holds 10 elements, and loop 1 writes it at indices 0 to 4095\./.test(
      String(web.loops?.['short']),
    ),
    `a kernel call checks an array's length before it uploads (${String(web.loops?.['short'])})`,
  );

  // `console.*` from the GPU (change 0014 through 0016): a production build records nothing, and
  // `vite dev` prints `report`'s four calls from WebGPU in invocation order, each line saying
  // where it ran (change 0025).
  check(
    web.logs !== undefined && web.logs.length === 0,
    `a production build records no console call (got ${JSON.stringify(web.logs)})`,
  );
  const dev = await inDevServer(app);
  check(
    dev.reloads === 0,
    `vite dev keeps the page when the shader host imports fuse after the runtime (reloads ${dev.reloads})`,
  );
  const printed4 = [1.5, 2.5, 3.5, 4.5].map(
    (x, i) => `GPU  kernels.shade.ts:41  [${i}, 0, 0]  x ${i} ${x}`,
  );
  check(
    JSON.stringify(dev.logs) === JSON.stringify(printed4),
    `vite dev prints the entry's console calls from WebGPU in order (got ${JSON.stringify(dev.logs)}${dev.error ? `; ${dev.error}` : ''})`,
  );

  // The host examples (change 0061): `examples/hosts/` built with Vite in the same project, from
  // the same tarball, and each host's `run()` called in a page with WebGPU, held to the reference
  // the unit suite holds the CPU tier to.
  await hostExamples(app, check);
  await galleryExamples(app, check);
  return failures.length === 0 ? 0 : 1;
}

/** The GPU tiers the host examples' arm runs each host on. */
const HOST_GPU_TIERS = ['webgpu', 'webgl2'] as const;

/** The host examples' arm (change 0061): copy `examples/hosts/` into the Vite project `app`, build
 *  its driver (`_drive.ts`) as a browser bundle, run every host on WebGPU and again on WebGL2, and
 *  compare each result with `_reference.ts`. A host passes on a tier exactly when `_order.ts`
 *  lists that tier for it, so the list a reader is shown is what this arm saw, in both
 *  directions: a listed tier that fails, and an unlisted one that passes, are each a failure. */
async function hostExamples(
  app: string,
  check: (ok: boolean, what: string) => void,
): Promise<void> {
  const hosts = join(app, 'hosts');
  // The examples' own tsconfig extends the repository's base, which the project does not have,
  // and the host views are the plugin's to write: the project builds with its own setup.
  cpSync(join(REPO, 'examples', 'hosts'), hosts, {
    recursive: true,
    filter: (from) => !from.endsWith('tsconfig.json') && !from.endsWith('.shade.typeshade.ts'),
  });
  // `hosts/_reference.ts` imports `../_compare.ts` (change 0145), which sits beside `hosts/`.
  cpSync(join(REPO, 'examples', '_compare.ts'), join(app, '_compare.ts'));
  // `hosts/_drive.ts` takes each `run()`'s arguments from `../run-calls.ts`, which also reads the
  // learning path's inputs from `../path/_reference.ts`.
  cpSync(join(REPO, 'examples', 'run-calls.ts'), join(app, 'run-calls.ts'));
  mkdirSync(join(app, 'path'), { recursive: true });
  cpSync(join(REPO, 'examples', 'path', '_reference.ts'), join(app, 'path', '_reference.ts'));
  // `run-calls.ts` also reads the inputs of the gallery's hosts from `../gallery/_reference.ts`.
  mkdirSync(join(app, 'gallery'), { recursive: true });
  cpSync(join(REPO, 'examples', 'gallery', '_reference.ts'), join(app, 'gallery', '_reference.ts'));
  // `path/_reference.ts` reads the painting of step 13 from `./image-blur/painting.ts`.
  mkdirSync(join(app, 'path', 'image-blur'), { recursive: true });
  cpSync(
    join(REPO, 'examples', 'path', 'image-blur', 'painting.ts'),
    join(app, 'path', 'image-blur', 'painting.ts'),
  );
  writeFileSync(
    join(app, 'vite.hosts.config.ts'),
    [
      "import { defineConfig } from 'vite';",
      "import { typeshade } from 'typeshade/vite';",
      '',
      '// `loop-fuse` is built with `fuse: true`, as its host file says an application builds it',
      '// (change 0058); every other module as the default plugin builds it.',
      'const plain = typeshade();',
      'const fused = typeshade({ fuse: true });',
      'export default defineConfig({',
      '  plugins: [',
      '    {',
      '      ...plain,',
      '      configResolved(config) {',
      '        plain.configResolved(config);',
      '        fused.configResolved(config);',
      '      },',
      '      transform(code, id) {',
      "        return (id.includes('/hosts/loop-fuse/') ? fused : plain).transform.call(this, code, id);",
      '      },',
      '    },',
      '  ],',
      "  build: { lib: { entry: 'hosts/_drive.ts', formats: ['es'], fileName: 'drive' }, outDir: 'out-hosts' },",
      '});',
      '',
    ].join('\n'),
  );
  sh('npx', ['vite', 'build', '--config', 'vite.hosts.config.ts', '--logLevel', 'warn'], app);
  const ids = HOST_ORDER.map((h) => h.id);
  for (const tier of HOST_GPU_TIERS) {
    const name = tier === 'webgpu' ? 'WebGPU' : 'WebGL2';
    const ran = await hostsInBrowser(join(app, 'out-hosts'), ids, tier);
    check(
      ran.webgpu === (tier === 'webgpu'),
      tier === 'webgpu'
        ? 'host examples: the page has WebGPU, so each host ran on it'
        : 'host examples: the page hides WebGPU, so each host ran on WebGL2',
    );
    if (tier === 'webgpu') checkFuseReports(ran.reports, check);
    if (tier === 'webgl2') {
      // A program-runtime pass, then a kernel call, on the call layer's one WebGL2 context.
      const want = Array.from({ length: 8 }, (_, i) => 1 - Math.exp(-i / 4));
      const got = ran.afterPass;
      const worst =
        typeof got === 'object'
          ? Math.max(...want.map((w, i) => Math.abs((got[i] ?? NaN) - w)))
          : NaN;
      check(
        typeof got === 'object' && got.length === 8 && worst <= 1e-5,
        `host examples: a kernel call after a program-runtime pass runs on WebGL2 (${typeof got === 'string' ? got : `worst ${worst}`})`,
      );
    }
    for (const { id, tiers } of HOST_ORDER) {
      const wrong = ran.error !== undefined ? [ran.error] : compare(id, ran.results?.[id]);
      const listed = tiers.includes(tier);
      check(
        (wrong.length === 0) === listed,
        listed
          ? `host example ${id}: run() on ${name} gives the reference${wrong.length ? ` (${wrong.join('; ')})` : ''}`
          : `host example ${id}: _order.ts leaves ${tier} out, and run() on ${name} does not give the reference (${wrong.join('; ') || 'it does: list the tier'})`,
      );
    }
  }
}

/** The gallery's arm (change 0145, M4.7): copy each `examples/gallery/<id>/` that has a `host.ts`
 *  into the Vite project `app`, build `gallery/_drive.ts`, run every such host on WebGPU and again
 *  on WebGL2, and compare each result with `gallery/_reference.ts`. As in the host examples' arm,
 *  a host passes on a tier exactly when its `example.json` lists that tier: a listed tier that
 *  fails, and an unlisted one that passes, are each a failure. */
async function galleryExamples(
  app: string,
  check: (ok: boolean, what: string) => void,
): Promise<void> {
  const root = join(REPO, 'examples', 'gallery');
  const hosted = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'host.ts')))
    .map((d) => d.name)
    .sort();
  const gallery = join(app, 'gallery');
  for (const id of hosted)
    cpSync(join(root, id), join(gallery, id), {
      recursive: true,
      filter: (from) => !from.endsWith('.shade.typeshade.ts'),
    });
  cpSync(join(root, '_drive.ts'), join(gallery, '_drive.ts'));
  writeFileSync(
    join(app, 'vite.gallery.config.ts'),
    [
      "import { defineConfig } from 'vite';",
      "import { typeshade } from 'typeshade/vite';",
      '',
      'export default defineConfig({',
      '  plugins: [typeshade()],',
      "  build: { lib: { entry: 'gallery/_drive.ts', formats: ['es'], fileName: 'drive' }, outDir: 'out-gallery' },",
      '});',
      '',
    ].join('\n'),
  );
  sh('npx', ['vite', 'build', '--config', 'vite.gallery.config.ts', '--logLevel', 'warn'], app);
  const tiersOf = (id: string): readonly Tier[] =>
    readManifest(join(root, id), id).tiers ?? ['webgpu', 'webgl2', 'cpu'];
  for (const tier of HOST_GPU_TIERS) {
    const name = tier === 'webgpu' ? 'WebGPU' : 'WebGL2';
    const ran = await hostsInBrowser(join(app, 'out-gallery'), hosted, tier);
    check(
      ran.webgpu === (tier === 'webgpu'),
      tier === 'webgpu'
        ? 'gallery hosts: the page has WebGPU, so each host ran on it'
        : 'gallery hosts: the page hides WebGPU, so each host ran on WebGL2',
    );
    for (const id of hosted) {
      const wrong = ran.error !== undefined ? [ran.error] : compareGallery(id, ran.results?.[id]);
      const listed = tiersOf(id).includes(tier);
      check(
        (wrong.length === 0) === listed,
        listed
          ? `gallery example ${id}: run() on ${name} gives the reference${wrong.length ? ` (${wrong.join('; ')})` : ''}`
          : `gallery example ${id}: example.json leaves ${tier} out, and run() on ${name} does not give the reference (${wrong.join('; ') || 'it does: list the tier'})`,
      );
    }
  }
}

/** The line of `loop-fuse.shade.ts` that `pairsum` reads `t[i ^ 1]` on, which the report names. */
function pairsumLine(): number {
  return (
    readFileSync(join(REPO, 'examples', 'hosts', 'loop-fuse', 'loop-fuse.shade.ts'), 'utf8')
      .split('\n')
      .findIndex((l) => l.includes('out[i] = t[i] + t[i ^ 1];')) + 1
  );
}

/** The dispatches that fold the partials of a reduction over `n` iterations, after the dispatch of
 *  its loop: the loop makes one partial for each workgroup of `KERNEL_TREE` iterations, and a
 *  dispatch folds `KERNEL_TREE` partials into one, until one is left (`reduceOnGpu`,
 *  `src/core/host-kernel.ts`). */
const foldLevels = (n: number, count = Math.ceil(n / KERNEL_TREE)): number =>
  count <= 1 ? 0 : 1 + foldLevels(n, Math.ceil(count / KERNEL_TREE));

/** The WebGPU reports of `loop-fuse` (change 0058): the chain `add → mul → relu` is one fused
 *  group and one dispatch; with `pairsum` between, two groups, the second saying why in the
 *  author's words, with the line; and `add → mul → total` is one fused group whose loop is one
 *  dispatch, followed by a dispatch for each level of partials, all in one submission. Each group
 *  of each report names WebGPU as the tier it ran on (change 0118). */
function checkFuseReports(
  reports: Record<string, unknown> | undefined,
  check: (ok: boolean, what: string) => void,
): void {
  type Report = {
    tier: string;
    dispatches: number;
    submissions: number;
    groups: {
      calls: string[];
      fused: boolean;
      tier: string;
      why?: string;
      workgroupShapes?: number[][];
    }[];
  };
  /** Whether every group of `r` ran on WebGPU (change 0118). */
  const onWebgpu = (r: Report): boolean => r.groups.every((g) => g.tier === 'webgpu');
  const entry = reports?.['entry-overrides'] as Report | undefined;
  check(
    entry?.tier === 'webgpu' &&
      entry.dispatches === 1 &&
      entry.submissions === 1 &&
      onWebgpu(entry) &&
      JSON.stringify(entry.groups.map((g) => [g.calls, g.workgroupShapes])) ===
        JSON.stringify([[['scale'], [[32, 1, 1]]]]),
    `host example host-compute: selected entry shape, one dispatch and one submission (${JSON.stringify(entry)})`,
  );
  const chain = reports?.['chain'] as Report | undefined;
  const split = reports?.['split'] as Report | undefined;
  const reduce = reports?.['reduce'] as Report | undefined;
  const calls = (r: Report | undefined): string => JSON.stringify(r?.groups.map((g) => g.calls));
  check(
    chain?.tier === 'webgpu' &&
      chain.dispatches === 1 &&
      onWebgpu(chain) &&
      calls(chain) === JSON.stringify([['add', 'mul', 'relu']]) &&
      chain.groups[0]?.fused === true,
    `host example loop-fuse: add → mul → relu is one fused dispatch on WebGPU (${JSON.stringify(chain)})`,
  );
  const why = `mul and pairsum run as two dispatches because pairsum reads \`t[i ^ 1]\` (line ${pairsumLine()})`;
  check(
    split?.tier === 'webgpu' &&
      split.dispatches === 2 &&
      onWebgpu(split) &&
      calls(split) ===
        JSON.stringify([
          ['add', 'mul'],
          ['pairsum', 'relu'],
        ]) &&
      split.groups[1]?.why === why,
    `host example loop-fuse: pairsum splits the chain into two dispatches, and says why (${JSON.stringify(split)})`,
  );
  // The levels share a device buffer of partials, so the loop and each fold are in the plan's one
  // submission, which also copies the folded slot: add and mul run in the loop's dispatch.
  const folds = foldLevels(INPUTS.fuse.a.length);
  check(
    reduce?.tier === 'webgpu' &&
      reduce.dispatches === 1 + folds &&
      reduce.submissions === 1 &&
      onWebgpu(reduce) &&
      calls(reduce) === JSON.stringify([['add', 'mul', 'total']]) &&
      reduce.groups[0]?.fused === true,
    `host example loop-fuse: add → mul → total is one fused group, the loop's dispatch and ${folds} fold(s) in one submission, on WebGPU (${JSON.stringify(reduce)})`,
  );
}

/** Load the host examples' driver, `dir/drive.js`, in a page served from localhost (a secure
 *  context, which WebGPU needs), and run each of `ids` on `tier` alone:
 *
 *  - `webgpu`: every kernel and entry call is required to run on WebGPU
 *    (`configure({ prefer: ['webgpu'] })`), and a draw into a fresh canvas takes WebGPU first.
 *  - `webgl2`: the page hides `navigator.gpu` before any script runs, so neither the call layer
 *    nor `createDevice()` finds WebGPU; every kernel and entry call is required to run on WebGL2
 *    (`configure({ prefer: ['webgl2'] })`), and each canvas hands out a `webgl2` context first,
 *    which decides its tier, so a draw cannot fall to the CPU tier either.
 *
 *  The bundle is split (the runtime's WebGL2 tier is a chunk of its own), so every `.js` file of
 *  `dir` is served. */
async function hostsInBrowser(
  dir: string,
  ids: readonly string[],
  tier: (typeof HOST_GPU_TIERS)[number],
): Promise<{
  webgpu: boolean;
  results?: Record<string, Outputs | string>;
  reports?: Record<string, unknown>;
  afterPass?: number[] | string;
  error?: string;
}> {
  const chunks = new Map<string, string>(
    readdirSync(dir)
      .filter((f) => f.endsWith('.js'))
      .map((f) => [`/${f}`, readFileSync(join(dir, f), 'utf8')] as const),
  );
  const server = createServer((req, res) => {
    const js = chunks.get(req.url ?? '');
    if (js !== undefined) {
      res.setHeader('content-type', 'text/javascript');
      res.end(js);
    } else {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end('<!doctype html><title>typeshade host examples</title>');
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const browserSettings = gateBrowserSettings(process.env);
  const browser = await chromium.launch(browserSettings.launch).catch((error: unknown) => {
    server.close();
    throw error;
  });
  const run = async () => {
    const { port } = server.address() as { port: number };
    const url = `http://127.0.0.1:${port}/`;
    await verifyGateGpu(browser, url, browserSettings, {
      webgpu: tier === 'webgpu',
      webgl: tier === 'webgl2',
    });
    const page = await browser.newPage();
    if (tier === 'webgl2')
      await page.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }),
      );
    await page.goto(url);
    return await page.evaluate(
      async ({ ids, tier }) => {
        const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
        const webgpu = gpu !== undefined && (await gpu.requestAdapter()) !== null;
        try {
          const m = (await import('/drive.js' as string)) as {
            configure(options: { prefer: readonly string[] }): void;
            drive: Drive;
            reports: Record<string, unknown>;
            passThenKernel?(): Promise<number[]>;
          };
          m.configure({ prefer: [tier] });
          // A canvas the page made, read back through a `2d` copy: the top row first.
          const surface: Surface = {
            canvas: (w, h) => {
              const c = document.createElement('canvas');
              c.width = w;
              c.height = h;
              if (tier === 'webgl2')
                c.getContext('webgl2', {
                  alpha: false,
                  antialias: false,
                  preserveDrawingBuffer: true,
                });
              return c;
            },
            pixels: (c) => {
              const copy = document.createElement('canvas');
              copy.width = c.width;
              copy.height = c.height;
              const ctx = copy.getContext('2d')!;
              ctx.drawImage(c, 0, 0);
              return [...ctx.getImageData(0, 0, c.width, c.height).data];
            },
          };
          const results = (await m.drive(surface, ids)) as Record<string, Outputs | string>;
          // On WebGL2 alone: a kernel call after a program-runtime pass on the same context.
          const afterPass =
            tier === 'webgl2' && typeof m.passThenKernel === 'function'
              ? await m.passThenKernel!().then(
                  (v) => v,
                  (e: unknown) => String(e),
                )
              : undefined;
          return { webgpu, results, afterPass, reports: m.reports };
        } catch (e) {
          return { webgpu, error: String(e) };
        }
      },
      { ids, tier },
    );
  };
  return withGateBrowser(
    browser,
    () => {
      server.close();
    },
    run,
  );
}

/** The file that the `vite` binary of the project in `app` runs: the `bin` entry of its package. */
function viteEntry(app: string): string {
  const dir = join(app, 'node_modules', 'vite');
  const { bin } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    bin: string | Record<string, string>;
  };
  return join(dir, typeof bin === 'string' ? bin : bin['vite']!);
}

/** Start `vite` (the dev server) in `app`, load the page and run `logged()` from `src/gpu.ts`,
 *  collecting what the page prints.
 *
 *  `node` runs the vite entry of the project, so the child is the server and a signal reaches it.
 *  `npx vite` put `npx` and a shell between the gate and vite, and `kill()` ended those two and
 *  left vite running (#923). The server is stopped and waited for, then its port is checked: a
 *  server that is still listening fails the run. */
async function inDevServer(
  app: string,
): Promise<{ logs: string[]; reloads: number; error?: string }> {
  const port = 5170 + Math.floor(Math.random() * 500);
  const server = startChild(
    'node',
    [viteEntry(app), '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
    { cwd: app, stdio: 'ignore' },
  );
  const stopServer = async (): Promise<void> => {
    await stopChild(server);
    if (await portIsHeld(port))
      throw new Error(`the dev server was stopped, and port ${port} still accepts connections`);
  };
  const url = `http://127.0.0.1:${port}/`;
  const browserSettings = gateBrowserSettings(process.env);
  const browser = await chromium.launch(browserSettings.launch).catch(async (error: unknown) => {
    await stopServer().catch((stopping: unknown) =>
      console.error('GPU gate server cleanup also failed', stopping),
    );
    throw error;
  });
  const run = async () => {
    for (let i = 0; ; i++) {
      try {
        await fetch(url);
        break;
      } catch {
        if (i === 100) return { logs: [], reloads: 0, error: 'the dev server did not start' };
        await new Promise((done) => setTimeout(done, 200));
      }
    }
    await verifyGateGpu(browser, url, browserSettings, { webgpu: true, webgl: false });
    const page = await browser.newPage();
    const printed: Promise<string>[] = [];
    page.on('console', (m) => {
      if (m.type() === 'log')
        printed.push(
          Promise.all(m.args().map((a) => a.jsonValue() as Promise<unknown>)).then(asPrinted),
        );
    });
    await page.goto(url);
    let reloads = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) reloads++;
    });
    // Finish the runtime's initial optimization before discovering the host's fuse import.
    // Otherwise both can enter the first optimizer batch and conceal a missing pre-bundle.
    await page.evaluate(async () => {
      await import('/src/dev-runtime.ts' as string);
    });
    const error = await page.evaluate(async () => {
      try {
        const m = (await import('/src/gpu.ts' as string)) as { logged(): Promise<void> };
        await m.logged();
        return undefined;
      } catch (e) {
        return String(e);
      }
    });
    // The console events are page messages, delivered after the call resolves.
    await page.waitForTimeout(200);
    const logs = await Promise.all(printed);
    return { logs, reloads, ...(error !== undefined ? { error } : {}) };
  };
  return withGateBrowser(browser, stopServer, run);
}

/** A console call's arguments as the browser prints them: the format string's `%c` styles
 *  applied and dropped, the arguments after it joined by spaces. `m.text()` joins the raw
 *  arguments instead, styles and all. */
function asPrinted(args: readonly unknown[]): string {
  const [first, ...rest] = args;
  if (typeof first !== 'string') return args.map(String).join(' ');
  const styles = first.split('%c').length - 1;
  return [first.replace(/%c/g, '').replace(/%%/g, '%'), ...rest.slice(styles).map(String)]
    .join(' ')
    .trim();
}

/** Load `dir/gpu.js` in a page served from localhost (a secure context, which WebGPU needs),
 *  run its `run()`, `draws()` and `logged()`, and collect what the page prints. */
async function inBrowser(
  dir: string,
  input: unknown,
): Promise<{
  webgpu: boolean;
  result?: Record<string, number[]>;
  draws?: Record<string, number[] | string>;
  logs?: string[];
  journeys?: { particles: number[]; plasma: number[] };
  loops?: Record<string, number[] | string>;
  error?: string;
}> {
  // the Device's WebGL2 tier is a separate chunk. Serve the built module graph, as the host
  // examples do, so the information check exercises the actual packed runtime on both tiers.
  const chunks = new Map(
    readdirSync(dir)
      .filter((file) => file.endsWith('.js'))
      .map((file) => [`/${file}`, readFileSync(join(dir, file), 'utf8')]),
  );
  const server = createServer((req, res) => {
    const js = chunks.get(req.url ?? '');
    if (js !== undefined) {
      res.setHeader('content-type', 'text/javascript');
      res.end(js);
    } else {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end('<!doctype html><title>typeshade host import</title>');
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const browserSettings = gateBrowserSettings(process.env);
  const browser = await chromium.launch(browserSettings.launch).catch((error: unknown) => {
    server.close();
    throw error;
  });
  const run = async () => {
    const { port } = server.address() as { port: number };
    const url = `http://127.0.0.1:${port}/`;
    await verifyGateGpu(browser, url, browserSettings, { webgpu: true, webgl: true });
    const page = await browser.newPage();
    await page.goto(url);
    const logs: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'log') logs.push(m.text());
    });
    const out = await page.evaluate(async (input) => {
      const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
      const webgpu = gpu !== undefined && (await gpu.requestAdapter()) !== null;
      try {
        const m = (await import('/gpu.js' as string)) as {
          run(): Promise<Record<string, number[]>>;
          draws(): Promise<Record<string, number[] | string>>;
          logged(): Promise<void>;
          journeys(input: unknown): Promise<{ particles: number[]; plasma: number[] }>;
          loops(): Promise<Record<string, number[] | string>>;
        };
        const result = await m.run();
        const draws = await m.draws();
        await m.logged();
        const journeys = await m.journeys(input);
        const loops = await m.loops();
        return { webgpu, result, draws, journeys, loops };
      } catch (e) {
        return { webgpu, error: String(e) };
      }
    }, input);
    await page.waitForTimeout(200);
    return { ...out, logs };
  };
  return withGateBrowser(
    browser,
    () => {
      server.close();
    },
    run,
  );
}

/** The last check of the gate (#923): no child that the gate started is alive. A child that is
 *  still alive is stopped, so that it cannot outlive the run, and it fails the gate. */
async function finish(code: number): Promise<number> {
  const alive = await stopLiveChildren();
  for (const child of alive)
    console.error(`user journeys: a child the gate started is still alive: ${child}`);
  return alive.length > 0 ? 1 : code;
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  let code = 1;
  try {
    code = await main();
  } finally {
    code = await finish(code);
  }
  process.exit(code);
}
