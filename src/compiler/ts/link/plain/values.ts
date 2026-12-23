export type Value = undefined | null | boolean | number | string | bigint | Compound;

export type Compound = ArrayValue | ObjectValue | CallableValue | NamespaceValue | Refused;

export interface ArrayValue {
  readonly of: 'array';
  readonly items: readonly Value[];
}

export interface ObjectValue {
  readonly of: 'object';
  readonly fields: ReadonlyMap<string, Value>;
  readonly open?: OpenObject;
  readonly enumeration?: boolean;
}

export interface OpenObject {
  readonly name: string;
  missing(key: string): Refused;
}

export interface CallableValue {
  readonly of: 'function' | 'class';
  readonly builtin?: (...args: unknown[]) => unknown;
}

export interface NamespaceValue {
  readonly of: 'namespace';
  member(name: string): Value;
}

export interface Refused {
  readonly of: 'refused';
  readonly kind: 'run' | 'variable' | 'written' | 'global' | 'type' | 'unsupported';
  readonly detail: string;
}

export const isCompound = (value: Value): value is Compound =>
  typeof value === 'object' && value !== null;

export const isRefused = (value: Value): value is Refused =>
  isCompound(value) && value.of === 'refused';

export const refused = (kind: Refused['kind'], detail: string): Refused => ({
  of: 'refused',
  kind,
  detail,
});

export const needsRun = (detail: string): Refused => refused('run', detail);
