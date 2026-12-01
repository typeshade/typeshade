import { createTypeshadeLanguageServiceWith, analyzeSourceFile } from './service.js';

export const ambientService = () =>
  createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge: false });
