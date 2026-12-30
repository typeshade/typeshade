import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { SHADE_DTS } from '../../../src/language-service/ambient.js';
import { TypeshadeTools } from '../../../src/mcp/tools.js';
import { Workspace } from '../../../src/mcp/workspace.js';
import { answer } from './answer.js';
import { followClientRoots } from './client-roots.js';
import { instructionsFor } from './instructions.js';
import { requireNativeProgram } from './native-program.js';
import { nodeFileSystem } from './node-file-system.js';
import { position, readOnly, source } from './schemas.js';

export interface ServerOptions {
  readonly roots: readonly string[];
  readonly cwd: string;
  readonly version: string;
  readonly compiler: string;
}

export function createServer(options: ServerOptions): McpServer {
  const explicit = options.roots.length > 0;
  const workspace = new Workspace(nodeFileSystem, explicit ? options.roots : [options.cwd]);
  const tools = new TypeshadeTools(workspace);
  const server = new McpServer(
    {
      name: 'typeshade',
      version: options.version,
      description: `Bundles the TypeShade compiler ${options.compiler}.`,
    },
    { instructions: instructionsFor(options.compiler) },
  );
  const ready = explicit ? Promise.resolve() : followClientRoots(server, workspace);
  const compiled = (run: () => string) =>
    answer(ready, async () => {
      await requireNativeProgram();
      return run();
    });

  server.registerTool(
    'check',
    {
      title: 'Check TypeShade files',
      description:
        'Report the errors and warnings in "use typeshade" shader files, exactly as the ' +
        'TypeShade editor plugin shows them, plus any target the WGSL or GLSL emitter refuses. ' +
        'Call it after every edit to a shader. Pass `file` (a file, or a directory to check ' +
        'every shader under it), `files`, or `source` to check text before writing it.',
      inputSchema: z.object({
        ...source,
        file: z
          .string()
          .optional()
          .describe('A shader file, or a directory whose "use typeshade" files are all checked.'),
        files: z.array(z.string()).optional().describe('Several files or directories.'),
      }),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.check(args)),
  );

  server.registerTool(
    'compile',
    {
      title: 'Compile a TypeShade file',
      description:
        'Compile one shader, with the shader files it imports, and show what the compiler ' +
        'emits: WGSL (the default), the GLSL ES 3.00 vertex and fragment programs, the ' +
        'reflection (bind groups, uniform layouts with byte offsets, entry points), or the ' +
        'determinism report (operations whose results may differ between GPUs).',
      inputSchema: z.object({
        ...source,
        targets: z
          .array(z.enum(['wgsl', 'glsl', 'reflection', 'determinism']))
          .optional()
          .describe('Which outputs to show. Default: ["wgsl"].'),
      }),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.compile(args)),
  );

  server.registerTool(
    'explain',
    {
      title: 'What a shader costs',
      description:
        'Report where the entry points of one shader spend their work, for WGSL and GLSL: how ' +
        'often each loop and function runs at most in one run (one pixel, vertex or ' +
        'invocation), who calls it, its math calls and arithmetic as emitted, the characters it ' +
        'adds to the emitted text, and the texture reads. The math calls and arithmetic of each ' +
        'entry are also given as written, with the cost of one run for each arm of the largest ' +
        'branches. Of the arms of a branch only the largest counts. Call it before and after an edit to compare the counts. The counts are not a time: they do not say what one ' +
        'operation costs, and not whether the result of the shader stayed the same. A shader ' +
        'with errors gets its errors and no report.',
      inputSchema: z.object(source),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.explain(args)),
  );

  server.registerTool(
    'hover',
    {
      title: 'Type of a name',
      description:
        "The TypeShade compiler's type and documentation for the name at a position in a shader " +
        "(the editor's hover). It knows what TypeScript cannot: `let x = 1.` is an f32, and a " +
        'resource shows its @group and @binding.',
      inputSchema: z.object(position),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.hover(args)),
  );

  server.registerTool(
    'definition',
    {
      title: 'Go to definition',
      description: 'Where the name at a position in a shader is declared.',
      inputSchema: z.object(position),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.definition(args)),
  );

  server.registerTool(
    'references',
    {
      title: 'Find references',
      description:
        'Every use of the name at a position, across all "use typeshade" files in the workspace.',
      inputSchema: z.object(position),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.references(args)),
  );

  server.registerTool(
    'outline',
    {
      title: 'Outline a shader',
      description:
        'The structs, resources (with their @group and @binding), constants, functions and entry ' +
        'points of one shader file, each with its type and line range.',
      inputSchema: z.object({ file: position.file }),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.outline(args)),
  );

  server.registerTool(
    'docs',
    {
      title: 'TypeShade vocabulary',
      description:
        'Look up a TypeShade type, builtin function, constant, attribute, builtin id or Math ' +
        'member: its meaning and every overload signature. An unknown name (say, a GLSL or HLSL ' +
        'spelling) gets the nearest TypeShade names. With no name, lists the whole vocabulary.',
      inputSchema: z.object({
        name: z
          .string()
          .optional()
          .describe(
            'For example "mix", "vec3", "textureSample", "builtin", "position", "Math.sin".',
          ),
      }),
      annotations: readOnly,
    },
    async (args) => answer(ready, () => tools.docs(args)),
  );

  server.registerTool(
    'run',
    {
      title: 'Run a shader function on the CPU',
      description:
        'Run one function of a shader on the TypeShade CPU interpreter and show what it returns, ' +
        'at f32 precision like a GPU. A helper takes positional `args`; an entry point takes ' +
        '`invocation` (builtin inputs by builtin id, such as {"position": [100.5, 50.5, 0, 1]} ' +
        'or {"global_invocation_id": [3, 0, 0]}, and location inputs under "inputs"). Uniform ' +
        'and storage values go in `bindings` by name. Values: a number or boolean for a scalar, ' +
        'a flat array for a vector or column-major matrix, an object for a struct. `breakpoints` ' +
        'lists lines at which to report every local. Each console.log (or info, debug, warn, ' +
        'error) the run makes is printed under the result, with its line.',
      inputSchema: z.object({
        ...source,
        function: z.string().describe('The function to run: an entry point or a helper.'),
        args: z.array(z.unknown()).optional().describe('Positional arguments, for a helper.'),
        invocation: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('An entry point\'s inputs by builtin id, plus "inputs" and "dispatch".'),
        bindings: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('Uniform and storage values by declared name. Omitted ones read as zero.'),
        precision: z
          .enum(['f32', 'f64'])
          .optional()
          .describe('f32 (default) is what a GPU computes; f64 is the math without f32 rounding.'),
        breakpoints: z
          .array(z.number().int().min(1))
          .optional()
          .describe(
            '1-based lines of the file or source given, at which to stop and report the locals.',
          ),
        gpuStubs: z
          .boolean()
          .optional()
          .describe('Let derivatives and texture reads return placeholders instead of failing.'),
      }),
      annotations: readOnly,
    },
    async (args) => compiled(() => tools.run(args)),
  );

  server.registerResource(
    'ambient-declarations',
    'typeshade://ambient/shade.d.ts',
    {
      title: 'TypeShade ambient declarations',
      description:
        'Every type, builtin and attribute a "use typeshade" file can name, as the TypeScript ' +
        'declarations the language service checks against (about 2600 lines).',
      mimeType: 'text/plain',
    },
    async (uri) => ({ contents: [{ uri: uri.href, text: SHADE_DTS }] }),
  );

  return server;
}
