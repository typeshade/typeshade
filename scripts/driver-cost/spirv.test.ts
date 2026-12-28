import { describe, expect, test } from 'bun:test';
import { parseSpirvDump } from './spirv.js';

const dump = `/* Dumped SPIRV disassembly */
; SPIR-V
               OpEntryPoint Fragment %19 "dawn_entry_point_66" %5
               OpDecorate %1 DescriptorSet 0
               OpDecorate %1 Binding 3
               OpDecorate %2 DescriptorSet 1
               OpDecorate %2 Binding 0
               OpDecorate %3 DescriptorSet 1
               OpDecorate %3 Binding 1
               OpDecorate %4 DescriptorSet 1
               OpDecorate %4 Binding 2
               OpDecorate %5 Location 0
      %float = OpTypeFloat 32
     %struct = OpTypeStruct %float
%ptr_storage = OpTypePointer StorageBuffer %struct
    %sampled = OpTypeImage %float 2D 0 0 0 1 Unknown
     %stored = OpTypeImage %float 2D 0 0 0 2 Rgba8
    %sampler = OpTypeSampler
  %ptr_image = OpTypePointer UniformConstant %sampled
 %ptr_stored = OpTypePointer UniformConstant %stored
%ptr_sampler = OpTypePointer UniformConstant %sampler
          %1 = OpVariable %ptr_storage StorageBuffer
          %2 = OpVariable %ptr_image UniformConstant
          %3 = OpVariable %ptr_sampler UniformConstant
          %4 = OpVariable %ptr_stored UniformConstant
`;

describe('parseSpirvDump', () => {
  test('reads the stage, the entry name and each descriptor', () => {
    const module = parseSpirvDump(dump)!;
    expect(module.stage).toBe('fragment');
    expect(module.entry).toBe('dawn_entry_point_66');
    expect(module.text.startsWith('; SPIR-V')).toBe(true);
    expect(module.bindings).toEqual([
      { set: 0, binding: 3, descriptor: 7 },
      { set: 1, binding: 0, descriptor: 2 },
      { set: 1, binding: 1, descriptor: 0 },
      { set: 1, binding: 2, descriptor: 3 },
    ]);
  });

  test('passes over a dump that is no SPIR-V', () => {
    expect(parseSpirvDump('// Dumped WGSL:\nfn f() {}')).toBeUndefined();
  });
});
