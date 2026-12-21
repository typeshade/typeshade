import { beforeAll, vi } from 'bun:test';
import { warnDeprecated } from '../deprecation.js';

beforeAll(() => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  warnDeprecated('createRuntime()', '');
  warnDeprecated('runtime()', '');
  warn.mockRestore();
});
