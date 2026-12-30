"use typeshade";

export class Ref {
  seed: u32;
  frame: u32;
  spp: u32;
  maxOrders: u32;
  flat: f32;
  open: f32;
  bed: f32;
  wet: f32;
  rule: f32;
  sunScale: f32;
  skyScale: f32;
  aerialOn: f32;
  coneAngle: f32;
  coneMix: f32;
  bound: f32;
  bedScale: f32;
  size: vec2;
  photons: u32;
  bedDepth: f32;
  bedColor: vec3;
  tilt: f32;
  origin: vec3;
  line: f32;
  direction: vec3;
  extra: f32;
  tile: vec2;
  useMap: f32;
  phaseMode: f32;
  probeRay: f32;
  target: u32;
  slots: u32;
  budget: f32;
  sunWiden: f32;
  only: f32;
  rough: f32;
  sunWidenR: f32;
}

export declare const R: uniform<Ref>;
