import { wgslBackend } from '../backends/wgsl.js';
import { hostFeaturesFor } from '../backend.js';
import type { Reflection } from '../reflect/reflection.js';

export function featuresOf(r: Reflection): {
  readonly features: string[];
  readonly optionalFeatures?: string[];
} {
  const optional = hostFeaturesFor(wgslBackend, r.optionalFeatures);
  return {
    features: [...hostFeaturesFor(wgslBackend, r.requiredFeatures)],
    ...(optional.length > 0 ? { optionalFeatures: [...optional] } : {}),
  };
}
