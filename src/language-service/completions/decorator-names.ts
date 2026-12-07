import { ATTRIBUTE_DECORATORS, STAGE_DECORATORS } from '../../compiler/ts/decorated-form.js';

export const DECORATOR_NAMES: readonly string[] = [...STAGE_DECORATORS, ...ATTRIBUTE_DECORATORS];
