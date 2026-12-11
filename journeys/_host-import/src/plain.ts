import { createDevice } from 'typeshade/runtime';
import { fs } from './terrain.shade.ts';

export const make = (): unknown => [createDevice, fs];
