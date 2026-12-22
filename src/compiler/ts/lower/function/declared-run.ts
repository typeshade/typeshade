import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { ClassFunction } from '../class-methods/model.js';

export interface DeclaredRefusal {
  readonly subclass: string;
  readonly declaring: string;
  readonly said: readonly TsCompilerDiagnostic[];
}

export class DeclaredRun {
  running: TsCompilerDiagnostic[] | undefined;
  readonly refusals: DeclaredRefusal[] = [];

  suffix(): string {
    return this.running === undefined ? '' : 'declared';
  }

  lower(subclass: ClassFunction, declaring: ClassFunction, run: () => void): void {
    const said: TsCompilerDiagnostic[] = [];
    this.running = said;
    try {
      run();
    } finally {
      this.running = undefined;
    }
    this.refusals.push({
      subclass: subclass.struct.decl.name,
      declaring: declaring.struct.decl.name,
      said: said.filter((d) => d.category === 'error'),
    });
  }
}

export function sharedRefusals(
  refusals: readonly DeclaredRefusal[],
  inherited: readonly { cf: ClassFunction; said: readonly TsCompilerDiagnostic[] }[],
): { readonly here: TsCompilerDiagnostic; readonly above: TsCompilerDiagnostic }[] {
  return refusals.flatMap(({ subclass, declaring, said }) => {
    const own = inherited
      .filter(({ cf }) => cf.struct.decl.name === subclass)
      .flatMap((entry) => entry.said);
    const named = (d: TsCompilerDiagnostic): string =>
      d.message.replaceAll(`"${subclass}.`, `"${declaring}.`);
    return said.flatMap((above) => {
      const here = own.find(
        (d) =>
          d.code === above.code &&
          d.start === above.start &&
          d.length === above.length &&
          named(d) === above.message,
      );
      return here === undefined ? [] : [{ here, above }];
    });
  });
}
