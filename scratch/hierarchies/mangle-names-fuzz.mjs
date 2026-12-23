const r=process.cwd();const {compile,reflect,emitModule,emitGlslModule,packModule}=await import(r+'/src/index.ts');const {obfuscate,mangle,inline}=await import(r+'/src/emit-prod.ts');const {repack}=await import(r+'/src/emit.ts');const {spellingsOf}=await import(r+'/src/core/spelling-plan.ts')
let sd=Number(process.argv[2]);const rnd=()=>{sd=(sd*1103515245+12345)&0x7fffffff;return (sd>>8)/0x7fffff};const N=['c','c_','c_1','c_2','uv','uv_','uv_1','u_block','u_block_','u_block_1','_value_','_value_1','sample','sample_','filter','a','a_','b','b_','sin_','u','T','T_','texture_','sample$','sample__','uv$','uv__','c__','u_block__','a$'];const pk=()=>N[Math.min(N.length-1,Math.floor(rnd()*N.length))]
const loop='for (let i = 0; i < 3; i++) { ';let c={n:0,refused:0,ok:0,respelled:0},bad=[]
const count=Number(process.argv[3]);for(let k=0;k<count;k++){const used=new Set();const g=()=>{let x;do x=pk();while(used.has(x));used.add(x);return x};const h=g(),h2=g(),K=g(),B=g(),St=g(),O=g();const p=pk(),l=pk(),hp=pk(),hl=pk(),fd=pk(),vf=pk(),fv=pk();
const two=rnd()<.5;const src=`"use typeshade";
declare const ${B}: uniform<${rnd()<.5?St:'vec4f'}>;
interface ${St} { ${fd}: vec4f; }
const ${K}: f32 = 3.;
const ${O}: override<f32> = 2.;
function ${h}(${hp}: f32): f32 { let ${hl===hp?hl+'q':hl} = ${hp}; ${loop}${hl===hp?hl+'q':hl} += sin(${hl===hp?hl+'q':hl}); } return ${hl===hp?hl+'q':hl}; }
function ${h2}(zz: f32): f32 { return ${h}(${h}(zz)) * ${K} * ${O}; }
interface VOut { pos: builtin<"position">; ${vf}: f32; }
${two?`@vertex export function vs(vi: builtin<"vertex_index">): VOut { return { pos: vec4(f32(vi)), ${vf}: ${h2}(1.) }; }`:''}
@fragment export function fs(${two?`${fv}: VOut`:`${p}: location<0, f32>`}): vec4 { let ${l==(two?fv:p)?l+'z':l} = ${two?`${fv}.${vf}`:p}; ${loop}${l==(two?fv:p)?l+'z':l} += sin(${l==(two?fv:p)?l+'z':l}); } return vec4(${l==(two?fv:p)?l+'z':l} + ${two?`${fv}.${vf}`:p}); }`;c.n++
let R;try{R=compile(src,{fileName:'a.shade.ts'})}catch{c.refused++;continue}if(R.diagnostics.some(d=>d.category==='error')){c.refused++;c[R.diagnostics.find(d=>d.category==='error').code]=(c[R.diagnostics.find(d=>d.category==='error').code]??0)+1;continue}
const m=R.module;let dev=true;try{emitModule(m);emitGlslModule(m,'fragment');if(two)emitGlslModule(m,'vertex')}catch{dev=false}
const s=mangle().transformIR(m);const why=[];if(!dev)c.devFails=(c.devFails??0)+1;if(dev&&JSON.stringify(reflect(s))!==JSON.stringify(reflect(m)))why.push('reflect');if(spellingsOf(m).wgsl.members.size)c.respelled++
if(dev){for(const [n,f] of [['wgsl',()=>emitModule(s)],['glsl',()=>emitGlslModule(s,'fragment')],['emit',()=>emitModule(m,{plugins:obfuscate()})],['emitg',()=>emitGlslModule(m,'fragment',{plugins:obfuscate()})],['repack',()=>{const q=packModule(s,{ir:true});const z=repack(JSON.parse(JSON.stringify(q)));if(JSON.stringify(q)!==JSON.stringify(z))throw Error('differs')}]])try{f()}catch(e){why.push(n+': '+e.message.slice(0,140))}}
if(why.length)bad.push([why,src]);else c.ok++}
console.log(JSON.stringify(c),'bad',bad.length);const seen={};for(const [w,s] of bad){const key=w[0].slice(0,30);seen[key]=(seen[key]??0)+1;if(seen[key]<=1)console.log(w,s)}console.log(seen)
