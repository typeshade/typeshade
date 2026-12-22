// Step 6 of the user-journey gate: compile() in a browser page through the TypeScript wasm build
// (change 0198, Decisions 4, 12 and 13). A fresh Vite project installs the tarball, Vite and
// `@typescript/typescript-wasip1-wasm` at the version of `typescript`. Its page awaits
// `initCompiler()` from `typeshade/wasm` once and compiles journey shaders on the main thread and
// in a module Worker; each WGSL must equal what Node's native build gives. The page runs from
// `vite build`, from `vite build` under a Content Security Policy with and without
// 'wasm-unsafe-eval', and from `vite dev`. A second page that never imports `typeshade/wasm`
// gets TS8081 from compile(), and its build holds no `.wasm` file.
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright';
import type { GateBrowserSettings } from './gate-browser.js';

const WASM_PACKAGE = '@typescript/typescript-wasip1-wasm';
const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
};
const NOT_INITIALIZED =
  "TS8081 The compiler is not initialized in this host. Compile at build time with 'typeshade/vite'. A page that compiles at run time, such as a playground, calls 'await initCompiler()' from 'typeshade/wasm' once before compile().";
const TOO_DEEP =
  'TS8081 The source nests too deeply for the wasm build of the compiler. Shorten the nesting.';
const RESTARTING =
  "TS8081 The compiler stopped after an internal failure, and it starts again. Compile again after 'await initCompiler()' from 'typeshade/wasm' resolves.";
const CSP_REFUSED = `initCompiler could not compile the TypeScript wasm build from ${WASM_PACKAGE}: the Content Security Policy of the page refuses WebAssembly. Add 'wasm-unsafe-eval' to script-src.`;

interface Case {
  readonly name: string;
  readonly source: string;
}

interface PageResult {
  readonly error?: string;
  readonly before?: readonly string[];
  readonly shared?: boolean;
  readonly initError?: string;
  readonly initMs?: number;
  readonly firstPassMs?: number;
  readonly main?: readonly (string | null)[];
  readonly deep?: readonly string[];
  readonly afterDeep?: readonly string[];
  readonly recovered?: boolean;
  readonly worker?: {
    readonly error?: string;
    readonly initMs?: number;
    readonly outputs?: readonly (string | null)[];
    readonly deep?: readonly string[];
    readonly afterDeep?: string | null;
  };
}

function journeyCases(repo: string): Case[] {
  const root = join(repo, 'journeys');
  const files = readdirSync(root)
    .filter((dir) => !dir.startsWith('_') && existsSync(join(root, dir, 'journey.mjs')))
    .sort()
    .flatMap((dir) =>
      readdirSync(join(root, dir))
        .filter((file) => file.endsWith('.shade.ts'))
        .sort()
        .map((file) => `${dir}/${file}`),
    );
  return files
    .filter((_, i) => i % 6 === 0)
    .map((name) => ({ name, source: readFileSync(join(root, name), 'utf8') }));
}

function serve(dir: string, csp: string | undefined): Promise<{ server: Server; url: string }> {
  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0]!;
    const file = join(dir, path === '/' ? 'index.html' : path);
    if (!file.startsWith(dir) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    const headers: Record<string, string> = {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    };
    if (csp !== undefined) headers['content-security-policy'] = csp;
    response.writeHead(200, headers).end(readFileSync(file));
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      resolve({ server, url: `http://127.0.0.1:${port}` });
    }),
  );
}

const PAGE_TIMEOUT_MS = 60_000;

async function pageResult<T>(browser: Browser, url: string, key: string): Promise<T> {
  const page = await browser.newPage();
  try {
    const failed = new Promise<never>((_, reject) => {
      page.on('pageerror', (error) => reject(new Error(`${url}: ${error.message}`)));
    });
    failed.catch(() => undefined);
    await page.goto(url);
    await Promise.race([
      page.waitForFunction((k) => k in window, key, { timeout: PAGE_TIMEOUT_MS }),
      failed,
    ]);
    return (await page.evaluate(
      (k) => (window as unknown as Record<string, unknown>)[k],
      key,
    )) as T;
  } finally {
    await page.close();
  }
}

