// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { packModule } from '../../compiler/ts/pack.js';
import type { GlTables } from '../../core/gl-tables.js';
import { loadForm } from '../../core/load-form.js';
import type { Pack } from '../../core/manifest-types.js';
import { recordingRhi } from '../../rhi/recording-rhi.js';
import { bothTake } from '../../testing/both-halves.js';
import { GlDrawing } from '../gl-draw/drawing.js';
import { GlProgramImpl } from './program.js';

const SOURCE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@vertex export function corner(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
@compute([1]) export function twice(g: builtin<"global_invocation_id">): void { xs[g.x] *= 2.; }
`;

const WHOLE = packModule(bothTake(SOURCE).result.module!);
const STATE = { targets: ['rgba8unorm'] } as const;

const lightOf = (importGl: () => Promise<{ readonly default: GlTables }>): Pack => {
  const places = { gl: 0, ...('glsl' in WHOLE ? { glsl: 0 } : {}) };
  return loadForm({ ...WHOLE, ...places } as unknown as Pack, 'a.shade.ts', importGl);
};
const programOf = (manifest: Pack): GlProgramImpl => {
  const drawing = new GlDrawing(recordingRhi().rhi);
  return new GlProgramImpl({ drawing } as unknown as GlProgramImpl['rt'], manifest);
};

describe('the WebGL2 tier loads the GLSL of a load form (change 0223)', () => {
  it('starts the load when the program loads, and render() and compute() wait for it', async () => {
    let arrive!: (module: { readonly default: GlTables }) => void;
    let asked = 0;
    const light = lightOf(() => {
      asked++;
      return new Promise((resolve) => (arrive = resolve));
    });
    const program = programOf(light);
    expect(asked).toBe(1);
    const settled: string[] = [];
    const render = program.render(STATE).then(() => settled.push('render'));
    const compute = program.compute('twice').then(() => settled.push('compute'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(settled).toEqual([]);
    arrive({ default: WHOLE.gl });
    await Promise.all([render, compute]);
    expect(settled.sort()).toEqual(['compute', 'render']);
    expect(asked).toBe(1);
  });

  it.each([
    ['render()', (p: GlProgramImpl): Promise<unknown> => p.render(STATE)],
    ['compute()', (p: GlProgramImpl): Promise<unknown> => p.compute('twice')],
  ])('rejects %s when the second module fails, and the next call can succeed', async (_n, call) => {
    let online = false;
    const program = programOf(
      lightOf(async () => {
        if (!online) throw new Error('offline');
        return { default: WHOLE.gl };
      }),
    );
    await expect(call(program)).rejects.toThrow('offline');
    online = true;
    expect(await call(program)).toBeDefined();
  });

  it.each([
    ['a Proxy', (p: Pack) => new Proxy(p, {})],
    ['Object.create', (p: Pack) => Object.create(p) as Pack],
  ])('finds the second module through %s', async (_name, wrap) => {
    const program = programOf(wrap(lightOf(async () => ({ default: WHOLE.gl }))));
    expect(await program.render(STATE)).toBeDefined();
    expect(await program.compute('twice')).toBeDefined();
  });

  const none = { none: 'the host says so' };
  const mine: GlTables = {
    vertices: { corner: none },
    draws: { paint: none },
    computes: { twice: none },
  };
  it.each([
    ['Object.create(program, { gl })', (p: Pack) => Object.create(p, { gl: { value: mine } })],
    [
      'a Proxy with its own get',
      (p: Pack) => new Proxy(p, { get: (t, k) => (k === 'gl' ? mine : Reflect.get(t, k)) }),
    ],
    ['Object.defineProperty', (p: Pack) => Object.defineProperty(p, 'gl', { value: mine })],
    ['an assignment', (p: Pack) => Object.assign(p, { gl: mine })],
  ] as readonly (readonly [string, (p: Pack) => Pack])[])(
    'uses the gl that the host puts over it with %s',
    async (_name, over) => {
      const program = programOf(over(lightOf(async () => ({ default: WHOLE.gl }))));
      await expect(program.render(STATE)).rejects.toThrow('the host says so');
      await expect(program.compute('twice')).rejects.toThrow('the host says so');
    },
  );
});
