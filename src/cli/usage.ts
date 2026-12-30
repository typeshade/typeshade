export const USAGE = `Usage: typeshade check [options] [paths...]
       typeshade sync [--check] [--allow-empty] [paths...]
       typeshade init [--project <host-tsconfig.json>] [--agents | --no-agents] [directory]
       typeshade migrate [--check] [paths...]
       typeshade explain [--format <text|json>] [--driver fxc] <paths...>
       typeshade explain --driver fxc [--browser <path>] [--host <file>] <paths...>
       typeshade explain --against <report.json> <paths...>
       typeshade results [--format <text|json>] [--inputs <inputs.json>]
                         [--host <file>] <paths...>
       typeshade results --against <results.json> <paths...>

Checks "use typeshade" files the way the editor does, and runs the WGSL and GLSL
backends the way compile() does. A directory is searched for *.shade.ts files
(node_modules, dist and .git are skipped, and so is a path a .gitignore excludes);
a file is checked whatever its name. With no path, the working directory is searched.

The .gitignore files are read as Git reads them: from the root of the repository (the
nearest directory with a .git) down to each directory searched. A path named on the
command line is searched even when a .gitignore excludes it. .git/info/exclude and the
global ignore file are not read. A symbolic link to a directory that no .gitignore
excludes is followed.

sync writes the host view of each *.shade.ts beside it, name.shade.typeshade.ts,
which a host tsconfig with moduleSuffixes [".typeshade", ""] reads for an import of
the module (the Vite plugin rewrites them as modules change). Run it before tsc on
a clean checkout; its home is the "prepare" script. With --check it writes
nothing and fails when a view is missing or stale.

migrate rewrites each *.shade.ts to the language's own forms (changes 0130,
0135 and 0137): a stage attribute for each stage call ("@vertex export function
vs" for "export const vs = vertex(function vs"), a named entry for an "export
default" one, an attribute type for each @builtin or @location, builtin<N> for
a built-in value's written type that WGSL fixes ("builtin<"vertex_index">" for
"builtin<"vertex_index", u32>"), "v: T" for "v: inout<T>", and no "!" on
a field or a local. It keeps every other byte and
names, by line, a form it leaves as written. With --check it writes nothing and
fails when a file would
change.

explain reports, for each entry of a file and for WGSL and GLSL, the loops with
their turns and why each stays a loop, and how often each function runs at most
in one run of the entry, with the lines that call it. It counts math calls and
arithmetic: of the entry as written and as emitted, of each function and of one
turn of each loop. An operation on a vector counts as one, and a "+" marks a number
that counts a loop with unknown turns, or a recursion, once. Of the arms of a branch
only the largest counts. Two separate branches both count, also when their conditions
exclude each other. A target that computes both arms of a branch has a line that says
so. The rows by branch show what one run costs when it takes one arm each time.
The order of the operations is not the order of the time on a GPU: a driver compiles
the text again and can write a branch as a choice of two values, and a GPU can run
both arms for neighbouring pixels.

It also gives the characters that each function adds to the emitted text, before
any minifier; inlined text belongs to the function that holds it in the source.
For the texture reads of one run it gives two bounds, at least and at most. A
number that the compiler does not have is "unknown", with its line and reason. The
report gives no milliseconds, except the link time that --driver asks for, and it
gives no advice: a driver may still unroll a loop that TypeShade keeps.

With --driver fxc, on Windows, explain also links each @vertex and @fragment entry
as WebGL2 does there, through Direct3D 11. It gives the link time on this machine
and the instruction slots of FXC, Microsoft's shader compiler. An instruction slot
is FXC's own unit, not a time on a GPU. The count uses the flags that the link
tries first; when the link had to try other flags, the count describes another
compile.

The command starts a browser with no window and a new profile: Microsoft Edge, or
the Chromium that --browser names by the path of its executable (Chrome, Edge, or
the Chromium of Playwright). It starts Windows PowerShell once for the version of
the browser and once for each count. With a new profile, a Chromium would try a
sign-in to Windows with an empty password, and Windows counts each failure. The
command writes into the profile that this was done, so no sign-in is tried. One
launch links the programs of all files, one after the other. It starts no new link
after 1 minute, and the next launch takes the programs that are left. The limit is
5 minutes for a launch and 5 for each count. When a launch fails, each entry with no
result gets a launch of its own. Nothing is drawn or downloaded, and the shader
stays on this machine.

A fragment entry is linked with the first vertex entry of its file that writes the
inputs that it reads, and the report names it. The count of a vertex entry belongs
to that pair: an output that the fragment entry does not read can cost nothing. A
draw can also make the driver compile the vertex shader again for the format of the
buffers. A function or a value of the host that --host does not define gets a
stand-in, and the report names it: the slots hold the stand-in, not the host's
code. When the driver refuses a shader, the report prints the log of the driver,
with the names and the lines of the emitted GLSL. The WebGL2 pass program of a
@compute entry is not reported yet.

With --against, explain compares each file with a report that explain --format json
wrote before an edit, and prints only the numbers that changed. A smaller number is
not a shorter time on a GPU.

results runs each function of a file on the CPU, at f32, with 64 trial inputs, and
--format json saves what each run gave. Do that before an edit. After it, --against
runs the file again with the same inputs and names each function whose result
differs: the return value, a discard, a stored texel, and what each written object,
array, buffer and written module variable holds. A function that did not run, one
that nothing calls and so has no types, and a branch that no run reached have their
own lines. --inputs gives your own values for bindings, for the invocations of an
entry and for the arguments of a helper:
{"bindings": {}, "invocations": {}, "args": {}}. What is left out keeps its trial
value. A run gives every argument, so a function whose parameter default changed and
whose results do not differ is not checked. A function whose saved inputs no longer
fit is not compared. Textures and
derivatives are stand-ins. Equal results are no proof that every result is equal. It
runs no GPU. The exit status is 0 when the comparison ran, also when results differ.

A shader can call a function of the host with "declare function", and read a value
of the host as extern<T>. --host names one "use typeshade" file that gives them:
an exported function with the same name and types, or an exported constant. The
file imports nothing and holds only functions, constants and types. results runs
these bodies on the CPU and saves the text with the results, so --against uses
that text and takes no --host. The results hold for the bodies you give. A
function that reaches a name with no definition is not checked. A directory search
leaves the file of --host out. With --driver fxc, explain puts the GLSL of the file
before each stage that calls it, with a value of the host as a uniform, and it
counts the shader alone.

init configures a Vite project explicitly, preserves unrelated settings and comments,
and refuses conflicts before writing. Repeating it makes no changes. The first set-up
also writes a marked section for coding agents in AGENTS.md; a later run renews the
section that is there. It never edits a CLAUDE.md.

Options:
  --allow-empty               check/sync: succeed when no shader file exists yet
  --project <path>            init: select the host tsconfig within the project
  --agents                    init: add the AGENTS.md section to a set-up project
  --no-agents                 init: leave AGENTS.md as it is
  --check                     sync: check the views instead of writing them
                              migrate: report the files instead of rewriting them
  --format <text|short|json>  text (default): each diagnostic with its source line
                              short: one line per diagnostic
                              json: the report as data (one-based lines and columns)
                              explain and results take text or json
  --driver fxc                explain: add what FXC makes of each vertex and
                              fragment entry
  --browser <path>            explain --driver fxc: the executable of a Chromium to
                              use in place of Microsoft Edge
  --against <report.json>     explain, results: print what changed since that file
  --inputs <inputs.json>      results: your own inputs, for the runs of both sides
  --host <file>               results, explain --driver fxc: the functions and values
                              of the host
  --deprecations              also report deprecation warnings (none today)
  -h, --help                  show this help
  -v, --version               show the version

Exit status: 0 when no error was found, 1 when at least one was, 2 when the
command itself could not run (a bad option, a missing path, no files to check).
`;
