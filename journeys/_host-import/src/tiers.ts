import { createDevice } from 'typeshade/runtime';
import { paint, scale, triple } from './tiers.shade.ts';

const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
console.log(device, scale, triple, paint);
