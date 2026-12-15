import { bothHalves } from '../../../src/testing/both-halves.ts';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./shaders/rock.shade.ts', import.meta.url), 'utf8');
const h = bothHalves(source, { fileName: 'rock.shade.ts' });
console.log('compiler errors:', h.compiler);
console.log('editor diagnostics:', h.editor);
console.log('hover indexWords:', h.hover('indexWords[vi]'));
console.log('hover id:', h.hover('id * 2'));
console.log('hover q:', h.hover('q * g.boundsStep'));
