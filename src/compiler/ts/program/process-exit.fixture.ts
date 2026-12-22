import { compile } from '../compile.js';
import { apiChildProcesses } from './api-child-processes.js';

const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

if (compile(SHADER).wgsl === undefined) process.exit(2);
const [child] = apiChildProcesses();
console.log(`compiled ${child}`);
if (process.argv[2] === 'hold') setInterval(() => undefined, 1000);
