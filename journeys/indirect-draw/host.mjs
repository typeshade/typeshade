// The indirect-draw journey's host (change 0185, step I3): a compute entry writes a draw record and
// a later pass of the same frame draws from it, on the runtime's public exports alone. It calls
// nothing on a WebGPU object, and the harness fails the journey on any other import or any WebGPU
// call in this file.
//
// `run` makes a device of one tier and returns what it saw, as plain data:
//
// - `record` and `recordIndexed`: the words that the compute entries wrote, read back after the draw;
// - `indirect` and `indirectIndexed`: the 16 by 12 pixels of a draw that reads that record, in one
//   frame with the dispatch and with no read between them;
// - `direct` and `directIndexed`: the pixels of the direct draw with the same numbers.

import { createDevice } from 'typeshade/runtime';

const IDENTITY = Uint16Array.from({ length: 48 }, (_, i) => i);

export async function run({ tier, program }) {
  const dev = await createDevice({ prefer: [tier] });
  const pipeline = await dev.load(program).render({ targets: ['rgba8unorm'] });
  const directWriter = await dev.load(program).compute('writeDirectRecord');
  const indexedWriter = await dev.load(program).compute('writeIndexedRecord');

  const paint = async (record, writer, geometry) => {
    const target = dev.texture({ size: [16, 12], format: 'rgba8unorm' });
    const f = dev.frame();
    if (record !== undefined) f.dispatch(writer, { rec: record }, 1);
    f.pass({ color: [target] }, (p) => p.draw(pipeline, {}, geometry));
    await f.submit();
    return [...(await target.read())];
  };

  const recordA = dev.array(new Uint32Array(4));
  const recordB = dev.array(new Uint32Array(5));
  const seen = { tier: dev.tier };
  seen.indirect = await paint(recordA, directWriter, { indirect: recordA });
  seen.indirectIndexed = await paint(recordB, indexedWriter, {
    indirect: recordB,
    indices: IDENTITY,
  });
  seen.record = [...(await recordA.read())];
  seen.recordIndexed = [...(await recordB.read())];
  seen.direct = await paint(undefined, undefined, { count: 18, instances: 2, firstVertex: 6 });
  seen.directIndexed = await paint(undefined, undefined, {
    count: 12,
    instances: 2,
    indices: IDENTITY,
    firstIndex: 6,
    baseVertex: 6,
  });
  return seen;
}
