import { refuse } from '../grad/refusal.js';
import type { Stores } from '../grad/stored-places.js';
import type { Adjoint, AdjointWrites } from './read-back.js';

export class Later {
  constructor(
    private readonly fn: string,
    private readonly calls = new Map<string, string>(),
    private readonly adjoints = new Map<string, Adjoint>(),
  ) {}

  copy(): Later {
    return new Later(this.fn, new Map(this.calls), new Map(this.adjoints));
  }

  join(other: Later): Later {
    for (const [name, call] of other.calls) this.calls.set(name, call);
    this.addAdjoint(other.adjoints);
    return this;
  }

  addCall({ calls, beyond }: Stores): void {
    for (const name of beyond) this.calls.set(name, calls[0]!);
  }

  addAdjoint(writes: AdjointWrites): void {
    for (const [name, adjoint] of writes) this.adjoints.set(name, adjoint);
  }

  refuseRead(name: string): void {
    const adjoint = this.adjoints.get(name);
    if (adjoint !== undefined)
      throw refuse(
        `"${adjoint.name}", the adjoint opts.custom gives "${adjoint.of}", writes "${name}", which the backward sweep of "${this.fn}" reads; let the adjoint write a binding that "${this.fn}" does not read`,
      );
    const call = this.calls.get(name);
    if (call !== undefined)
      throw refuse(
        `"${this.fn}" reads "${name}" and then calls "${call}", which writes it; reverse mode reads the first value again in its backward sweep, so read "${name}" into a variable of its own first, and before a loop that uses it`,
      );
  }

  refuseReadOfAdjoint(name: string, of: string): void {
    const adjoint = this.adjoints.get(name);
    if (adjoint !== undefined)
      throw refuse(
        `"${adjoint.name}", the adjoint opts.custom gives "${adjoint.of}", writes "${name}", and the adjoint of "${of}" then reads the new value in the backward sweep of "${this.fn}"; let the adjoint write a binding that no adjoint result depends on`,
      );
    this.refuseStoreOfAdjoint(name);
  }

  refuseStoreOfAdjoint(name: string): void {
    const call = this.calls.get(name);
    if (call !== undefined)
      throw refuse(
        `"${this.fn}" calls "${call}", which writes "${name}", after a call whose adjoint in opts.custom reads "${name}"; the backward sweep would read the later value, so pass that value to the function as an argument, which its adjoint takes too`,
      );
  }
}
