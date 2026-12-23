import { i32T, u32T, type ShaderType } from '../../core/ir/types.js';

export const FIXED_LITERAL_KINDS: Readonly<Record<string, Readonly<Record<number, ShaderType>>>> = {
  ldexp: { 1: i32T },
  extractBits: { 1: u32T, 2: u32T },
  insertBits: { 2: u32T, 3: u32T },
};
