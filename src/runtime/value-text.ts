import { describe } from '../core/host-entry.js';

export const valueText = (v: unknown): string => (typeof v === 'number' ? String(v) : describe(v));
