// Edit only a static Vite plugin list; never execute a project's configuration (0085).
import { ScriptTarget } from 'typescript/ast';
import type { Expression, Node, PropertyAssignment } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isCallExpression,
  isExportAssignment,
  isIdentifier,
  isImportDeclaration,
  isNamespaceImport,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSatisfiesExpression,
  isSpreadElement,
  isStringLiteral,
} from 'typescript/ast/is';
import { ModuleKind } from 'typescript/sync';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { appendList } from './config-edit.js';

function unwrapped(node: Expression): Expression {
  while (isParenthesizedExpression(node) || isAsExpression(node) || isSatisfiesExpression(node))
    node = node.expression;
  return node;
}

function nameOf(node: Expression): string | undefined {
  node = unwrapped(node);
  if (isIdentifier(node)) return node.text;
  if (isPropertyAccessExpression(node)) {
    const object = nameOf(node.expression);
    if (object) return `${object}.${node.name.text}`;
  }
  return undefined;
}

/** Add the plugin to a static default configuration, preserving every other source range. */
export function configureVite(file: string, text: string): string {
  const diagnostics = ts.transpileModule(text, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { target: ScriptTarget.ESNext, module: ModuleKind.ESNext },
  }).diagnostics;
  if (diagnostics?.length) throw new Error(`${file}: fix its syntax before running tshc init.`);
  const source = parseSourceFile(file, text);
  const names = new Set<string>();
  const collect = (node: Node): void => {
    if (isIdentifier(node)) names.add(node.text);
    node.forEachChild(collect);
  };
  collect(source);
  let plugin: string | undefined;
  const define = new Set<string>();
  for (const statement of source.statements) {
    if (!isImportDeclaration(statement) || !isStringLiteral(statement.moduleSpecifier)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (statement.importClause?.isTypeOnly || !bindings) continue;
    const module = statement.moduleSpecifier.text;
    if (isNamespaceImport(bindings)) {
      if (module === 'typeshade/vite') plugin = `${bindings.name.text}.typeshade`;
      if (module === 'vite') define.add(`${bindings.name.text}.defineConfig`);
    } else
      for (const specifier of bindings.elements) {
        if (specifier.isTypeOnly) continue;
        const original = (specifier.propertyName ?? specifier.name).text;
        if (module === 'typeshade/vite' && original === 'typeshade') plugin = specifier.name.text;
        if (module === 'vite' && original === 'defineConfig') define.add(specifier.name.text);
      }
  }
  const defaults = source.statements.filter(isExportAssignment);
  if (defaults.length !== 1 || defaults[0]!.isExportEquals)
    throw new Error(`${file}: tshc init needs one static default Vite configuration.`);
  let object = unwrapped(defaults[0]!.expression);
  if (
    isCallExpression(object) &&
    define.has(nameOf(object.expression) ?? '') &&
    object.arguments.length === 1
  )
    object = unwrapped(object.arguments[0]!);
  if (!isObjectLiteralExpression(object))
    throw new Error(
      `${file}: use a static default object or defineConfig({ ... }) before running tshc init.`,
    );
  const properties = new Map<string, PropertyAssignment>();
  for (const p of object.properties) {
    if (!isPropertyAssignment(p) || (!isIdentifier(p.name) && !isStringLiteral(p.name)))
      throw new Error(
        `${file}: tshc init cannot verify spreads or computed configuration properties. Configure typeshade() manually.`,
      );
    if (properties.has(p.name.text))
      throw new Error(`${file}: duplicate property ${JSON.stringify(p.name.text)}.`);
    properties.set(p.name.text, p);
  }
  const plugins = properties.get('plugins');
  const array = plugins ? unwrapped(plugins.initializer) : undefined;
  if (array && !isArrayLiteralExpression(array))
    throw new Error(`${file}: plugins must be a literal array before running tshc init.`);
  if (
    array &&
    isArrayLiteralExpression(array) &&
    plugin &&
    array.elements.some((entry) => {
      if (isSpreadElement(entry)) return false;
      const call = unwrapped(entry);
      return isCallExpression(call) && nameOf(call.expression) === plugin;
    })
  )
    return text;
  if (array && isArrayLiteralExpression(array) && array.elements.some(isSpreadElement))
    throw new Error(
      `${file}: tshc init cannot verify a spread plugin list. Configure typeshade() manually.`,
    );
  const needsImport = plugin === undefined;
  if (!plugin) {
    plugin = 'typeshade';
    for (let i = 1; names.has(plugin); i++) plugin = `typeshadePlugin${i}`;
  }
  let changed =
    array && isArrayLiteralExpression(array)
      ? appendList(text, array, source, `${plugin}()`)
      : appendList(text, object, source, `plugins: [${plugin}()]`);
  if (needsImport) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const at = source.statements[0]!.getStart(source);
    changed =
      changed.slice(0, at) +
      `import { typeshade${plugin === 'typeshade' ? '' : ` as ${plugin}`} } from 'typeshade/vite';${eol}` +
      changed.slice(at);
  }
  return changed;
}
