import type { DocTexts } from '../../types.js';

export const BARRIER_TEXTS: DocTexts = {
  textureBarrier:
    'Holds every invocation of the workgroup until all have arrived, ordering their writes to the TEXTURE address space. A statement, in a compute entry or a function it calls, in uniform control flow; not supported yet on the WebGL2 tier, where an entry that reaches a texture does not run as the pass program (Rule 8.24). Part of the `readonly_and_readwrite_storage_textures` WGSL language feature that `reflect().requiredLanguageFeatures` reports.',
  workgroupUniformLoad:
    "Reads one value out of workgroup memory with a barrier on each side, so every invocation of the workgroup gets the same one. Takes the place `w` in `workgroup<T>` memory, not storage, and returns its type. It cuts a phase on WebGL2 as a barrier does (Rule 8.24), and it carries a barrier's placement rules: a compute entry or a function it calls, in uniform control flow.",
  workgroupBarrier:
    'Waits until every invocation of the workgroup has reached this line, and makes every write to workgroup memory before it visible to every invocation after it. A statement, in a compute entry or a helper and never inside an `if` or `switch`. On WebGL2 it cuts a phase of the pass program, when the entry reaches no texture (Rule 8.24); the CPU oracle runs the workgroup in lockstep through `dispatch`.',
  storageBarrier:
    'Waits until every invocation of the workgroup has reached this line, and makes every write to storage before it visible to every invocation after it. A statement, in a compute entry or a helper and never inside an `if` or `switch`. On WebGL2 it cuts a phase of the pass program, when the entry reaches no texture (Rule 8.24); the CPU oracle runs the workgroup in lockstep through `dispatch`.',
};
