export const RUNNABLE_TEST_ROOTS: readonly string[] = [
  'src/',
  'scripts/',
  'examples/',
  'packages/',
];

export const isRunnableTest = (path: string): boolean =>
  path.endsWith('.test.ts') &&
  RUNNABLE_TEST_ROOTS.some((root) => path.startsWith(root)) &&
  !path.split('/').includes('node_modules');
