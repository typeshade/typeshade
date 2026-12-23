import type { DrawBinding, EntryBinding } from '../host-entry.js';

export const isBuffer = <B extends DrawBinding>(b: B): b is B & EntryBinding =>
  b.space === 'uniform' || b.space === 'storage';

export const isGuard = (b: DrawBinding): boolean => 'guard' in b && b.guard === true;

export const boxed = (b: EntryBinding): boolean => b.writes && b.layout.k === 's';
