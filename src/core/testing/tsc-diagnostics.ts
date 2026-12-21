// The diagnostics `tsc` reports for a program, computed on a worker thread so that the test
// that asked keeps its event loop. Test support only: `tsconfig.json` excludes it from dist/.
//
// Why a thread (2026-10-27, pull request #783): a host-view test builds a program over the
// DOM lib with `ts.createProgram` and reads `getPreEmitDiagnostics`, which is 20–37 s of
// synchronous work on a loaded CI runner. Vitest's worker had to answer an RPC of the main
// process within 60 s (birpc), and a body that blocked its event loop longer failed the job
// with every test passed. `bun test` has no such RPC: on 2026-12-21 one synchronous test of
// 65 s and 70 synchronous tests of 1 s passed under `bun test --parallel=2`, so the thread is no
// longer needed for that. It stays: removing it is a larger change.
import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import type ts from 'typescript';

/** One diagnostic, as the thread reports it: `line` counts from 1 in `fileName`. */
export interface TscDiagnostic {
  readonly code: number;
  readonly fileName?: string;
  readonly line?: number;
  readonly message: string;
}

// The `typescript` the test itself imports: on CI's TypeScript legs that is the swapped
// version, and the thread must read the same one.
const TYPESCRIPT = createRequire(import.meta.url).resolve('typescript');

const PROGRAM = `
const { parentPort, workerData } = require('node:worker_threads');
const ts = require(workerData.typescript);
const program = ts.createProgram(workerData.rootNames, workerData.options);
parentPort.postMessage(
  ts.getPreEmitDiagnostics(program).map((d) => ({
    code: d.code,
    fileName: d.file?.fileName,
    line: d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : undefined,
    message: ts.flattenDiagnosticMessageText(d.messageText, ' '),
  })),
);
`;

/** `ts.getPreEmitDiagnostics(ts.createProgram(rootNames, options))`, on a worker thread. The
 *  files are read from disk there, so write them before calling. */
export function tscDiagnostics(
  rootNames: readonly string[],
  options: ts.CompilerOptions,
): Promise<TscDiagnostic[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(PROGRAM, {
      eval: true,
      workerData: { typescript: TYPESCRIPT, rootNames: [...rootNames], options },
    });
    worker.once('message', (diagnostics: TscDiagnostic[]) => {
      resolve(diagnostics);
      void worker.terminate();
    });
    worker.once('error', (e) => {
      reject(e);
      void worker.terminate();
    });
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`the tsc thread exited with code ${code}`));
    });
  });
}
