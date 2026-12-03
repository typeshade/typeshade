"use typeshade";

// Step 13. An image is a loop over its pixels. A pixel at an edge reads the nearest pixel inside the image.
export function blur(width: u32, height: u32, source: array<f32>, blurred: array<f32>) {
  for (let i = 0; i < width * height; i++) {
    const px = i32(i % width);
    const py = i32(i / width);
    let total = 0.0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = clamp(px + dx, 0, i32(width) - 1);
        const y = clamp(py + dy, 0, i32(height) - 1);
        total += source[u32(y) * width + u32(x)];
      }
    }
    blurred[i] = total / 9.0;
  }
}
