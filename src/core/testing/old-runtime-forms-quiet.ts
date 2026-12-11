import { beforeAll, vi } from 'vitest';
import { warnDeprecated } from '../deprecation.js';

beforeAll(() => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  warnDeprecated('createRuntime()', '');
  warnDeprecated('runtime()', '');
  warn.mockRestore();
});
