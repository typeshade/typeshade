import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { Binding } from '../../context.js';

export function becomesVarOnWrite(bound: Binding, stmt: Stmt, type: ShaderType): void {
  (bound as { toVar?: () => void }).toVar = (): void => {
    const st = stmt as { s: string; type?: ShaderType; init?: Expr | undefined; expr?: Expr };
    if (st.s === 'var') return;
    st.s = 'var';
    st.type = type;
    st.init = st.expr;
    delete st.expr;
    (bound as { mutable: boolean }).mutable = true;
  };
}
