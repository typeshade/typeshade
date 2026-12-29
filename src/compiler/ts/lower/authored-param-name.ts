const AUTHORED = Symbol('typeshade.authoredParameter');

interface Param {
  readonly name: string;
  readonly [AUTHORED]?: string;
}

export const authoredParamName = (param: Param): string => param[AUTHORED] ?? param.name;

export function renameParam(param: Param, name: string): void {
  Object.assign(param, { [AUTHORED]: authoredParamName(param), name });
}
