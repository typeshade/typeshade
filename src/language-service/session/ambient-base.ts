import { createFileSystem } from 'typescript/fs';
import type { API, Snapshot } from 'typescript/sync';
import { TYPESHADE_COMPILER_OPTIONS } from './compiler-options.js';
import { AMBIENT_PROGRAM_PATH } from './program-paths.js';
import type { Pooled, SnapshotPool } from './snapshot-pool.js';

class AmbientBase implements Pooled {
  constructor(
    readonly api: API,
    readonly snapshot: Snapshot,
    private readonly forgetMe: () => void,
  ) {}

  dispose(): void {
    this.forgetMe();
    this.snapshot.dispose();
  }

  drop(): void {
    this.forgetMe();
  }
}

export class AmbientBases {
  private readonly bases = new Map<string, AmbientBase>();

  constructor(private readonly pool: SnapshotPool) {}

  baseOn(api: API, ambientText: string): Snapshot {
    const known = this.bases.get(ambientText);
    if (known?.api === api && !known.snapshot.isDisposed()) {
      this.pool.touch(api, known);
      return known.snapshot;
    }
    const snapshot = api.createSnapshot({
      fileSystem: createFileSystem([[AMBIENT_PROGRAM_PATH, ambientText]]),
      createPrograms: [
        { rootFiles: [AMBIENT_PROGRAM_PATH], compilerOptions: TYPESHADE_COMPILER_OPTIONS },
      ],
    });
    const base = new AmbientBase(api, snapshot, () => this.bases.delete(ambientText));
    this.bases.set(ambientText, base);
    this.pool.touch(api, base);
    return snapshot;
  }
}
