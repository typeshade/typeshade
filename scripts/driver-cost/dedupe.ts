import { createHash } from 'node:crypto';
import type { Job } from './types.js';

export function jobKey(job: Job): string {
  return createHash('sha256').update(JSON.stringify(job)).digest('hex');
}

export function distinctJobs(jobs: readonly (Job | undefined)[]): Map<string, Job> {
  const distinct = new Map<string, Job>();
  for (const job of jobs) if (job !== undefined) distinct.set(jobKey(job), job);
  return distinct;
}
