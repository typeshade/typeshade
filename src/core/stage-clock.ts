export type StageSink = (stage: string, ms: number) => void;

const nowMs = (): number => {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
};

export const stageTimer =
  (onStage: StageSink) =>
  <T>(name: string, run: () => T): T => {
    const t0 = nowMs();
    const out = run();
    onStage(name, nowMs() - t0);
    return out;
  };
