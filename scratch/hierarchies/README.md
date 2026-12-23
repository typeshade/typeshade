# Generated class hierarchies of issue #3099

Scratch files. This branch never becomes a pull request.

`run.mjs` generates class hierarchies, runs each on the CPU oracle, Tint (WebGPU) and WebGL2 at
O0 and O2, and compares the values with the same classes in Node.

1. In the tree to test, apply `glsl-level.patch`. Without it the GLSL of O0 is the GLSL of O2.
2. Run `OUT=/tmp/a.json node --import ./scripts/node/register.mjs <path>/run.mjs "$PWD" 120 0`.
3. Run it again with the last argument `1000` for the second 120 programs.
4. Undo the patch.

The arguments are the tree, the number of programs and the first seed. Chromium is read from
`/opt/pw-browsers/chromium`. Each run takes about 45 seconds.

`compare.mjs <before.json> <after.json>` compares two runs of the same seeds.

`mangle-names-fuzz.mjs <seed> <count>` is the fuzz test of #3102. Run it from the root of the tree.

Results on #3068 at 2d861978: 240 programs, 228 right, 0 wrong, 12 refused (#3104). Results on main
c0d44d433, first 120: 22 right, 83 wrong, 15 refused.
