export interface VirtualFiles {
  readonly programNames: readonly string[];
  programNameOf(hostName: string): string | undefined;
  hostNameOf(programName: string): string | undefined;
}

const virtualNameOf = (index: number): string => `/link/${index}/file.ts`;

export function virtualFilesOf(hostNames: readonly string[]): VirtualFiles {
  const programNames = hostNames.map((_, index) => virtualNameOf(index));
  const programNameByHost = new Map(hostNames.map((name, index) => [name, programNames[index]!]));
  const hostNameByProgram = new Map(
    programNames.map((name, index) => [name, hostNames[index]!] as const),
  );
  return {
    programNames,
    programNameOf: (hostName) => programNameByHost.get(hostName),
    hostNameOf: (programName) => hostNameByProgram.get(programName),
  };
}

export function containingDirectoryOf(programName: string): string {
  return programName.slice(0, programName.lastIndexOf('/'));
}
