// Why: WGSL's i32 and u32 and GLSL ES 3.00's int and uint are all 32 bits wide.
const SHIFT_BITS = 32;

// Why: WGSL refuses a constant shift amount of 32 or more at shader creation, and GLSL ES 3.00 leaves the result undefined.
export function shiftAmountMessage(amount: number): string {
  return (
    `A shift amount must be between 0 and ${String(SHIFT_BITS - 1)}, got ${String(amount)}: ` +
    `a ${String(SHIFT_BITS)}-bit integer has no bit to shift into.`
  );
}

export function shiftAmountOutOfRange(amount: number): boolean {
  return amount < 0 || amount >= SHIFT_BITS;
}
