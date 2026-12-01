/** {@link DebugLaunchConfig} as JSON Schema, for an IDE extension to contribute as its
 *  `launch.json` shape without restating it.
 *
 *  It is a value rather than a file on disk on purpose: a contributed schema that is a copy
 *  drifts from the resolver the first time either moves, and `config.test.ts` holds this one
 *  to the resolver by checking that its property set and the interface's agree.
 *
 *  Exported from `typeshade/debug`.
 */
export const DEBUG_LAUNCH_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  required: ['entry'],
  additionalProperties: false,
  properties: {
    type: { type: 'string', const: 'typeshade', description: 'The debug type.' },
    request: { type: 'string', const: 'launch', description: 'Always a launch.' },
    name: { type: 'string', description: "This configuration's display name." },
    program: { type: 'string', description: 'The .shade.ts file to debug.' },
    entry: { type: 'string', description: 'The entry point to invoke, by name.' },
    stopOnEntry: {
      type: 'boolean',
      default: true,
      description: 'Stop before the first statement instead of running to a breakpoint.',
    },
    maxSteps: {
      type: 'integer',
      minimum: 1,
      description: 'Statement events allowed for the whole session. Omitted, the run is unbounded.',
    },
    precision: {
      type: 'string',
      enum: ['f32', 'f64'],
      default: 'f32',
      description: 'f32 is what the GPU computes; f64 is the algebra reference.',
    },
    derivatives: {
      type: 'string',
      enum: ['zero'],
      description: 'How dpdx/dpdy/fwidth read. Omitted, a derivative throws.',
    },
    invocation: {
      type: 'object',
      description: 'This invocation\'s inputs: builtins by WGSL id, the rest under "inputs".',
      properties: {
        inputs: { type: 'object', description: '@location inputs by name.' },
        dispatch: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'number', exclusiveMinimum: 0 },
          default: [1, 1, 1],
          description: 'Workgroups in the dispatch, [x, y, z]. What num_workgroups reads.',
        },
      },
      additionalProperties: true,
    },
    bindings: {
      type: 'object',
      description: 'Uniform and storage values by declared name.',
    },
    breakpoints: {
      type: 'array',
      description: 'Breakpoints to arm before the run starts.',
      items: {
        type: 'object',
        required: ['line'],
        properties: {
          file: { type: 'string' },
          line: { type: 'number', description: 'Zero-based.' },
        },
      },
    },
  },
});
