import { structT } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { ClassFunction } from '../class-methods/model.js';

export interface DeclaredRefusal {
  readonly subclass: string;
  readonly declaring: string;
  readonly said: readonly TsCompilerDiagnostic[];
}

interface Run {
  readonly id: number;
  readonly said: TsCompilerDiagnostic[];
}

export class DeclaredRun {
  readonly refusals: DeclaredRefusal[] = [];
  private run: Run | undefined;
  private runs = 0;

  get running(): TsCompilerDiagnostic[] | undefined {
    return this.run?.said;
  }

  suffix(): string {
    return this.run === undefined ? '' : `declared${String(this.run.id)}`;
  }

  outside<T>(work: () => T): T {
    return this.within(undefined, work);
  }

  lower(subclass: ClassFunction, declaring: ClassFunction, work: () => void): void {
    const said: TsCompilerDiagnostic[] = [];
    this.within({ id: ++this.runs, said }, work);
    this.refusals.push({
      subclass: subclass.struct.decl.name,
      declaring: declaring.struct.decl.name,
      said: said.filter((d) => d.category === 'error'),
    });
  }

  private within<T>(run: Run | undefined, work: () => T): T {
    const before = this.run;
    this.run = run;
    try {
      return work();
    } finally {
      this.run = before;
    }
  }
}

function namings(message: string, subclass: string, declaring: string): string[] {
  const spellings = (name: string): string[] => [name, authorTypeText(structT(name))];
  return spellings(declaring).map((to) =>
    message.replace(/[A-Za-z_$][\w$]*(?:<[^"]*?>)?/g, (word) =>
      spellings(subclass).includes(word) ? to : word,
    ),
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
    return said.flatMap((above) => {
      const here = own.find(
        (d) =>
          d.code === above.code &&
          d.start === above.start &&
          d.length === above.length &&
          namings(d.message, subclass, declaring).includes(above.message),
      );
      return here === undefined ? [] : [{ here, above }];
    });
  });
}
