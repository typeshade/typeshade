import { fuseSlot } from './fuse-scope.js';

export type Executor = Pick<typeof import('./fuse-inorder.js'), 'runPlan'>;

const inOrder = (): Promise<Executor> => import('./fuse-inorder.js');

let loaded:
  { readonly load: () => Promise<Executor>; readonly executor: Promise<Executor> } | undefined;

export const loadExecutor = (): Promise<Executor> => {
  const load = fuseSlot.planner ?? inOrder;
  if (loaded?.load === load) return loaded.executor;
  const attempt = { load, executor: load() };
  loaded = attempt;
  attempt.executor.catch(() => {
    if (loaded === attempt) loaded = undefined;
  });
  return attempt.executor;
};