export async function browserCompile(options: {
  readonly repo: string;
  readonly work: string;
  readonly tarball: string;
  readonly dependencies: readonly string[];
  readonly typescriptVersion: string;
  readonly browserSettings: GateBrowserSettings;
}): Promise<number> {
  const { repo, work, tarball, dependencies, typescriptVersion, browserSettings } = options;
  const started = performance.now();
  const app = join(work, 'browser-compile');
  cpSync(join(repo, 'journeys', '_browser-compile'), app, { recursive: true });
  const run = (cmd: string, args: readonly string[]): { ok: boolean; out: string } => {
    const r = spawnSync(cmd, args, { cwd: app, encoding: 'utf8' });
    return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
  };
  const must = (cmd: string, args: readonly string[]): string => {
    const r = run(cmd, args);
    if (!r.ok) throw new Error(`${cmd} ${args.join(' ')} failed in browser-compile:\n${r.out}`);
    return r.out;
  };
  const failures: string[] = [];
  const check = (ok: boolean, what: string): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} browser compile: ${what}`);
    if (!ok) failures.push(what);
  };

  writeFileSync(
    join(app, 'package.json'),
    `${JSON.stringify({ name: 'browser-compile', version: '1.0.0', private: true, type: 'module' }, null, 2)}\n`,
  );
  must('npm', [
    'install',
    '--silent',
    '--no-audit',
    '--no-fund',
    tarball,
    ...dependencies,
    `${WASM_PACKAGE}@${typescriptVersion}`,
  ]);
  const cases = journeyCases(repo);
  writeFileSync(join(app, 'src', 'cases.json'), `${JSON.stringify(cases)}\n`);
  const expected = JSON.parse(
    must('node', [
      '--input-type=module',
      '-e',
      `import { readFileSync } from 'node:fs';
       import { compile } from 'typeshade/compiler';
       const cases = JSON.parse(readFileSync('src/cases.json', 'utf8'));
       console.log(JSON.stringify(cases.map((c) => compile(c.source, { fileName: c.name }).wgsl ?? null)));`,
    ]),
  ) as (string | null)[];
  check(
    expected.length === cases.length && expected.every((wgsl) => wgsl !== null),
    `Node compiles the ${cases.length} journey shaders natively`,
  );

  must('npx', ['--no-install', 'vite', 'build', '--logLevel', 'error']);
  const assets = readdirSync(join(app, 'dist', 'assets'));
  check(
    assets.some((file) => file.endsWith('.wasm')),
    'vite build of the page that imports typeshade/wasm emits tsc.wasm',
  );
  const bun = spawnSync('bunx', ['--version'], { encoding: 'utf8' }).status === 0;
  const plainBuild = bun
    ? run('bunx', [
        '--bun',
        'vite',
        'build',
        '--config',
        'vite.plain.config.ts',
        '--logLevel',
        'error',
      ])
    : run('npx', [
        '--no-install',
        'vite',
        'build',
        '--config',
        'vite.plain.config.ts',
        '--logLevel',
        'error',
      ]);
  check(
    plainBuild.ok,
    `${bun ? '`bunx --bun vite build`' : '`vite build`'} compiles the page's shader module with the plugin (${plainBuild.out.trim().slice(0, 300)})`,
  );
  check(
    plainBuild.ok &&
      !readdirSync(join(app, 'dist-plain', 'assets')).some((f) => f.endsWith('.wasm')),
    'the build of a page that never imports typeshade/wasm holds no .wasm file',
  );

  const browser = await chromium.launch(browserSettings.launch);
  try {
    const built = async (csp: string | undefined): Promise<PageResult> => {
      const { server, url } = await serve(join(app, 'dist'), csp);
      try {
        return await pageResult<PageResult>(browser, `${url}/index.html`, '__result');
      } finally {
        server.close();
      }
    };
    const same = (got: readonly (string | null)[] | undefined): boolean =>
      got !== undefined && JSON.stringify(got) === JSON.stringify(expected);
    const holds = (result: PageResult, where: string): void => {
      check(
        result.before?.[0] === NOT_INITIALIZED,
        `${where}: compile() before initCompiler() gives TS8081 (${result.before?.join('; ') ?? result.error})`,
      );
      check(result.shared === true, `${where}: two initCompiler() calls share one promise`);
      check(
        same(result.main),
        `${where}: the main thread compiles ${cases.length} shaders as Node does (init ${result.initMs?.toFixed(0)} ms, first pass ${result.firstPassMs?.toFixed(0)} ms${result.initError === undefined ? '' : `; ${result.initError}`})`,
      );
      check(
        result.deep?.[0] === TOO_DEEP &&
          result.afterDeep?.[0] === RESTARTING &&
          result.recovered === true,
        `${where}: a source that nests too deeply gets its own TS8081, the main thread starts again in the background, and compile() runs after initCompiler() (${JSON.stringify([result.deep, result.afterDeep, result.recovered])})`,
      );
      check(
        result.worker?.deep?.[0] === TOO_DEEP && result.worker.afterDeep === expected[0],
        `${where}: in a Worker the next compile() after that source runs (${JSON.stringify(result.worker?.deep)})`,
      );
      check(
        same(result.worker?.outputs),
        `${where}: a module Worker compiles them as Node does (init ${result.worker?.initMs?.toFixed(0)} ms${result.worker?.error === undefined ? '' : `; ${result.worker.error}`})`,
      );
    };

    holds(await built(undefined), 'vite build');
    holds(
      await built("script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'"),
      "vite build, CSP with 'wasm-unsafe-eval'",
    );
    const refused = await built("script-src 'self'; worker-src 'self'");
    check(
      refused.initError === CSP_REFUSED,
      `vite build, CSP without 'wasm-unsafe-eval': initCompiler() names it (${refused.initError ?? refused.error})`,
    );

    const { server, url } = await serve(join(app, 'dist-plain'), undefined);
    try {
      const plain = await pageResult<{ double: number; refused: readonly string[] }>(
        browser,
        `${url}/plain.html`,
        '__plain',
      );
      check(
        plain.double === 4 && plain.refused[0] === NOT_INITIALIZED,
        `the plain page runs its shader module and gets TS8081 from compile() (${JSON.stringify(plain)})`,
      );
    } finally {
      server.close();
    }

    const vite = (await import(
      pathToFileURL(join(app, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href
    )) as typeof import('vite');
    const dev = await vite.createServer({ root: app, logLevel: 'error', server: { port: 0 } });
    try {
      await dev.listen();
      const devUrl = dev.resolvedUrls?.local[0] ?? '';
      holds(await pageResult<PageResult>(browser, devUrl, '__result'), 'vite dev');
    } finally {
      await dev.close();
    }
  } finally {
    await browser.close();
  }
  console.log(`browser compile: ${((performance.now() - started) / 1000).toFixed(1)} s`);
  return failures.length === 0 ? 0 : 1;
}
