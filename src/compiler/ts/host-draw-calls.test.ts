import { describe, expect, it, vi } from 'bun:test';
import { array } from '../../runtime.js';
import { configure, kernelQueue, residentState } from '../../core/resident.js';
import { Call, FakeCanvas, load, reds, useCanvasFakes } from './host-draw-fixtures.js';

useCanvasFakes();

describe('the arguments of a draw are checked at the call', () => {
  it('refuses a disposed Buffer, and a Buffer for a binding that takes none', async () => {
    const m = await load();
    const show = m.show as Call;
    const gone = array([1]);
    gone.dispose();
    await expect(show(new FakeCanvas(1, 1), { data: gone, k: 1 })).rejects.toThrow(
      'This Buffer was disposed; make a new one with array().',
    );
    await expect(
      show(new FakeCanvas(1, 1), { data: new Float32Array(1), k: array([1]) }),
    ).rejects.toThrow('takes no Buffer: only a storage array with no size does.');
  });

  it('copies a host array at the call, so a change before the draw runs does not change the frame', async () => {
    const m = await load();
    const host = new Float32Array([1]);
    const c = new FakeCanvas(1, 1);
    const drawn = (m.show as Call)(c, { data: host, k: 1 });
    host[0] = 0;
    await drawn;
    expect(reds(c)).toEqual([255]);
  });
});

describe('a draw among the calls', () => {
  it('reads the Resident the calls before it wrote, with the values they wrote', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    const written = array(new Float32Array(2));
    void (m.fill as Call)(written, 1);
    const c = new FakeCanvas(2, 1);
    await (m.show as Call)(c, { data: written, k: 255 });
    expect(reds(c)).toEqual([0, 255]);
  });

  it('reads the host copy of a Resident on the CPU tier', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    const c = new FakeCanvas(2, 1);
    await (m.show as Call)(c, { data: array(new Float32Array([0.25, 0.5])), k: 1 });
    expect(reds(c)).toEqual([64, 128]);
  });

  it('runs the draws of one canvas in the order they were called', async () => {
    const m = await load();
    const c = new FakeCanvas(1, 1);
    const data = new Float32Array([1]);
    const first = (m.show as Call)(c, { data, k: 1 });
    const second = (m.show as Call)(c, { data, k: 0 });
    await Promise.all([first, second]);
    expect(reds(c)).toEqual([0]);
  });
});

describe('how a draw joins the calls', () => {
  it('submits the recorded calls first, and takes its place among them only for a Resident or a device owner', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    const show = m.show as Call;
    const submit = vi.spyOn(kernelQueue, 'submit');
    const run = vi.spyOn(kernelQueue, 'run');
    await show(new FakeCanvas(1, 1), { data: new Float32Array([1]), k: 1 });
    expect(submit).toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    await show(new FakeCanvas(1, 1), { data: array([1]), k: 1 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('brings a Resident up to date before the tier reads its host copy', async () => {
    const m = await load();
    configure({ prefer: ['cpu'] });
    const resident = array([1]);
    const sync = vi.spyOn(residentState(resident)!, 'sync');
    await (m.show as Call)(new FakeCanvas(1, 1), { data: resident, k: 1 });
    expect(sync).toHaveBeenCalled();
  });
});
