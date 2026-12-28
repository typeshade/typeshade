import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { compile } from '../../src/compiler.js';
import { emitModule } from '../../src/core/emit.js';
import { wgslBackend } from '../../src/core/backends/wgsl.js';

const dir = resolve(process.argv[2]!);
const out = process.argv[3]!;
const levels = ['O0', 'O1', 'O2'] as const;
for (const level of levels) mkdirSync(join(out, level), { recursive: true });
for (const file of readdirSync(dir).filter(
  (f) => f.endsWith('.shade.ts') && !f.startsWith('lib-'),
)) {
  const fileName = join(dir, file);
  const r = compile(readFileSync(fileName, 'utf8'), {
    fileName,
    readDocument: (p) => (existsSync(p) ? readFileSync(p, 'utf8') : undefined),
  });
  if (r.module === undefined || r.wgsl === undefined) throw new Error(`${file} does not compile`);
  for (const level of levels)
    writeFileSync(
      join(out, level, file.replace('.shade.ts', '.wgsl')),
      emitModule(r.module, wgslBackend, undefined, level),
    );
  const same = r.wgsl === emitModule(r.module, wgslBackend, undefined, 'O2');
  console.log(file, r.wgsl.length, same ? '' : 'O2 differs from the default emit');
}
