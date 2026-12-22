export function notMigrated(task: string): never {
  throw new Error(`not migrated yet: ${task}`);
}
