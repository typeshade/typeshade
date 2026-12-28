import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APT = 'apt-get install -y mesa-vulkan-drivers libvulkan-dev spirv-tools gcc';

const ICD_DIR = '/usr/share/vulkan/icd.d';

export interface Radv {
  readonly tool: string;
  readonly env: NodeJS.ProcessEnv;
  readonly device: string;
}

export class ToolMissing extends Error {}

export function prepareRadv(scratch: string): Radv {
  const icd = existsSync(ICD_DIR)
    ? readdirSync(ICD_DIR).find((f) => /^radeon_icd.*\.json$/.test(f))
    : undefined;
  if (icd === undefined) throw new ToolMissing(`no RADV ICD under ${ICD_DIR}; install it: ${APT}`);
  try {
    execFileSync('spirv-as', ['--version'], { stdio: 'ignore' });
  } catch {
    throw new ToolMissing(`spirv-as does not run; install it: ${APT}`);
  }
  const tool = join(scratch, 'radv-stats');
  const source = fileURLToPath(new URL('radv-stats.c', import.meta.url));
  try {
    execFileSync('cc', ['-O1', '-o', tool, source, '-lvulkan'], {
      stdio: 'pipe',
    });
  } catch (e) {
    throw new ToolMissing(`cc cannot build radv-stats.c; install the tools: ${APT}\n${String(e)}`);
  }
  const env = {
    ...process.env,
    RADV_FORCE_FAMILY: 'navi21',
    RADV_DEBUG: 'nocache',
    MESA_SHADER_CACHE_DISABLE: 'true',
    VK_DRIVER_FILES: join(ICD_DIR, icd),
    XDG_RUNTIME_DIR: scratch,
  };
  let device: string;
  try {
    device = execFileSync(tool, [], { env, encoding: 'utf8' }).trim();
  } catch (e) {
    throw new ToolMissing(
      `RADV gives no device; it needs Mesa 25 (Mesa 26 removed RADV_FORCE_FAMILY): ${APT}\n${String(e)}`,
    );
  }
  if (!device.includes('RADV'))
    throw new ToolMissing(`the Vulkan device is not RADV but ${device}`);
  return { tool, env, device };
}
