"use typeshade";

// Step 12. A function that takes an array and doubles each number. The loop runs on the GPU.
export function doubled(numbers: array<f32>) {
  for (let i = 0; i < numbers.length; i++) {
    numbers[i] = numbers[i] * 2.0;
  }
}
