import { collectModuleConsts as collect } from '../module-const.js';
import { foldingInDoubles } from '../typed-float-lit.js';

export const collectModuleConsts = (
  ...args: Parameters<typeof collect>
): ReturnType<typeof collect> => foldingInDoubles(() => collect(...args));
