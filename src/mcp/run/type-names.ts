import { shownNameOf } from '../../core/ir/shown-name.js';
import { stageOf, typeKey, type FuncDecl, type ShaderType } from '../../core/ir/index.js';

export function signatureOf(f: FuncDecl): string {
  const params = f.params.map((p) => `${shownNameOf(p)}: ${typeName(p.type)}`).join(', ');
  const stage = stageOf(f);
  return `${f.name}(${params}) -> ${typeName(f.ret)}${stage ? `  [${stage} entry]` : ''}`;
}

export function typeName(t: ShaderType): string {
  if (t.kind === 'struct') return t.name;
  if (t.kind === 'array') {
    return `array<${typeName(t.elem)}${t.size === undefined ? '' : `, ${t.size}`}>`;
  }
  return typeKey(t);
}
