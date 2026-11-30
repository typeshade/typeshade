export const _bitcastView = new DataView(new ArrayBuffer(4));

export const _f64View = new DataView(new ArrayBuffer(8));

export const f32BitsAsU32 = (x: number): number => {
  _bitcastView.setFloat32(0, Math.fround(x), true);
  return _bitcastView.getUint32(0, true);
};

export const u32BitsAsF32 = (x: number): number => {
  _bitcastView.setUint32(0, x >>> 0, true);
  return _bitcastView.getFloat32(0, true);
};
