"use typeshade";

// ═══ typeshade/algorithms: scan, compaction and histogram (change 0072, §72) ═══
//
// The scan is two loops of one kernel function (proposal 0072, Amendment 1): the first writes the
// sum of each block of `x` into `sums`, the second writes each element's prefix within its block
// plus the sums of the blocks before it. Neither has a barrier, so every tier runs them and they
// join a fuse scope. The block is `ceil(x.length / sums.length)`, so a caller that passes a `sums`
// of about `sqrt(x.length)` elements pays about `2 * n * sqrt(n)` reads. A workgroup-memory scan
// is a later delivery (decision D6).
//
// Compaction writes at `i` and finds its source by a binary search over the inclusive count
// `offsets[k] + flags[k]`, since a scatter to `offsets[i]` is a write at an index two iterations
// could share, which runs on the CPU only (Rule 8.22, R3). The histogram scatters by atomics, as
// `examples/loop-reduction.shade.ts` does; it adds into `bins`, which the caller zeroes.

/**
 * Computes the exclusive prefix sum of `x`: `out[i]` is the sum of `x[0]` to `x[i - 1]`, so
 * `out[0]` is `0`.
 *
 * @param out - Receives the sums; it must be as long as `x`.
 * @param x - The numbers to add up.
 * @param sums - Scratch space for the block sums. It must have at least one element. About
 * `sqrt(x.length)` elements is a good size. Each output element reads about `sums.length + block`
 * values, where `block` is `ceil(x.length / sums.length)`. A larger `sums` takes more memory and
 * makes the scan slower, and a smaller one makes each block longer.
 * @remarks `sums` is overwritten, and its contents after the call have no meaning for the caller.
 * Sums that pass `2^32` wrap around.
 */
export function exclusiveScan(out: array<u32>, x: array<u32>, sums: array<u32>): void {
  const n = x.length;
  const block = (n + sums.length - 1) / sums.length;
  for (let j: u32 = 0; j < sums.length; j++) {
    let s: u32 = 0;
    const start = j * block;
    for (let k: u32 = 0; k < block; k++) {
      const t = start + k;
      if (t < n) s = s + x[t];
    }
    sums[j] = s;
  }
  for (let i: u32 = 0; i < out.length; i++) {
    const b = i / block;
    let s: u32 = 0;
    for (let k: u32 = 0; k < b; k++) s = s + sums[k];
    for (let t: u32 = b * block; t < i; t++) s = s + x[t];
    out[i] = s;
  }
}

/**
 * Computes the inclusive prefix sum of `x`: `out[i]` is the sum of `x[0]` to `x[i]`.
 *
 * @param out - Receives the sums; it must be as long as `x`.
 * @param x - The numbers to add up.
 * @param sums - Scratch space for the block sums. It must have at least one element. About
 * `sqrt(x.length)` elements is a good size. Each output element reads about `sums.length + block`
 * values, where `block` is `ceil(x.length / sums.length)`. A larger `sums` takes more memory and
 * makes the scan slower, and a smaller one makes each block longer.
 * @remarks `sums` is overwritten, and its contents after the call have no meaning for the caller.
 * Sums that pass `2^32` wrap around.
 */
export function inclusiveScan(out: array<u32>, x: array<u32>, sums: array<u32>): void {
  const n = x.length;
  const block = (n + sums.length - 1) / sums.length;
  for (let j: u32 = 0; j < sums.length; j++) {
    let s: u32 = 0;
    const start = j * block;
    for (let k: u32 = 0; k < block; k++) {
      const t = start + k;
      if (t < n) s = s + x[t];
    }
    sums[j] = s;
  }
  for (let i: u32 = 0; i < out.length; i++) {
    const b = i / block;
    let s: u32 = 0;
    for (let k: u32 = 0; k < b; k++) s = s + sums[k];
    for (let t: u32 = b * block; t <= i; t++) s = s + x[t];
    out[i] = s;
  }
}

/**
 * Packs the flagged elements of `x` to the front of `out`, in their original order, and fills the
 * rest of `out` with `0`.
 *
 * @param out - Receives the kept elements; it should be at least as long as the number of flags set
 * to 1. Positions after the last kept element are set to `0`.
 * @param x - The values to select from.
 * @param flags - One entry for each element of `x`: `1` keeps it, `0` drops it. It must be as long
 * as `x`.
 * @param offsets - The exclusive prefix sum of `flags`, for instance from `exclusiveScan`. It must
 * be as long as `x`.
 * @remarks `out[offsets[k]] = x[k]` for every `k` whose flag is `1`.
 */
export function compact(out: array<f32>, x: array<f32>, flags: array<u32>, offsets: array<u32>): void {
  const n = x.length;
  for (let i: u32 = 0; i < out.length; i++) {
    let lo: u32 = 0;
    let hi: u32 = n;
    while (lo < hi) {
      const mid = lo + (hi - lo) / 2;
      if (offsets[mid] + flags[mid] > i) hi = mid;
      else lo = mid + 1;
    }
    out[i] = lo < n ? x[lo] : 0.0;
  }
}

/**
 * Counts how many elements of `x` fall in each of `bins.length` equal-width bins over `[lo, hi)`,
 * and adds the counts to `bins`.
 *
 * @param bins - The counters, at least one. The call adds to them, so the caller must zero them
 * first.
 * @param x - The values to count.
 * @param lo - The lower edge of the first bin.
 * @param hi - The upper edge of the last bin; it must be larger than `lo`.
 * @remarks A value below `lo` counts in the first bin, and a value at or above `hi` counts in the
 * last. The bin of a value comes from
 * `f32(bins.length) / (hi - lo)` and a multiplication, so a value on or very near a bin edge can
 * fall in the neighbouring bin on another device. The counts always add up to `x.length`.
 */
export function histogram(bins: array<u32>, x: array<f32>, lo: f32, hi: f32): void {
  const top = bins.length - 1;
  const scale = f32(bins.length) / (hi - lo);
  for (let i: u32 = 0; i < x.length; i++) {
    const k = min(u32(max((x[i] - lo) * scale, 0.0)), top);
    bins[k] += 1;
  }
}
