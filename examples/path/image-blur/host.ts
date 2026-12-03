// Step 13. The host calls the function with the size and the two arrays. The compiler runs its loop on the GPU.
// The painting and its blur are drawn side by side, the original on the left. See ATTRIBUTION.md.
import { blur } from './image-blur.shade.ts';
import { painting } from './painting.ts';

export async function run(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<void> {
  const { width, height, grey } = painting;
  const source = Float32Array.from(grey, (value) => value / 255);
  const blurred = new Float32Array(width * height);
  await blur(width, height, source, blurred);
  canvas.width = 2 * width;
  canvas.height = height;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const picture = context.createImageData(2 * width, height);
  for (let i = 0; i < width * height; i++) {
    const row = 2 * width * Math.floor(i / width);
    const left = Math.round(source[i]! * 255);
    const right = Math.round(blurred[i]! * 255);
    picture.data.set([left, left, left, 255], 4 * (row + (i % width)));
    picture.data.set([right, right, right, 255], 4 * (row + width + (i % width)));
  }
  context.putImageData(picture, 0, 0);
}
