export type Executor = Pick<typeof import('./fuse-plan.js'), 'runPlan'>;

let loaded: Promise<Executor> | undefined;

export const loadExecutor = (): Promise<Executor> => (loaded ??= import('./fuse-plan.js'));
