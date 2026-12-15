import { chromium } from 'playwright';
import { gateBrowserSettings } from './gate-browser.js';

const PAGE_JS = String.raw`
const ERR = (gl) => { const e = gl.getError(); const m = { 0: 'NO_ERROR', 1280: 'INVALID_ENUM', 1281: 'INVALID_VALUE', 1282: 'INVALID_OPERATION', 1286: 'INVALID_FRAMEBUFFER_OPERATION', 1285: 'OUT_OF_MEMORY' }; return m[e] || String(e); };
const drain = (gl) => { while (gl.getError() !== 0); };
const mkgl = (exts) => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const gl = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('no webgl2 context');
  const got = {};
  for (const e of exts || []) got[e] = !!gl.getExtension(e);
  return { gl, got };
};
const VS = '#version 300 es\nvoid main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); gl_Position = vec4(p*2.-1.,0.,1.); }';
const FSH = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D; precision highp isampler2D;\nout vec4 o;\n';
const compile = (gl, vs, fs) => {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return { s, ok: gl.getShaderParameter(s, gl.COMPILE_STATUS), log: (gl.getShaderInfoLog(s) || '').split('\n')[0].slice(0, 140) }; };
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs);
  if (!v.ok || !f.ok) return { ok: false, log: v.ok ? f.log : v.log };
  const p = gl.createProgram(); gl.attachShader(p, v.s); gl.attachShader(p, f.s); gl.linkProgram(p);
  const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
  return { ok, p, log: ok ? '' : (gl.getProgramInfoLog(p) || '').slice(0, 140) };
};
const targetOf = (gl, w, h) => {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return f;
};
const sample = (gl, body, w, h, bind, extraDecl, reads) => {
  const c = compile(gl, VS, FSH + 'uniform sampler2D t;\n' + (extraDecl || '') + '\nvoid main(){ ' + body + ' }');
  if (!c.ok) return { compile: c.log };
  const f = targetOf(gl, w, h);
  gl.useProgram(c.p); gl.viewport(0, 0, w, h);
  drain(gl);
  if (bind) bind(c.p);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const draw = ERR(gl);
  const px = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  drain(gl);
  return { draw, px: Array.from(px.slice(0, reads ? reads * 4 : 4)) };
};
const chain = (gl, size, levels, vals, unit) => {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + (unit || 0)); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, size, size);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  for (let n = 0; n < levels; n++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, n); gl.clearColor(vals[n] / 255, vals[n] / 255, vals[n] / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  return t;
};
const par = (gl, t, o) => { gl.bindTexture(gl.TEXTURE_2D, t); for (const k in o) gl.texParameteri(gl.TEXTURE_2D, gl[k], typeof o[k] === 'string' ? gl[o[k]] : o[k]); };
const VALS = [255, 128, 64, 32, 16];

const FORMATS = [
  ['R8', 'f'], ['RG8', 'f'], ['RGBA8', 'f'], ['SRGB8_ALPHA8', 'f'], ['RGB10_A2', 'f'], ['R8_SNORM', 'f'], ['RGBA8_SNORM', 'f'],
  ['R16F', 'f'], ['RG16F', 'f'], ['RGBA16F', 'f'], ['R32F', 'f'], ['RGBA32F', 'f'], ['R11F_G11F_B10F', 'f'],
  ['R8UI', 'u'], ['RGBA8UI', 'u'], ['RGBA16UI', 'u'], ['RGBA32UI', 'u'], ['RGBA8I', 'i'],
  ['DEPTH_COMPONENT16', 'f'], ['DEPTH_COMPONENT24', 'f'], ['DEPTH_COMPONENT32F', 'f'], ['DEPTH24_STENCIL8', 'f'], ['DEPTH32F_STENCIL8', 'f'],
];
const levelsFor = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

const sections = {};

sections.F20 = () => {
  const { gl } = mkgl(['EXT_color_buffer_float']);
  const out = { sizes: {}, tooHigh: {} };
  for (const [w, h] of [[5, 3], [100, 37]]) {
    const L = levelsFor(w, h);
    const expected = []; for (let n = 0; n < L; n++) expected.push([Math.max(1, w >> n), Math.max(1, h >> n)]);
    const key = w + 'x' + h;
    out.sizes[key] = { levels: L, expected: expected.join(' '), formats: {} };
    for (const [name, cls] of FORMATS) {
      drain(gl);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, L, gl[name], w, h);
      const e = ERR(gl);
      if (e !== 'NO_ERROR') { out.sizes[key].formats[name] = e; continue; }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const sam = cls === 'u' ? 'usampler2D' : cls === 'i' ? 'isampler2D' : 'sampler2D';
      const c = compile(gl, VS, FSH + 'uniform ' + sam + ' t;\nvoid main(){ ivec2 s = textureSize(t, int(gl.FragCoord.x)); o = vec4(float(s.x), float(s.y), 0., 255.)/255.; }'.replace('gl.FragCoord', 'gl_FragCoord'));
      const f = targetOf(gl, L, 1); gl.useProgram(c.p); gl.viewport(0, 0, L, 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Uint8Array(4 * L); gl.readPixels(0, 0, L, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const got = []; for (let n = 0; n < L; n++) got.push([px[4 * n], px[4 * n + 1]]);
      out.sizes[key].formats[name] = got.join(' ') === expected.join(' ') ? 'match' : got.join(' ');
    }
  }
  for (const [name] of [['RGBA8'], ['DEPTH_COMPONENT24'], ['RGBA32F']]) {
    const r = {};
    for (const [w, h] of [[5, 3], [100, 37]]) {
      drain(gl); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, levelsFor(w, h) + 1, gl[name], w, h); r[w + 'x' + h] = ERR(gl);
    }
    out.tooHigh[name] = r;
  }
  return out;
};

sections.F21 = () => {
  const run = (exts) => {
    const { gl, got } = mkgl(exts);
    const res = {};
    for (const [name] of FORMATS) {
      drain(gl); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 5, gl[name], 16, 16);
      if (ERR(gl) !== 'NO_ERROR') { res[name] = 'storage-error'; continue; }
      gl.generateMipmap(gl.TEXTURE_2D); res[name] = ERR(gl);
    }
    return { extensions: got, results: res };
  };
  return { noExtensions: run([]), withExtensions: run(['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear']), halfFloatOnly: run(['EXT_color_buffer_half_float']), floatNoLinear: run(['EXT_color_buffer_float']) };
};

sections.F23 = () => {
  const { gl } = mkgl([]);
  const out = {};
  const t = chain(gl, 16, 5, VALS);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  out.clearReadback = [];
  const c = compile(gl, VS, FSH + 'uniform sampler2D t; uniform float v; void main(){ o = vec4(v); }');
  for (let n = 0; n < 5; n++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, n);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.useProgram(c.p); gl.viewport(0, 0, 16 >> n, 16 >> n); gl.uniform1f(gl.getUniformLocation(c.p, 'v'), (VALS[n] / 2) / 255); drain(gl);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.clearReadback.push({ level: n, status: st === gl.FRAMEBUFFER_COMPLETE ? 'complete' : st, draw: ERR(gl), value: px[0] });
  }
  const feedback = (minFilter, base, max) => {
    const { gl: g } = mkgl([]);
    const tex = chain(g, 16, 5, VALS);
    par(g, tex, { TEXTURE_MIN_FILTER: minFilter, TEXTURE_MAG_FILTER: 'NEAREST', TEXTURE_BASE_LEVEL: base, TEXTURE_MAX_LEVEL: max });
    const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 1);
    const p = compile(g, VS, FSH + 'uniform sampler2D t; void main(){ o = texture(t, vec2(.5)); }');
    g.useProgram(p.p); g.viewport(0, 0, 8, 8); drain(g);
    g.drawArrays(g.TRIANGLES, 0, 3);
    const draw = ERR(g);
    const px = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    return { draw, levelOneAfter: px[0] };
  };
  const withSampler = (minFilter, base, max) => {
    const { gl: g } = mkgl([]);
    const tex = chain(g, 16, 5, VALS);
    par(g, tex, { TEXTURE_BASE_LEVEL: base, TEXTURE_MAX_LEVEL: max });
    const s = g.createSampler(); g.samplerParameteri(s, g.TEXTURE_MIN_FILTER, g[minFilter]); g.samplerParameteri(s, g.TEXTURE_MAG_FILTER, g.NEAREST);
    const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 1);
    const p = compile(g, VS, FSH + 'uniform sampler2D t; void main(){ o = texture(t, vec2(.5)); }');
    g.useProgram(p.p); g.viewport(0, 0, 8, 8); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex); g.bindSampler(0, s); drain(g);
    g.drawArrays(g.TRIANGLES, 0, 3);
    return ERR(g);
  };
  out.samplerObjectAttachedLevel1 = {
    samplerNEAREST_base0_max4: withSampler('NEAREST', 0, 4),
    samplerNMN_base0_max4: withSampler('NEAREST_MIPMAP_NEAREST', 0, 4),
    samplerNMN_base0_max0: withSampler('NEAREST_MIPMAP_NEAREST', 0, 0),
    samplerNMN_base2_max2: withSampler('NEAREST_MIPMAP_NEAREST', 2, 2),
  };
  out.samplingAttachedLevel = {
    nearest_base0_max4: feedback('NEAREST', 0, 4),
    nearestMipmapNearest_base0_max4: feedback('NEAREST_MIPMAP_NEAREST', 0, 4),
    nearest_base0_max0_attach1: feedback('NEAREST', 0, 0),
    nearest_base2_max2_attach1: feedback('NEAREST', 2, 2),
    nearest_base1_max1_attach1: feedback('NEAREST', 1, 1),
  };
  return out;
};

sections.F24 = () => {
  const { gl } = mkgl([]);
  const t = chain(gl, 16, 5, VALS);
  par(gl, t, { TEXTURE_MIN_FILTER: 'LINEAR_MIPMAP_NEAREST', TEXTURE_MAG_FILTER: 'NEAREST' });
  const s = gl.createSampler();
  const out = { cases: {} };
  const run = (name, minF, params, vp) => {
    drain(gl);
    gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, gl[minF]); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    for (const k in params) gl.samplerParameterf(s, gl[k], params[k]);
    const e1 = ERR(gl);
    const r = sample(gl, 'o = texture(t, gl_FragCoord.xy / ' + vp + '.);', vp, vp, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.bindSampler(0, s); });
    out.cases[name] = { setError: e1, getMin: gl.getSamplerParameter(s, gl.TEXTURE_MIN_LOD), getMax: gl.getSamplerParameter(s, gl.TEXTURE_MAX_LOD), value: r.px && r.px[0], draw: r.draw };
  };
  run('min2_max1000_vp16', 'LINEAR_MIPMAP_NEAREST', { TEXTURE_MIN_LOD: 2, TEXTURE_MAX_LOD: 1000 }, 16);
  run('min0_max1_vp1', 'LINEAR_MIPMAP_NEAREST', { TEXTURE_MIN_LOD: 0, TEXTURE_MAX_LOD: 1 }, 1);
  run('min3_max1_vp16', 'LINEAR_MIPMAP_NEAREST', { TEXTURE_MIN_LOD: 3, TEXTURE_MAX_LOD: 1 }, 16);
  run('min3_max1_vp1', 'LINEAR_MIPMAP_NEAREST', { TEXTURE_MIN_LOD: 3, TEXTURE_MAX_LOD: 1 }, 1);
  run('min1_max3_vp1_defaultMinMaxReset', 'LINEAR_MIPMAP_NEAREST', { TEXTURE_MIN_LOD: -1000, TEXTURE_MAX_LOD: 1000 }, 1);
  run('linear_vp1', 'LINEAR', { TEXTURE_MIN_LOD: -1000, TEXTURE_MAX_LOD: 1000 }, 1);
  run('nearest_vp1', 'NEAREST', {}, 1);
  drain(gl); gl.samplerParameterf(s, 0x8501, 1); out.lodBiasEnumError = ERR(gl);
  return out;
};

sections.F25 = () => {
  const { gl } = mkgl([]);
  const out = {};
  const mipTex = chain(gl, 4, 3, [0, 100, 200]);
  const spat = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, spat);
  gl.texStorage2D(gl.TEXTURE_2D, 3, gl.RGBA8, 4, 2);
  gl.texSubImage2D(gl.TEXTURE_2D, 1, 0, 0, 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255, 200, 200, 200, 255]));
  for (const f of ['NEAREST_MIPMAP_NEAREST', 'LINEAR_MIPMAP_NEAREST', 'NEAREST_MIPMAP_LINEAR', 'LINEAR_MIPMAP_LINEAR']) {
    const s = gl.createSampler(); gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, gl[f]); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const mip = sample(gl, 'o = textureLod(t, vec2(.5), 0.6);', 1, 1, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mipTex); gl.bindSampler(0, s); });
    const sp = sample(gl, 'o = textureLod(t, vec2(.5, .5), 1.);', 1, 1, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, spat); gl.bindSampler(0, s); });
    out[f] = { mipProbe_lod0p6_levels_0_100_200: mip.px && mip.px[0], spatialProbeLevel1_texels_0_200_at_center: sp.px && sp.px[0] };
  }
  return out;
};

sections.F26 = () => {
  const run = (exts) => {
    const { gl, got } = mkgl(exts);
    const res = {};
    const cases = [['RGBA8', 'f'], ['R8UI', 'u'], ['RGBA8I', 'i'], ['DEPTH_COMPONENT24', 'd'], ['DEPTH_COMPONENT32F', 'd'], ['RGBA32F', 'f'], ['RGBA16F', 'f']];
    for (const [name, cls] of cases) {
      res[name] = {};
      for (const filt of ['LINEAR_MIPMAP_LINEAR', 'NEAREST_MIPMAP_NEAREST', 'LINEAR_MIPMAP_NEAREST']) {
        drain(gl);
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texStorage2D(gl.TEXTURE_2D, 3, gl[name], 4, 4);
        if (ERR(gl) !== 'NO_ERROR') { res[name][filt] = 'storage-error'; continue; }
        const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        let filled = true;
        for (let n = 0; n < 3; n++) {
          if (cls === 'd') { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, n); gl.clearBufferfv(gl.DEPTH, 0, [0.5]); }
          else {
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, n);
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { filled = false; break; }
            if (cls === 'u') gl.clearBufferuiv(gl.COLOR, 0, [100, 0, 0, 0]);
            else if (cls === 'i') gl.clearBufferiv(gl.COLOR, 0, [100, 0, 0, 0]);
            else gl.clearBufferfv(gl.COLOR, 0, [0.5, 0.5, 0.5, 1]);
          }
        }
        if (!filled) { res[name][filt] = 'not-renderable'; continue; }
        gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl[filt]); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        const samp = cls === 'u' ? 'usampler2D' : cls === 'i' ? 'isampler2D' : 'sampler2D';
        const body = cls === 'u' || cls === 'i' ? 'o = vec4(textureLod(t, vec2(.5), 0.5)) / 255.;' : 'o = vec4(textureLod(t, vec2(.5), 0.5).r, 0., 0., 1.);';
        const c = compile(gl, VS, FSH + 'uniform ' + samp + ' t; void main(){ ' + body + ' }');
        const tg = targetOf(gl, 1, 1); gl.useProgram(c.p); gl.viewport(0, 0, 1, 1);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        res[name][filt] = px[0] + '/' + px[3];
      }
    }
    return { extensions: got, redOverAlphaOfRgba8Readback: res };
  };
  return { colorBufferFloatOnly: run(['EXT_color_buffer_float', 'EXT_color_buffer_half_float']), withFloatLinear: run(['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear']) };
};

sections.F27 = () => {
  const { gl } = mkgl([]);
  const t = chain(gl, 16, 5, VALS);
  par(gl, t, { TEXTURE_MIN_FILTER: 'NEAREST_MIPMAP_NEAREST', TEXTURE_MAG_FILTER: 'NEAREST' });
  const out = { fragment: {}, vertex: {}, extension: {} };
  const frag = {
    textureLod: 'o = textureLod(t, vec2(.5), 1.);',
    texelFetch_lod: 'o = texelFetch(t, ivec2(0), 2);',
    textureSize_lod: 'ivec2 s = textureSize(t, 1); o = vec4(float(s.x), float(s.y), 0., 255.)/255.;',
    textureGrad: 'o = textureGrad(t, vec2(.5), vec2(0.5, 0.), vec2(0., 0.5));',
    textureQueryLevels: 'o = vec4(float(textureQueryLevels(t)) / 255.);',
    textureQueryLod: 'o = vec4(textureQueryLod(t, vec2(.5)), 0., 1.);',
  };
  for (const k in frag) {
    const r = sample(gl, frag[k], 4, 4, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); });
    out.fragment[k] = r.compile !== undefined ? 'compile-error: ' + r.compile : { draw: r.draw, value: r.px[0] };
  }
  const v = compile(gl, FSH.replace('out vec4 o;\n', '') + 'uniform sampler2D t; void main(){ vec4 c = textureLod(t, vec2(.5), 1.); gl_Position = vec4(0., 0., 0., 1.) + c * 0.; gl_PointSize = 1.; }', FSH + 'void main(){ o = vec4(1); }');
  out.vertex.textureLod = v.ok ? 'compiled+linked' : 'error: ' + v.log;
  for (const behavior of ['enable', 'require', 'warn']) {
    const ex = compile(gl, VS, '#version 300 es\n#extension GL_ARB_texture_query_levels : ' + behavior + '\nprecision highp float; uniform sampler2D t; out vec4 o; void main(){ o = vec4(1); }');
    out.extension['GL_ARB_texture_query_levels_' + behavior] = ex.ok ? 'accepted' : 'error: ' + ex.log;
    const use = compile(gl, VS, '#version 300 es\n#extension GL_ARB_texture_query_levels : ' + behavior + '\nprecision highp float; uniform sampler2D t; out vec4 o; void main(){ o = vec4(float(textureQueryLevels(t))); }');
    out.extension['GL_ARB_texture_query_levels_' + behavior + '_used'] = use.ok ? 'accepted' : 'error: ' + use.log;
  }
  return out;
};

sections.F29 = () => {
  const { gl } = mkgl([]);
  const t = chain(gl, 16, 5, VALS);
  par(gl, t, { TEXTURE_MIN_FILTER: 'NEAREST_MIPMAP_NEAREST', TEXTURE_MAG_FILTER: 'NEAREST', TEXTURE_BASE_LEVEL: 0, TEXTURE_MAX_LEVEL: 4 });
  const fetch = (lod, x, y) => {
    const r = sample(gl, 'o = texelFetch(t, ivec2(' + x + ', ' + y + '), ' + lod + ');', 1, 1, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); });
    return r.px.join(',');
  };
  const out = { base0_levelsAre_255_128_64_32_16: {}, base1: {} };
  for (const lod of [-1, 0, 4, 5, 6, 10, 100]) out.base0_levelsAre_255_128_64_32_16['lod' + lod] = fetch(lod, 0, 0);
  out.base0_levelsAre_255_128_64_32_16.lod4_outOfBounds_x5 = fetch(4, 5, 0);
  out.base0_levelsAre_255_128_64_32_16.lod0_outOfBounds_x16 = fetch(0, 16, 0);
  par(gl, t, { TEXTURE_BASE_LEVEL: 1 });
  for (const lod of [-1, 0, 1, 2, 3, 4, 5]) out.base1['texelFetch_lod' + lod] = fetch(lod, 0, 0);
  const sz = sample(gl, 'ivec2 s = textureSize(t, 0); o = vec4(float(s.x), float(s.y), 0., 255.)/255.;', 1, 1, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); });
  out.base1.textureSize_lod0 = sz.px.slice(0, 2).join(',');
  const tl = sample(gl, 'o = textureLod(t, vec2(.5), 0.);', 1, 1, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); });
  out.base1.textureLod_lod0 = tl.px.join(',');
  par(gl, t, { TEXTURE_BASE_LEVEL: 2, TEXTURE_MAX_LEVEL: 3 });
  for (const lod of [-1, 0, 1, 2, 3, 4]) out['base2_max3_texelFetch_lod' + lod] = fetch(lod, 0, 0);
  return out;
};

sections.F31 = () => {
  const { gl } = mkgl([]);
  const mk = (levels, p) => {
    const t = chain(gl, 16, levels, [200, 128, 64, 32, 16]);
    par(gl, t, Object.assign({ TEXTURE_MIN_FILTER: 'LINEAR_MIPMAP_LINEAR', TEXTURE_MAG_FILTER: 'LINEAR' }, p || {}));
    const r = sample(gl, 'o = texture(t, vec2(.5));', 16, 16, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); });
    return r.px.join(',');
  };
  const mutable = (levels, p) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    for (let n = 0; n < levels; n++) gl.texImage2D(gl.TEXTURE_2D, n, gl.RGBA8, 16 >> n, 16 >> n, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4 * (16 >> n) * (16 >> n)).fill([200, 128, 64, 32, 16][n]));
    par(gl, t, Object.assign({ TEXTURE_MIN_FILTER: 'LINEAR_MIPMAP_LINEAR', TEXTURE_MAG_FILTER: 'LINEAR' }, p || {}));
    const r = sample(gl, 'o = texture(t, vec2(.5));', 16, 16, () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); });
    return r.px.join(',');
  };
  return {
    mutable_level0only_LMIL: mutable(1),
    mutable_level0only_LINEAR: mutable(1, { TEXTURE_MIN_FILTER: 'LINEAR' }),
    mutable_level0only_LMIL_maxLevel0: mutable(1, { TEXTURE_MAX_LEVEL: 0 }),
    mutable_fullChain_LMIL: mutable(5),
    mutable_levels0to2_LMIL: mutable(3),
    level0only_LMIL: mk(1),
    level0only_LINEAR: mk(1, { TEXTURE_MIN_FILTER: 'LINEAR' }),
    level0only_LMIL_maxLevel0: mk(1, { TEXTURE_MAX_LEVEL: 0 }),
    fullChain_LMIL: mk(5),
    fullChain_LMIL_maxLevel0: mk(5, { TEXTURE_MAX_LEVEL: 0 }),
    fullChain_LMIL_base2_max2: mk(5, { TEXTURE_BASE_LEVEL: 2, TEXTURE_MAX_LEVEL: 2 }),
    fullChain_LMIL_base1_max3: mk(5, { TEXTURE_BASE_LEVEL: 1, TEXTURE_MAX_LEVEL: 3 }),
  };
};

sections.F32 = () => {
  const { gl } = mkgl([]);
  const run = (params, attach, tag) => {
    drain(gl);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 3, gl.RGBA8, 4, 4);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    for (let n = 0; n < 3; n++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, n); gl.clearColor((n + 1) / 4, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    par(gl, t, params);
    drain(gl);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, attach);
    const attachErr = ERR(gl);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? 'COMPLETE' : 'INCOMPLETE';
    const w = Math.max(1, 4 >> attach);
    const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const readErr = ERR(gl);
    gl.clearColor(0, 1, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const clearErr = ERR(gl);
    const after = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, after);
    drain(gl);
    return { tag, attachErr, status, readErr, read: Array.from(px).join(','), clearErr, afterClear: Array.from(after).join(','), levelWidth: w };
  };
  return {
    attach1_base0_max2: run({ TEXTURE_BASE_LEVEL: 0, TEXTURE_MAX_LEVEL: 2 }, 1),
    attach0_base2_max2: run({ TEXTURE_BASE_LEVEL: 2, TEXTURE_MAX_LEVEL: 2 }, 0),
    attach1_base2_max2: run({ TEXTURE_BASE_LEVEL: 2, TEXTURE_MAX_LEVEL: 2 }, 1),
    attach0_base1_max2: run({ TEXTURE_BASE_LEVEL: 1, TEXTURE_MAX_LEVEL: 2 }, 0),
    attach2_base0_max0: run({ TEXTURE_BASE_LEVEL: 0, TEXTURE_MAX_LEVEL: 0 }, 2),
  };
};

const wgpuScope = async (device, fn) => {
  device.pushErrorScope('validation');
  let r; let thrown = null;
  try { r = await fn(); } catch (e) { thrown = String(e).slice(0, 160); }
  const err = await device.popErrorScope();
  return { result: r, validationError: err ? err.message.split('\n')[0].slice(0, 200) : null, thrown };
};

const wgpuSetup = async () => {
  if (!navigator.gpu) throw new Error('navigator.gpu is undefined');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('requestAdapter returned null');
  const device = await adapter.requestDevice();
  const info = adapter.info || {};
  return { adapter, device, info: { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, isFallbackAdapter: adapter.isFallbackAdapter } };
};

const readF32 = async (device, buf, size) => {
  const rb = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(buf, 0, rb, 0, size); device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ); const a = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); return a;
};

const gpuSections = {};

gpuSections.samplerAndCounts = async (device) => {
  const out = {};
  out.sampler_min3_max1 = await wgpuScope(device, () => { device.createSampler({ lodMinClamp: 3, lodMaxClamp: 1 }); });
  out.sampler_min2_max2 = await wgpuScope(device, () => { device.createSampler({ lodMinClamp: 2, lodMaxClamp: 2 }); });
  out.sampler_min0_max0 = await wgpuScope(device, () => { device.createSampler({ lodMinClamp: 0, lodMaxClamp: 0 }); });
  out.sampler_min_negative = await wgpuScope(device, () => { device.createSampler({ lodMinClamp: -1 }); });
  out.sampler_defaults = await wgpuScope(device, () => { const s = device.createSampler({}); return s.label === '' ? 'created' : 'created'; });
  for (const [w, h, n] of [[5, 3, 3], [5, 3, 4], [100, 37, 7], [100, 37, 8]]) {
    out['texture_' + w + 'x' + h + '_levels' + n] = await wgpuScope(device, () => { device.createTexture({ size: [w, h], mipLevelCount: n, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING }); return 'created'; });
  }
  return out;
};

gpuSections.viewAndLoad = async (device) => {
  const tex = device.createTexture({ size: [16, 16], mipLevelCount: 5, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
  for (let n = 0; n < 5; n++) {
    const s = 16 >> n; const data = new Uint8Array(256 * s).fill(VALS[n]);
    device.queue.writeTexture({ texture: tex, mipLevel: n }, data, { bytesPerRow: 256, rowsPerImage: s }, [s, s]);
  }
  const module = device.createShaderModule({ code:
    '@group(0) @binding(0) var t: texture_2d<f32>;\n@group(0) @binding(1) var<storage, read_write> out: array<vec4<f32>>;\n' +
    '@compute @workgroup_size(1) fn main() {\n out[0] = vec4<f32>(vec2<f32>(textureDimensions(t, 0)), f32(textureNumLevels(t)), 0.0);\n' +
    ' let ls = array<u32, 9>(0u, 1u, 2u, 3u, 4u, 5u, 6u, 10u, 100u);\n for (var i = 0u; i < 9u; i++) { out[1u + i] = textureLoad(t, vec2<i32>(0, 0), ls[i]); }\n}' });
  const compileInfo = await module.getCompilationInfo();
  const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const out = {};
  const views = { full: {}, base1_count3: { baseMipLevel: 1, mipLevelCount: 3 }, base2_count1: { baseMipLevel: 2, mipLevelCount: 1 }, base3_count2: { baseMipLevel: 3, mipLevelCount: 2 } };
  for (const k in views) {
    const buf = device.createBuffer({ size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const r = await wgpuScope(device, async () => {
      const bg = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView(views[k]) }, { binding: 1, resource: { buffer: buf } }] });
      const enc = device.createCommandEncoder(); const p = enc.beginComputePass(); p.setPipeline(pipeline); p.setBindGroup(0, bg); p.dispatchWorkgroups(1); p.end(); device.queue.submit([enc.finish()]);
      const a = await readF32(device, buf, 256);
      const o = { dims0_numLevels: [a[0], a[1], a[2]].join(','), loadByLevel: {} };
      [0, 1, 2, 3, 4, 5, 6, 10, 100].forEach((l, i) => { o.loadByLevel['lod' + l] = Math.round(a[4 * (1 + i)] * 255) + '/' + a[4 * (1 + i) + 3]; });
      return o;
    });
    out[k] = r;
  }
  out.viewErrors = {
    count0: await wgpuScope(device, () => { tex.createView({ mipLevelCount: 0 }); return 'created'; }),
    pastEnd: await wgpuScope(device, () => { tex.createView({ baseMipLevel: 3, mipLevelCount: 3 }); return 'created'; }),
    baseBeyond: await wgpuScope(device, () => { tex.createView({ baseMipLevel: 5 }); return 'created'; }),
  };
  out.shaderMessages = compileInfo.messages.map((m) => m.message).slice(0, 3);
  return out;
};

gpuSections.writeAndCopyAtLevel = async (device) => {
  const tex = device.createTexture({ size: [100, 37], mipLevelCount: 7, format: 'rgba8unorm', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
  const out = {};
  const data = new Uint8Array(256 * 9); for (let y = 0; y < 9; y++) for (let x = 0; x < 25; x++) data[256 * y + 4 * x] = 1 + x + 10 * y;
  out.write_level2_25x9 = await wgpuScope(device, () => { device.queue.writeTexture({ texture: tex, mipLevel: 2 }, data, { bytesPerRow: 256, rowsPerImage: 9 }, [25, 9]); return 'ok'; });
  out.write_level2_26x9 = await wgpuScope(device, () => { device.queue.writeTexture({ texture: tex, mipLevel: 2 }, new Uint8Array(256 * 9), { bytesPerRow: 256, rowsPerImage: 9 }, [26, 9]); return 'ok'; });
  out.write_level2_100x37 = await wgpuScope(device, () => { device.queue.writeTexture({ texture: tex, mipLevel: 2 }, new Uint8Array(512 * 37), { bytesPerRow: 512, rowsPerImage: 37 }, [100, 37]); return 'ok'; });
  out.write_level7 = await wgpuScope(device, () => { device.queue.writeTexture({ texture: tex, mipLevel: 7 }, new Uint8Array(256), { bytesPerRow: 256 }, [1, 1]); return 'ok'; });
  const buf = device.createBuffer({ size: 256 * 9, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  out.copyTextureToBuffer_level2 = await wgpuScope(device, async () => {
    const enc = device.createCommandEncoder(); enc.copyTextureToBuffer({ texture: tex, mipLevel: 2 }, { buffer: buf, bytesPerRow: 256, rowsPerImage: 9 }, [25, 9]); device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ); const a = new Uint8Array(buf.getMappedRange().slice(0)); buf.unmap();
    return { firstTexelR: a[0], lastTexelR_expected_245: a[256 * 8 + 4 * 24], roundTrip: a[0] === 1 && a[256 * 8 + 4 * 24] === 1 + 24 + 80 };
  });
  const tmp = device.createBuffer({ size: 256 * 37, usage: GPUBufferUsage.COPY_DST });
  out.copyTextureToBuffer_level2_26x9 = await wgpuScope(device, () => { const enc = device.createCommandEncoder(); enc.copyTextureToBuffer({ texture: tex, mipLevel: 2 }, { buffer: tmp, bytesPerRow: 256, rowsPerImage: 9 }, [26, 9]); device.queue.submit([enc.finish()]); return 'ok'; });
  out.copyTextureToBuffer_level7 = await wgpuScope(device, () => { const enc = device.createCommandEncoder(); enc.copyTextureToBuffer({ texture: tex, mipLevel: 7 }, { buffer: tmp, bytesPerRow: 256 }, [1, 1]); device.queue.submit([enc.finish()]); return 'ok'; });
  return out;
};

window.runSection = async (api, name) => {
  if (api === 'webgl2') return sections[name]();
  const { device, info } = await wgpuSetup();
  const r = await gpuSections[name](device);
  device.destroy();
  return { adapter: info, data: r };
};
window.webgpuProbe = async () => { const { device, info } = await wgpuSetup(); device.destroy(); return info; };
window.webgl2Probe = () => { const { gl } = mkgl(['WEBGL_debug_renderer_info', 'EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear']); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), extensions: ['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear'].filter((e) => gl.getExtension(e)) }; };
`;

