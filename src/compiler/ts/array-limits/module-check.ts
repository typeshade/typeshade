import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl, ShaderType, Stmt } from '../../../core/ir/index.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, makeSpanDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { moduleVarSourceName } from '../module-var-names.js';
import type { DeclaredSymbol } from '../symbols.js';
import { countSentence, firstOverBytes, firstOverCount, structBytesSentence } from './limits.js';
import { Sizer, type Structs } from './sizer.js';

type Where = {
  readonly span?: SourceSpan | undefined;
  readonly symbol?: DeclaredSymbol | undefined;
};

export function arrayLimitDiagnostics(
  m: ModuleDecl,
  sourceFile: SourceFile,
  symbols: readonly DeclaredSymbol[],
): TsCompilerDiagnostic[] {
  const structs: Structs = new Map(m.structs.map((s) => [s.name, s]));
  const sizer = new Sizer(structs);
  const out: TsCompilerDiagnostic[] = [];
  const report = (at: Where, message: string): void => {
    const code = TS_CODES.UNKNOWN_TYPE;
    out.push(
      at.symbol !== undefined
        ? makeSpanDiagnostic(sourceFile, at.symbol.start, at.symbol.length, message, code)
        : diagnosticAtSpan(sourceFile, at.span, undefined, message, code),
    );
  };
  const symbolOf = (name: string, kind: DeclaredSymbol['kind'], struct?: string): Where => ({
    symbol: symbols.find((s) => s.name === name && s.kind === kind && s.struct === struct),
  });

  const checkPosition = (type: ShaderType, at: Where, outsideStorage: boolean): void => {
    const bytes = firstOverBytes(type, sizer);
    if (bytes !== undefined) return report(at, bytes.sentence);
    const count = outsideStorage ? firstOverCount(type, structs) : undefined;
    if (count !== undefined) report(at, countSentence(count));
  };

  for (const s of m.structs) {
    let refused = false;
    for (const f of s.fields) {
      const bytes = firstOverBytes(f.type, sizer);
      if (bytes === undefined) continue;
      refused = true;
      report(symbolOf(f.name, 'field', s.name), bytes.sentence);
    }
    const sentence = refused ? undefined : structBytesSentence(s.name, sizer);
    if (sentence !== undefined) report(symbolOf(s.name, 'struct'), sentence);
  }
  for (const b of m.bindings)
    checkPosition(b.type, symbolOf(b.name, 'binding'), b.space === 'uniform');
  for (const v of m.vars ?? [])
    checkPosition(v.type, symbolOf(moduleVarSourceName(v), 'binding'), true);
  for (const c of m.consts) checkPosition(c.type, symbolOf(c.name, 'const'), true);
  for (const f of m.funcs) if (f.kernel !== true) checkFunction(f, checkPosition);
  return out;
}

function checkFunction(
  f: FuncDecl,
  checkPosition: (type: ShaderType, at: Where, outsideStorage: boolean) => void,
): void {
  const header: Where = { span: f.nameSpan ?? f.span };
  for (const p of f.params) checkPosition(p.type, header, false);
  checkPosition(f.ret, header, true);
  const visit = (s: Stmt): void => {
    const type = s.s === 'var' ? s.type : s.s === 'let' ? s.expr.type : undefined;
    if (type !== undefined) checkPosition(type, { span: s.span ?? header.span }, true);
    eachStmtExpr(s, () => {}, visit);
  };
  for (const s of f.body) visit(s);
}
