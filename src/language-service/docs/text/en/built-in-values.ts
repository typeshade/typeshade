import type { DocTexts } from '../types.js';

export const BUILTIN_VALUE_TEXTS: DocTexts = {
  vertex_index: 'The index of the current vertex within its draw call.',
  instance_index: 'The index of the current instance within its draw call.',
  position:
    "The vertex's clip-space position (vertex output) or the fragment's window-space position (fragment input).",
  front_facing: 'Whether the current fragment belongs to a front-facing primitive.',
  frag_depth: "Overrides the fragment's depth value.",
  sample_index: 'The index of the sample currently being processed, under multisampling.',
  sample_mask: 'The set of samples covered by the current fragment invocation.',
  primitive_index:
    'The index of the primitive the current fragment belongs to. Needs `enable primitive_index;`, which the use derives.',
  local_invocation_id: "The current invocation's id within its workgroup, as a 3-component vector.",
  local_invocation_index: "The current invocation's flattened index within its workgroup.",
  global_invocation_id: "The current invocation's id across the entire compute dispatch.",
  workgroup_id: "The id of the current invocation's workgroup within the dispatch.",
  num_workgroups: 'The number of workgroups dispatched, as given to the dispatch call.',
  subgroup_invocation_id: "The current invocation's index within its subgroup.",
  subgroup_size: 'The number of invocations in the current subgroup.',
  subgroup_id:
    "The current subgroup's index within its workgroup. Compute stage only; on the CPU oracle and on WebGL2 a subgroup is one invocation, so it is the local invocation index.",
  num_subgroups:
    'The number of subgroups in the current workgroup. Compute stage only; on the CPU oracle and on WebGL2 a subgroup is one invocation, so it is the workgroup size.',
  clip_distances:
    "Per-vertex clip distances against the pipeline's enabled user clip planes: a vertex output of `array<f32, N>` with N from 1 to 8. Needs `enable clip_distances;`, which the use derives.",
};
