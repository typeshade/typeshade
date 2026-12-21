import { DiagnosticCategory } from 'typescript/sync';
import type { TypeshadeSeverity } from '../types.js';

export function severityOfTs(category: DiagnosticCategory): TypeshadeSeverity {
  switch (category) {
    case DiagnosticCategory.Error:
      return 'error';
    case DiagnosticCategory.Warning:
      return 'warning';
    case DiagnosticCategory.Suggestion:
      return 'hint';
    default:
      return 'information';
  }
}

export function severityOfTypeshade(category: 'error' | 'warning' | 'message'): TypeshadeSeverity {
  return category === 'message' ? 'information' : category;
}
