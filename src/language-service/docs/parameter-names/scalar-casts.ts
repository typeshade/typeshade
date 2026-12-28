export const SCALAR_CAST_DECLARATION_NAMES: Readonly<Record<string, readonly string[]>> = {
  'f32(number | bool)': ['value'],
  'i32(number | bool)': ['value'],
  'u32(number | bool)': ['value'],
  'bool(number | bool)': ['value'],
  'f64(number | bool)': ['value'],
};
