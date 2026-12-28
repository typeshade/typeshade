import { compile } from '../../src/compiler/ts/compile.js';
import {
  FORMS,
  orderedPrograms,
} from '../../src/compiler/ts/written-order-differential/programs.js';
import { compileModule } from '../../src/core/oracle.js';
import { optimizeAt } from '../../src/core/passes/opt/optimize.js';
import { typescriptModule } from '../../src/testing/typescript-value.js';

const count = Number(process.argv[2] ?? 60);
const shims = (): Record<string, unknown> => {
  const n = { count: 0 };
  return {
    n,
    abs: Math.abs,
    fract: (x: number) => x - Math.floor(x),
    atomicLoad: (at: typeof n) => at.count,
    atomicAdd: (at: typeof n, by: number) => (at.count += by) - by,
  };
};
const tally = { right: 0, wrong: 0, refused: 0 };
for (const form of Object.keys(FORMS))
  for (const [i, source] of orderedPrograms(form, count).entries()) {
    const result = compile(source);
    if (result.diagnostics.some((d) => d.category === 'error')) {
      tally.refused++;
      continue;
    }
    const want = typescriptModule(source, shims())['f']!() as number;
    const cpu = compileModule(optimizeAt(result.module, 'O2'), { precision: 'f32' });
    cpu.setBinding('n', 0);
    const got = cpu.fns['f']!() as number;
    if (Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want))) tally.right++;
    else {
      tally.wrong++;
      console.log(`${form} ${i}: ${got}, not ${want}`);
    }
  }
console.log(JSON.stringify(tally));
process.exit(0);
