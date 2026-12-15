import type { CallOwner } from '../core/owner.js';

export const deviceOwners = new WeakMap<object, CallOwner>();

export const DEFAULT_OWNER_LABEL = 'the default owner (array())';

export const ownerGpus = new WeakMap<CallOwner, object>();

export const textureGpus = new WeakMap<object, object>();
