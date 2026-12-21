// The host of change 0198 (Decision 4): one await before the first compile(), then compile()
// runs synchronously, on the main thread and in a module Worker.
import { compile } from 'typeshade/compiler';
import { initCompiler } from 'typeshade/wasm';
import cases from './cases.json';
import { deepSource } from './deep.js';

interface Case {
  readonly name: string;
  readonly source: string;
}

const all = cases as readonly Case[];
const outputs = (): (string | null)[] =>
  all.map((c) => compile(c.source, { fileName: c.name }).wgsl ?? null);

const messages = (source: string): string[] =>
  compile(source).diagnostics.map((d) => `${d.code} ${d.message}`);

function inWorker(): Promise<unknown> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve) => {
    worker.onmessage = (event) => {
      resolve(event.data);
      worker.terminate();
    };
    worker.onerror = (event) => {
      resolve({ error: event.message });
      worker.terminate();
    };
  });
}

async function run(): Promise<unknown> {
  const before = compile(all[0]!.source).diagnostics.map((d) => `${d.code} ${d.message}`);
  const started = performance.now();
  const first = initCompiler();
  const shared = first === initCompiler();
  try {
    await first;
  } catch (error) {
    return { before, shared, initError: (error as Error).message };
  }
  const initMs = performance.now() - started;
  const compiled = performance.now();
  const main = outputs();
  const firstPassMs = performance.now() - compiled;
  const deep = messages(deepSource());
  const afterDeep = messages(all[0]!.source);
  await initCompiler();
  const recovered = compile(all[0]!.source, { fileName: all[0]!.name }).wgsl === main[0];
  return {
    before,
    shared,
    initMs,
    firstPassMs,
    main,
    deep,
    afterDeep,
    recovered,
    worker: await inWorker(),
  };
}

run().then(
  (result) => Object.assign(window, { __result: result }),
  (error: unknown) => Object.assign(window, { __result: { error: String(error) } }),
);
