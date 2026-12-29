export const SLOTS_SCRIPT = String.raw`$ErrorActionPreference = 'Stop'
[Environment]::CurrentDirectory = [System.IO.Path]::GetDirectoryName($env:TYPESHADE_HLSL)
$relative = New-Object System.CodeDom.Compiler.CompilerParameters
$relative.GenerateInMemory = $true
$relative.TempFiles = New-Object System.CodeDom.Compiler.TempFileCollection '.'
Add-Type -CompilerParameters $relative -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TypeShadeFxc {
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibrary(string path);
  [DllImport("kernel32", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr module, string name);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  delegate int Compile(byte[] source, IntPtr length, string name, IntPtr defines, IntPtr include,
    string entry, string target, uint flags, uint effect, out IntPtr code, out IntPtr errors);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  delegate int Disassemble(IntPtr code, IntPtr length, uint flags, string comments, out IntPtr text);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate IntPtr Read(IntPtr blob);
  static Delegate Bind(IntPtr module, string name, Type type) {
    return Marshal.GetDelegateForFunctionPointer(GetProcAddress(module, name), type);
  }
  static IntPtr Call(IntPtr blob, int slot) {
    IntPtr method = Marshal.ReadIntPtr(Marshal.ReadIntPtr(blob), slot * IntPtr.Size);
    return ((Read)Marshal.GetDelegateForFunctionPointer(method, typeof(Read)))(blob);
  }
  public static string Slots(string dll, byte[] source, string profile, uint flags) {
    IntPtr module = LoadLibrary(dll);
    if (module == IntPtr.Zero) throw new Exception("not loaded");
    Compile compile = (Compile)Bind(module, "D3DCompile", typeof(Compile));
    Disassemble disassemble = (Disassemble)Bind(module, "D3DDisassemble", typeof(Disassemble));
    IntPtr code, errors, text;
    if (compile(source, (IntPtr)source.Length, null, IntPtr.Zero, IntPtr.Zero, "main", profile,
      flags, 0, out code, out errors) < 0) return "refused";
    if (disassemble(Call(code, 3), Call(code, 4), 0, null, out text) < 0) return "refused";
    foreach (string line in Marshal.PtrToStringAnsi(Call(text, 3)).Split('\n'))
      if (line.Contains("instruction slots used")) return line;
    return "";
  }
}
'@
$dll = $env:TYPESHADE_DLL.Replace('/', '\')
$v = (Get-Item -LiteralPath $dll).VersionInfo
'version: {0}.{1}.{2}.{3}' -f $v.FileMajorPart, $v.FileMinorPart, $v.FileBuildPart, $v.FilePrivatePart
[TypeShadeFxc]::Slots($dll, [System.IO.File]::ReadAllBytes($env:TYPESHADE_HLSL), $env:TYPESHADE_PROFILE, [uint32]$env:TYPESHADE_FLAGS)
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
