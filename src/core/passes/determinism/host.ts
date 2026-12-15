/** One row of {@link hostDeterminism}: a host member whose result differs by tier on some
 *  input, where a rule settles the answer and one tier answers otherwise. A host member has no
 *  expression in a module, so no pass derives the row: a person writes it and a test holds it
 *  (Rule 11.5).
 *
 *  Exported from `typeshade`.
 */
export interface HostDeterminismEntry {
  /** A stable identifier, in kebab-case. */
  readonly id: string;
  /** Why the rows differ. Only `target` exists: a rule settles the answer, and one tier
   *  answers differently on some input (§38). */
  readonly kind: 'target';
  /** The host members as the API names them, for example `RenderPass.draw`. */
  readonly member: string;
  /** The input that makes the tiers part, in words. */
  readonly input: string;
  /** What each tier does on that input, in words. */
  readonly tiers: {
    readonly webgpu: string;
    readonly cpu: string;
    readonly webgl2: string;
  };
  /** Why, where that matters. */
  readonly note?: string;
  /** `held` where a test shows the behaviour of every tier. `open` where the row records a
   *  behaviour that only a real device can show. */
  readonly status: 'held' | 'open';
}

/** The defined divergences of the host members of `typeshade/runtime` between the tiers of a
 *  `Device`, as a list that a host reads. `compile().determinism` lists the operations of a
 *  module, and this list lists the host members. A test holds each row (Rule 11.5).
 *
 *  Exported from `typeshade`.
 */
export const hostDeterminism: readonly HostDeterminismEntry[] = [
  {
    id: 'draw-indirect-first-instance',
    kind: 'target',
    member: 'RenderPass.draw, RenderPipeline.draw',
    input: 'geometry.indirect, a record whose first instance is not 0',
    tiers: {
      webgpu:
        'draws nothing without the device feature indirect-first-instance; the host cannot see it, and the behaviour of a real device is not measured',
      cpu: 'draws the first instance',
      webgl2: 'draws the first instance',
    },
    note: 'WebGPU gives the host no way to see the record, so the runtime cannot refuse it.',
    status: 'open',
  },
];
