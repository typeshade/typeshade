import type { CliHost } from '../run.js';
import { powershell } from './edge.js';
import { asAngleCompiles, readSlots, SLOTS_SCRIPT } from './slots.js';
import type { SystemHost } from './system.js';

export interface Count {
  readonly compiler: string | null;
  readonly instructionSlots: number | null;
  readonly notReported?: string;
}

export const unread = (why: string): Count => ({
  compiler: null,
  instructionSlots: null,
  notReported: why,
});

export interface CountRequest {
  readonly dll: string;
  readonly hlsl: string;
  readonly profile: string;
  readonly stage: 'vertex' | 'fragment';
  readonly limitMs: number;
}

export function countSlots(
  host: CliHost,
  system: SystemHost,
  work: string,
  { dll, hlsl, profile, stage, limitMs }: CountRequest,
): Count {
  const source = `${work}/${stage}.hlsl`;
  const compile = asAngleCompiles(hlsl);
  host.writeFile(source, compile.source);
  const env = {
    TYPESHADE_DLL: dll,
    TYPESHADE_HLSL: source,
    TYPESHADE_PROFILE: profile,
    TYPESHADE_FLAGS: String(compile.flags),
  };
  const ran = system.run(powershell(system, SLOTS_SCRIPT, env, limitMs));
  if (ran.outcome === 'limit') return unread('the count passed the limit of 5 minutes');
  if (ran.outcome === 'not-started') return unread('Windows PowerShell could not be started');
  const read = readSlots(ran.stdout);
  if ('slots' in read)
    return {
      compiler: `${DLL} ${read.version}, ${profile}`,
      instructionSlots: read.slots,
    };
  if ('refused' in read) return unread('FXC did not compile the HLSL with its first flags');
  return unread(`PowerShell gave no count; Windows may forbid it to load ${DLL}`);
}

const DLL = 'd3dcompiler_47.dll';
