export const SHIFT_EDIT = / Write "(?<edit>u32\([^"]*\) >> [^"]*)" for the u32 shift\.$/;
export const VALUE_EDIT =
  / Write the (?:u32|i32) with the same bits, (?<edit>0x[0-9a-f]+|-?\d+)\.$/;

export const FLOAT_MISMATCH =
  /(?:cannot \S+ (?:i32|u32) and f(?:32|64)|cannot \S+ f(?:32|64) and (?:i32|u32)|cannot let\/const \S+ f(?:32|64) and (?:i32|u32)|return type mismatch: declared f(?:32|64), got (?:i32|u32)|Vector constructor element type mismatch: expected f(?:32|64)|takes an f(?:32|64)[^;]*; got (?:i32|u32)|the first is (?:i32|u32), this one f(?:32|64)|the first is f(?:32|64), this one (?:i32|u32)|Argument \d+ of "[^"]+" type mismatch|(?:Ternary|select) arm type mismatch: (?:(?:i32|u32) vs f(?:32|64)|f(?:32|64) vs (?:i32|u32)))/;