const WEBGL2_SECTIONS = ['F20', 'F21', 'F23', 'F24', 'F25', 'F26', 'F27', 'F29', 'F31', 'F32'];
const WEBGPU_SECTIONS = ['samplerAndCounts', 'viewAndLoad', 'writeAndCopyAtLevel'];

interface SectionResult {
  api: 'webgl2' | 'webgpu';
  status: 'ran' | 'not run';
  reason?: string;
  data?: unknown;
}

async function main(): Promise<void> {
  const browserSettings = gateBrowserSettings(process.env);
  const browser = await chromium.launch(browserSettings.launch);
  const sections: Record<string, SectionResult> = {};
  let environment: Record<string, unknown> = {};
  try {
    const page = await browser.newPage();
    await page.route('https://measure.test/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>mip</title>' }),
    );
    await page.goto('https://measure.test/');
    await page.evaluate(PAGE_JS);
    const attempt = async (probe: string): Promise<unknown> =>
      page.evaluate(
        `(async () => { try { return await window.${probe}(); } catch (e) { return { error: String(e) }; } })()`,
      );
    environment = {
      browser: browser.version(),
      launchArgs: browserSettings.launch.args,
      webgl2: await attempt('webgl2Probe'),
      webgpu: await attempt('webgpuProbe'),
    };
    const gpuProbe = environment.webgpu as { error?: string };
    const run = async (api: 'webgl2' | 'webgpu', name: string): Promise<void> => {
      const key = `${api}.${name}`;
      if (api === 'webgpu' && gpuProbe.error !== undefined) {
        sections[key] = { api, status: 'not run', reason: gpuProbe.error };
        return;
      }
      const outcome = (await page.evaluate(
        `(async () => { try { return { data: await window.runSection(${JSON.stringify(api)}, ${JSON.stringify(name)}) }; } catch (e) { return { error: String(e) }; } })()`,
      )) as { data?: unknown; error?: string };
      sections[key] =
        outcome.error === undefined
          ? { api, status: 'ran', data: outcome.data }
          : { api, status: 'not run', reason: outcome.error };
    };
    for (const name of WEBGL2_SECTIONS) await run('webgl2', name);
    for (const name of WEBGPU_SECTIONS) await run('webgpu', name);
  } finally {
    await browser.close();
  }
  const report = { environment, sections };
  console.log(JSON.stringify(report, null, 2));
  for (const [key, s] of Object.entries(sections))
    console.log(
      s.status === 'ran' ? `ran      ${key}` : `not run  ${key}: ${s.reason ?? 'unknown'}`,
    );
}

await main();
