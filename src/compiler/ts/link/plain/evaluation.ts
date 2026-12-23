import type { Identifier } from 'typescript/ast';
import type { Binding } from './bindings.js';
import { enumValue } from './enums.js';
import { evaluate } from './expressions.js';
import type { ExpressionContext } from './expressions.js';
import { evaluationOrder, reaches } from './library.js';
import type { PlainLibrary } from './library.js';
import { MATH_GLOBAL } from './math-global.js';
import type { PlainFile } from './plain-file.js';
import { patternValue } from './pattern.js';
import { moduleAt, resolveExport } from './resolve-export.js';
import type { Found } from './resolve-export.js';
import { isCompound, isRefused, needsRun, refused } from './values.js';
import type { NamespaceValue, Value } from './values.js';

const GLOBALS: ReadonlyMap<string, Value> = new Map<string, Value>([
  ['NaN', Number.NaN],
  ['Infinity', Number.POSITIVE_INFINITY],
  ['undefined', undefined],
]);

interface Reader {
  readonly file: PlainFile;
  readonly name: string;
  readonly at: number;
}

export class Evaluation {
  private readonly values = new Map<string, Value>();
  private readonly reading = new Set<string>();
  private order: readonly string[] | undefined;

  constructor(
    private readonly library: PlainLibrary,
    private readonly entry: PlainFile,
  ) {}

  exported(name: string): Value | 'missing' {
    const found = resolveExport(this.library, this.entry, name);
    if (found.kind === 'missing') return 'missing';
    return this.foundValue(found, name, undefined);
  }

  namespace(file: PlainFile, reader?: Reader): NamespaceValue {
    return {
      of: 'namespace',
      member: (name) => {
        const found = resolveExport(this.library, file, name);
        return this.foundValue(found, name, reader);
      },
    };
  }

  private foundValue(found: Found, name: string, reader: Reader | undefined): Value {
    switch (found.kind) {
      case 'local':
        return this.local(found.file, found.name, reader);
      case 'namespace':
        return this.namespace(found.file, reader);
      case 'type':
        return refused('type', '');
      case 'missing':
        return needsRun(`it reads "${name}", which no file exports under that name`);
      case 'hidden':
        return needsRun(
          `"${found.specifier}", which its file re-exports with "export *", reads as a CommonJS file, and the names it exports are not known`,
        );
      case 'unreadable':
        return found.shader
          ? refused(
              'unsupported',
              `it reads "${name}" of the shader module "${found.specifier}", which a plain file's value cannot use yet`,
            )
          : needsRun(`it reads "${name}" of "${found.specifier}", which was not found`);
    }
  }

  private local(file: PlainFile, name: string, reader: Reader | undefined): Value {
    const binding = file.bindings.get(name);
    if (binding === undefined) return needsRun(`it reads "${name}", which is not declared`);
    if (binding.kind === 'import') return this.imported(file, binding, reader);
    if (reader !== undefined && this.isEarly(file, binding, reader)) {
      return needsRun(`it reads "${name}" before its declaration`);
    }
    const key = `${file.name}\0${name}`;
    if (this.values.has(key)) return this.values.get(key);
    if (this.reading.has(key)) return needsRun(`it reads "${name}" through a cycle`);
    this.reading.add(key);
    const value = this.checked(file, name, this.declared(file, name, binding));
    this.reading.delete(key);
    this.values.set(key, value);
    return value;
  }

  private imported(
    file: PlainFile,
    binding: Extract<Binding, { kind: 'import' }>,
    reader: Reader | undefined,
  ): Value {
    const target = moduleAt(this.library, file, binding.specifier);
    if ('kind' in target) return this.foundValue(target, binding.name, reader);
    if (binding.name === '*') return this.namespace(target, reader);
    const found = resolveExport(this.library, target, binding.name);
    return this.foundValue(found, binding.name, reader);
  }

  private isEarly(file: PlainFile, binding: Binding, reader: Reader): boolean {
    if (reader.file === file) return 'end' in binding && reader.at < binding.end;
    return this.runsAfter(file, reader.file);
  }

  private mathAt(file: PlainFile): Value {
    this.order ??= evaluationOrder(this.library, this.entry.name);
    for (const name of new Set([file.name, ...this.order])) {
      const loaded = this.library.load(name);
      if (loaded === undefined || loaded === 'shader' || loaded.mathWrite === undefined) continue;
      const { line, target } = loaded.mathWrite;
      const where = loaded === this.entry ? '' : ` of "${loaded.name}"`;
      const detail = `it reads "Math", and line ${String(line)}${where} may change "${target}"`;
      return refused('global', detail);
    }
    return MATH_GLOBAL;
  }

  private runsAfter(declaring: PlainFile, reader: PlainFile): boolean {
    if (!reaches(this.library, declaring.name, reader.name)) return false;
    this.order ??= evaluationOrder(this.library, this.entry.name);
    return this.order.indexOf(declaring.name) > this.order.indexOf(reader.name);
  }

  private checked(file: PlainFile, name: string, value: Value): Value {
    if (file.broken) return needsRun(`"${file.name}" has a syntax error`);
    const write = file.writes.get(name);
    if (write === undefined || !isCompound(value) || isRefused(value)) return value;
    if (value.of !== 'array' && value.of !== 'object') return value;
    const where = file === this.entry ? '' : ` of "${file.name}"`;
    return refused('written', `line ${String(write.line)}${where} writes "${write.target}"`);
  }

  private declared(
    file: PlainFile,
    name: string,
    binding: Exclude<Binding, { kind: 'import' }>,
  ): Value {
    switch (binding.kind) {
      case 'const': {
        if (binding.init === undefined) return needsRun(`"${name}" is declared without a value`);
        const context = this.contextOf(file, name);
        return patternValue(evaluate(binding.init, context), binding.steps, context);
      }
      case 'value':
        return evaluate(binding.expression, this.contextOf(file, name));
      case 'enum':
        return enumValue(name, binding.declarations, this.contextOf(file, name));
      case 'variable':
        return refused('variable', name);
      case 'function':
      case 'class':
        return { of: binding.kind };
      case 'type':
        return refused('type', '');
      case 'namespace':
        return refused('unsupported', `"${name}" is a namespace, which is not supported yet`);
      case 'alias':
        return refused(
          'unsupported',
          `"${name}" is an import-equals alias, which is not supported yet`,
        );
      case 'merged':
        return refused(
          'unsupported',
          `"${name}" is merged with a namespace, which is not supported yet`,
        );
      case 'ambient':
        return needsRun(`"${name}" is declared without a value`);
    }
  }

  private contextOf(file: PlainFile, name: string): ExpressionContext {
    return { sf: file.sf, read: (id) => this.read(file, name, id) };
  }

  private read(file: PlainFile, reader: string, id: Identifier): Value {
    const binding = file.bindings.get(id.text);
    if (binding === undefined) {
      if (id.text === 'Math') return this.mathAt(file);
      return GLOBALS.has(id.text)
        ? GLOBALS.get(id.text)
        : needsRun(`it reads "${id.text}", which this file does not declare`);
    }
    const at = id.getStart(file.sf);
    if ('end' in binding && at < binding.end) {
      return needsRun(`it reads "${id.text}" before its declaration`);
    }
    const value = this.local(file, id.text, { file, name: reader, at });
    if (!isRefused(value)) return value;
    if (value.kind === 'variable') {
      return needsRun(`it reads "${id.text}", a variable that host code can change`);
    }
    if (value.kind === 'type') return needsRun(`it reads "${id.text}", which is a type`);
    return value;
  }
}
