import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './driver-cost/args.js';
import { gate } from './driver-cost/gate.js';
import { links } from './driver-cost/links.js';
import { passes } from './driver-cost/passes.js';

const MODES = { gate, passes, links };

const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'driver-cost-'));
let status = 2;
try {
  const args = parseArgs(process.argv.slice(2));
  status = await MODES[args.mode](args, root, scratch);
} catch (error) {
  console.error(`driver cost: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(status);
