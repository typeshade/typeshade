import { dslError } from '../../diagnostics/error.js';
import { type ShaderType, typeKey } from '../../ir/types.js';

export const refuse = (detail: string) => dslError('SD0118', detail);

export const shown = (t: ShaderType): string => (t.kind === 'struct' ? t.name : typeKey(t));
