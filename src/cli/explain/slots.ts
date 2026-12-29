export const SLOTS_SCRIPT = String.raw`$ErrorActionPreference = 'Stop'
$dll = $env:TYPESHADE_DLL.Replace('/', '\')
$hlsl = $env:TYPESHADE_HLSL
$name = New-Object System.Reflection.AssemblyName 'TypeShadeFxc'
$assembly = [AppDomain]::CurrentDomain.DefineDynamicAssembly($name, 'Run')
$type = $assembly.DefineDynamicModule('TypeShadeFxc').DefineType('TypeShadeFxc', 'Public')
function Bind([string]$function, [string]$charSet, [Type[]]$parameters) {
  $method = $type.DefinePInvokeMethod($function, $dll, 'Public, Static, PinvokeImpl', 'Standard',
    [int], $parameters, 'Winapi', $charSet)
  $method.SetImplementationFlags('PreserveSig')
}
$pointer = [IntPtr]
$out = $pointer.MakeByRefType()
Bind 'D3DCompile' 'Ansi' @([byte[]], $pointer, $pointer, $pointer, $pointer, [string], [string],
  [uint32], [uint32], $out, $out)
Bind 'D3DDisassemble' 'Ansi' @([byte[]], $pointer, [uint32], $pointer, $out)
Bind 'D3DWriteBlobToFile' 'Unicode' @($pointer, [string], [int])
$fxc = $type.CreateType()
$none = [IntPtr]::Zero
function Save([IntPtr]$blob, [string]$path) {
  if ($fxc::D3DWriteBlobToFile($blob, $path, 1) -lt 0) { throw 'not written' }
}
$v = (Get-Item -LiteralPath $dll).VersionInfo
'version: {0}.{1}.{2}.{3}' -f $v.FileMajorPart, $v.FileMinorPart, $v.FileBuildPart, $v.FilePrivatePart
$source = [System.IO.File]::ReadAllBytes($hlsl)
$code = $errors = $text = $none
$compiled = $fxc::D3DCompile($source, [IntPtr]$source.Length, $none, $none, $none, 'main',
  $env:TYPESHADE_PROFILE, [uint32]$env:TYPESHADE_FLAGS, 0, [ref]$code, [ref]$errors)
if ($compiled -lt 0) { 'refused'; exit }
Save $code "$hlsl.dxbc"
$binary = [System.IO.File]::ReadAllBytes("$hlsl.dxbc")
if ($fxc::D3DDisassemble($binary, [IntPtr]$binary.Length, 0, $none, [ref]$text) -lt 0) { 'refused'; exit }
Save $text "$hlsl.asm"
foreach ($line in [System.IO.File]::ReadLines("$hlsl.asm")) {
  if ($line.Contains('instruction slots used')) { $line }
}
`;

const OPTIMIZATION_LEVEL2 = 0xc000;
const IEEE_STRICTNESS = 0x2000;
const ASKS_FOR_STRICTNESS = '#define ANGLE_REQUIRES_IEEE_STRICT_COMPILING';

export function asAngleCompiles(hlsl: string): { readonly source: string; readonly flags: number } {
  const strictness = hlsl.includes(ASKS_FOR_STRICTNESS) ? IEEE_STRICTNESS : 0;
  return {
    source: `#define ANGLE_ENABLE_LOOP_FLATTEN 1\n${hlsl}`,
    flags: OPTIMIZATION_LEVEL2 | strictness,
  };
}

export type SlotCount =
  | { readonly slots: number; readonly version: string }
  | { readonly refused: true }
  | { readonly unread: true };

export function readSlots(stdout: string): SlotCount {
  const version = /^version: ([\d.]+)\s*$/m.exec(stdout)?.[1];
  if (/^refused\s*$/m.test(stdout)) return { refused: true };
  const slots = /Approximately (\d+) instruction slots used/.exec(stdout)?.[1];
  if (version === undefined || slots === undefined) return { unread: true };
  return { slots: Number(slots), version };
}
