import type { PropertyDeclaration } from 'typescript/ast';
import { nodeRunSet } from '../source-file/run-state.js';

export const storedFields = nodeRunSet<PropertyDeclaration>();

export const isStoredField = (field: PropertyDeclaration): boolean => storedFields.has(field);
