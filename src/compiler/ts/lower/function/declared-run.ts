import { structT } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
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
  private runs = 0;

  suffix(): string {
    return this.running === undefined ? '' : `declared${String(this.runs)}`;
  }

  lower(subclass: ClassFunction, declaring: ClassFunction, run: () => void): void {
    const said: TsCompilerDiagnostic[] = [];
    this.running = said;
    this.runs++;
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

function asWritten(message: string, subclass: string, declaring: string): string {
  const names: readonly (readonly [string, string])[] = [
    [authorTypeText(structT(subclass)), authorTypeText(structT(declaring))],
    [subclass, declaring],
  ];
  return names.reduce(
    (text, [from, to]) =>
      text.replace(/[A-Za-z_$][\w$]*(?:<[^"]*?>)?/g, (word) => (word === from ? to : word)),
    message,
  );
}

export function sharedRefusals(
  refusals: readonly DeclaredRefusal[],
  inherited: readonly { cf: ClassFunction; said: readonly TsCompilerDiagnostic[] }[],
): { readonly here: TsCompilerDiagnostic; readonly above: TsCompilerDiagnostic }[] {
  return refusals.flatMap(({ subclass, declaring, said }) => {
    const own = inherited
      .filter(({ cf }) => cf.struct.decl.name === subclass)
      .flatMap((entry) => entry.said);
    const named = (d: TsCompilerDiagnostic): string => asWritten(d.message, subclass, declaring);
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
