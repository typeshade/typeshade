// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it, spyOn } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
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
declare const gain: override<f32>;
@vertex export function corner(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
@compute([1]) export function twice(g: builtin<"global_invocation_id">): void { xs[g.x] *= gain; }
`;

const BLUE = '@fragment export function blue(): vec4 { return vec4(0., 0., 0.75, 1.); }';
const WHOLE = packModule(bothTake(SOURCE).result.module!);
const TWO_COLORS = packModule(compile(SOURCE + BLUE, { fileName: 'two.shade.ts' }).module!);
const STATE = { fragment: 'paint', targets: ['rgba8unorm'] } as const;
const GAIN = { constants: { gain: 2 } };

const lightOf = (importGl: () => Promise<{ readonly default: GlTables }>, whole = WHOLE): Pack => {
  const places = { gl: 0, ...('glsl' in whole ? { glsl: 0 } : {}) };
  return loadForm({ ...whole, ...places } as unknown as Pack, 'a.shade.ts', importGl);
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
    const compute = program.compute('twice', GAIN).then(() => settled.push('compute'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(settled).toEqual([]);
    arrive({ default: WHOLE.gl });
    await Promise.all([render, compute]);
    expect(settled.sort()).toEqual(['compute', 'render']);
    expect(asked).toBe(1);
  });

  it.each([
    ['render()', (p: GlProgramImpl): Promise<unknown> => p.render(STATE)],
    ['compute()', (p: GlProgramImpl): Promise<unknown> => p.compute('twice', GAIN)],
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
    expect(await program.compute('twice', GAIN)).toBeDefined();
  });

  it('reads the options of a call at the call', async () => {
    const { rhi } = recordingRhi();
    const modules = spyOn(rhi, 'createShaderModule');
    const pipelines = spyOn(rhi, 'createRenderPipeline');
    const light = lightOf(async () => ({ default: TWO_COLORS.gl }), TWO_COLORS);
    const drawing = new GlDrawing(rhi);
    const program = new GlProgramImpl({ drawing } as unknown as GlProgramImpl['rt'], light);
    const blend = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: {} };
    const state = {
      fragment: 'paint',
      targets: [{ format: 'rgba8unorm', blend }],
    } as unknown as { fragment: string };
    const paint = program.render(state as never);
    state.fragment = 'blue';
    blend.color.dstFactor = 'zero';
    const blue = program.render(state as never);
    const constants = { gain: 2 };
    const two = program.compute('twice', { constants });
    constants.gain = 3;
    const three = program.compute('twice', { constants });
    await Promise.all([paint, blue, two, three]);
    expect(await two).toBe(await program.compute('twice', { constants: { gain: 2 } }));
    expect(await three).toBe(await program.compute('twice', { constants: { gain: 3 } }));
    expect(await two).not.toBe(await three);
    const fragments = modules.mock.calls
      .map(([text]) => String(text))
      .filter((t) => t.includes('_ret'));
    expect(fragments.map((t) => t.includes('0.75'))).toEqual([false, true]);
    expect(JSON.stringify(pipelines.mock.calls).match(/"dstFactor":"(?:one|zero)"/g)).toEqual([
      '"dstFactor":"one"',
      '"dstFactor":"zero"',
    ]);
  });

  it('reads a target with no blend at the call', async () => {
    const { rhi } = recordingRhi();
    const pipelines = spyOn(rhi, 'createRenderPipeline');
    const light = lightOf(async () => ({ default: WHOLE.gl }));
    const drawing = new GlDrawing(rhi);
    const program = new GlProgramImpl({ drawing } as unknown as GlProgramImpl['rt'], light);
    const target = { format: 'rgba8unorm' as const, writeMask: 1 };
    const drawn = program.render({ ...STATE, targets: [target] } as never);
    target.writeMask = 0;
    Object.assign(target, { blend: { color: { srcFactor: 'one' }, alpha: {} } });
    await drawn;
    const made = JSON.stringify(pipelines.mock.calls);
    expect(made).toContain('"writeMask":1');
    expect(made).not.toContain('srcFactor');
  });

  it('gives two calls in flight one pipeline', async () => {
    const program = programOf(lightOf(async () => ({ default: WHOLE.gl })));
    const renders = [program.render(STATE), program.render(STATE)];
    const computes = [program.compute('twice', GAIN), program.compute('twice', GAIN)];
    expect(renders[0]).toBe(renders[1]!);
    expect(program.render(STATE)).toBe(renders[0]!);
    await renders[0];
    expect(await computes[0]).toBe((await computes[1])!);
  });

  it('refuses at the call what needs no GLSL', async () => {
    const program = programOf(lightOf(() => new Promise(() => undefined)));
    const refused: readonly (readonly [Promise<unknown>, string])[] = [
      [program.render({ ...STATE, fragment: 'none' }), 'none'],
      [program.render({ ...STATE, multisample: { count: 4 } }), 'a multisampled target'],
      [program.render({ ...STATE, primitive: { topology: 'x' as never } }), 'not a topology'],
      [program.compute('none'), 'none'],
      [program.compute('twice', { constants: { loss: 1 } }), 'no override "loss"'],
    ];
    for (const [call, text] of refused) await expect(call).rejects.toThrow(text);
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
      await expect(program.compute('twice', GAIN)).rejects.toThrow('the host says so');
    },
  );
});
