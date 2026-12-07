import { pipelineOf, UNIFORM_COLOUR, UNIFORM_ENTRY } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const unknownTopology: ConformanceCase = {
  name: 'a render pipeline with a topology that WebGPU does not have is refused',
  covers: ['createRenderPipeline', 'pushValidationScope', 'popValidationScope'],
  async run(device) {
    device.pushValidationScope();
    const refused = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
      topology: 'triangle-fan',
    }).then(
      () => 0,
      () => 1,
    );
    const error = await device.popValidationScope();
    return { got: [refused, error === null ? 0 : 1], want: [1, 0] };
  },
};
