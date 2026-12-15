import { SETTINGS, type FailingFiles, type Setting } from './run.js';

export function failuresOf(measured: Record<Setting, FailingFiles>): string[] {
  const failures: string[] = [];
  for (const setting of SETTINGS) {
    for (const file of Object.keys(measured[setting])) {
      failures.push(`${file}: errors under ${setting}`);
    }
  }
  return failures;
}
