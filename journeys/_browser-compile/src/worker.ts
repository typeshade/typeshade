import { compile } from 'typeshade/compiler';
import { initCompiler } from 'typeshade/wasm';
import cases from './cases.json';
import { deepSource } from './deep.js';

interface Case {
  readonly name: string;
  readonly source: string;
}

async function run(): Promise<unknown> {
  const started = performance.now();
  await initCompiler();
  const initMs = performance.now() - started;
  const outputs = (cases as readonly Case[]).map(
    (c) => compile(c.source, { fileName: c.name }).wgsl ?? null,
  );
  const deep = compile(deepSource()).diagnostics.map((d) => `${d.code} ${d.message}`);
  const afterDeep = compile(cases[0]!.source, { fileName: cases[0]!.name }).wgsl ?? null;
  return { initMs, outputs, deep, afterDeep };
}

run().then(
  (result) => postMessage(result),
  (error: unknown) => postMessage({ error: String(error) }),
);
