import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/optimize.js';
import { startDebugSession } from '../../debug/session.js';
import { bothTake } from '../both-halves.js';
import { LEVELS } from '../direct-form.js';
import { withSharedApi } from '../../compiler/ts/program/session.js';
import { programOf } from './programs.js';

class Vec2 {
  constructor(
    public x: number,
    public y: number,
  ) {}
  get 0(): number {
    return this.x;
  }
  set 0(to: number) {
    this.x = to;
  }
  get 1(): number {
    return this.y;
  }
  set 1(to: number) {
    this.y = to;
  }
  set xy(to: Vec2) {
    [this.x, this.y] = [to.x, to.y];
  }
  set yx(to: Vec2) {
    [this.y, this.x] = [to.x, to.y];
  }
}

type Functions = Readonly<Record<string, () => unknown>>;

function asJavaScript(source: string): Functions {
  const { outputText } = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  );
  const exports: Record<string, () => unknown> = {};
  new Function('exports', 'vec2', 'f32', 'i32', outputText)(
    exports,
    (x: number, y: number) => new Vec2(x, y),
    Math.fround,
    Math.trunc,
  );
  return exports;
}

export interface Difference {
  readonly body: string;
  readonly engine: string;
  readonly got: unknown;
  readonly want: unknown;
}

export function differencesFromTypeScript(bodies: readonly string[]): Difference[] {
  const source = programOf(bodies);
  const { result } = bothTake(source);
  const wanted = asJavaScript(source);
  const engines = LEVELS.flatMap((level): (readonly [string, (name: string) => unknown])[] => {
    const module = optimizeAt(result.module, level);
    const tree = compileModule(module, { precision: 'f32' });
    const js = compileModuleJs(module, { precision: 'f32' });
    return [
      [`${level} tree`, (name) => tree.fns[name]!()],
      [`${level} js`, (name) => js.fns[name]!()],
      [
        `${level} stepped`,
        (name) => startDebugSession(module, name, [], { stopOnEntry: false }).result,
      ],
    ];
  });
  return bodies.flatMap((body, i) =>
    ['', '_runs'].flatMap((suffix) => {
      const name = `form${String(i)}${suffix}`;
      const want = wanted[name]!();
      return engines.flatMap(([engine, run]) => {
        const got = run(name);
        return Object.is(got, want) ? [] : [{ body, engine: engine + suffix, got, want }];
      });
    }),
  );
}

const resultsOf =
  (suffix: string) =>
  (bodies: readonly string[]): number[] => {
    const { result } = bothTake(programOf(bodies));
    const { fns } = compileModule(result.module, { precision: 'f32' });
    return bodies.map((_, i) => fns[`form${String(i)}${suffix}`]!() as number);
  };

export const valuesOf = resultsOf('');
export const runsOf = resultsOf('_runs');
