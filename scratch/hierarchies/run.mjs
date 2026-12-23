const root=process.argv[2], N=Number(process.argv[3]??120), only=process.argv[4]
const {compile,emitModule,emitGlslModule}=await import(root+'/src/index.ts'); const DF=await import(root+'/src/testing/direct-form.ts')
const {compileModule}=await import(root+'/src/core/oracle.ts')
const {optimizeAt}=await import(root+'/src/core/passes/opt/optimize.ts')
import {stripTypeScriptTypes} from 'node:module'
import {createRequire} from 'node:module'; import {createServer} from 'node:http'; import {writeFileSync} from 'node:fs'
const {chromium}=createRequire(root+'/package.json')('playwright')
let seed=1; const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff; return (seed>>8)/0x7fffff}; const pick=(a)=>a[Math.min(a.length-1,Math.floor(rnd()*a.length))]; const yes=(p)=>rnd()<p
const num=()=>pick(['1.','2.','3.','4.','5.'])
function gen(i){ seed=i*7919+17
 const abs=yes(.3), n=pick([2,3,4]); const cls=[]
 for(let k=0;k<n;k++){ const name='ABCD'[k]; const parent=k===0?undefined:(yes(.5)?cls[k-1]:pick(cls)); const params=[]; const c={name,parent,own:[],k}
  const noCtor=k>0&&yes(.25); c.noCtor=noCtor; const lines=[]
  if(yes(.5)){c.own.push('i'+name); lines.push(`i${name}: f32 = ${num()};`)}
  if(noCtor) c.params=parent.params
  else { const ps=[]; const base=parent?parent.params:[]; const mine=yes(.8)||k===0?['p'+name]:[]
   c.params=['x','y'].slice(0,k===0?1:pick([1,2])); const prop=yes(.6)&&mine.length; const body=[]
   const sig=c.params.map((p,j)=>j===0&&prop?`public ${mine[0]}: f32`:`${p}: f32`); const at0=prop?mine[0]:'x'
   if(mine.length){c.own.push(mine[0]); if(!prop){lines.push(`${mine[0]}: f32;`);}}
   if(parent) body.push(`super(${base.map(()=>`${at0} * ${num()} + ${num()}`).join(', ')});`)
   if(mine.length&&!prop) body.push(`this.${mine[0]} = ${c.params.length>1?'y':at0} + ${num()};`)
   const fs=()=>[...allOwn(c)]; if(yes(.4)&&fs().length){const f=pick(fs()); body.push(`this.${f} = this.${f} * ${num()} + ${c.params.length>1?'y':at0};`)}
   lines.push(`constructor(${sig.join(', ')}) { ${body.join(' ')} }`) }
  const fields=allOwn(c); const expr=()=>[pick(fields.length?fields:['x'])].concat(fields.filter(()=>yes(.6))).map(f=>`this.${f} * ${num()}`).join(' + ')
  if(k===0&&abs) lines.push('abstract v(): f32;'); else if(k===0||(abs&&parent.k===0)||yes(.7)) lines.push(`${k?'override ':''}v(): f32 { return ${k>0&&!(abs&&parent.k===0)&&yes(.3)?'super.v() + ':''}${expr()}; }`)
  if(k===0) lines.push(`w(): f32 { return ${expr()}; }`)
  c.abs=k===0&&abs; c.text=`${c.abs?'abstract ':''}class ${name}${parent?` extends ${parent.name}`:''} { ${lines.join(' ')} }`; cls.push(c)}
 const isA=(c,b)=>{for(let q=c;q;q=q.parent)if(q===b)return true;return false}
 const mk=(c)=>`new ${c.name}(${c.params.map(()=>`q * ${num()}`).join(', ')})`; const conc=cls.filter(c=>!c.abs)
 const bases=cls.filter(b=>conc.some(c=>c!==b&&isA(c,b)));
 const fns=bases.map(b=>`function g${b.name}(s: ${b.name}): f32 { return s.v() + s.w() * 2.; }`)
 const stm=[]; let t=[]
 conc.forEach((c,j)=>{ const bs=bases.filter(b=>isA(c,b)); if(bs.length&&yes(.85)) t.push(`g${pick(bs).name}(${mk(c)})`); if(yes(.5)){stm.push(`const o${j} = ${mk(c)};`); const f=allOwn(c); t.push(f.length?`o${j}.${pick(f)}`:`o${j}.w()`); if(bs.length&&yes(.5))t.push(`g${pick(bs).name}(o${j})`)} })
 if(!abs&&yes(.35)){const l=[pick(conc),pick(conc)]; stm.push(`const xs: array<A, 2> = [${l.map(mk).join(', ')}];`,'let s = 0.;','for (const x of xs) { s += x.v(); }'); t.push('s')}
 if(!t.length)t=['q']
 const imp=yes(.3); const lib=imp?`"use typeshade";\n${cls[0].text.replace(/^/,'export ')}\n`:undefined
 const src=`"use typeshade";\n${imp?"import { A } from './lib.shade';\n":''}${cls.slice(imp?1:0).map(c=>c.text).join('\n')}\n${fns.join('\n')}\nexport function t(q: f32): f32 { ${stm.join(' ')} return ${t.join(' + ')}; }\n@fragment export function fs(@builtin("position") p: vec4): vec4 { return vec4(t(p.x * 2.), 0., 0., 1.); }`.replace('@builtin("position") p: vec4','p: builtin<"position">')
 return {id:i,src,lib} }
function allOwn(c){const o=[];for(let q=c;q;q=q.parent)o.unshift(...q.own);return o}
const jsOf=({src,lib})=>{const s=(lib??'').replace(/"use.*\n/,'').replace(/^export /m,'')+src.replace(/"use.*\n/,'').replace(/import.*\n/,'').replace(/@fragment.*/s,'').replace('export ',''); return new Function(stripTypeScriptTypes(s,{mode:'transform'}).replace(/array</g,'')+'\nreturn t(1)')()}
let list=Array.from({length:N},(_,i)=>gen(i+1+Number(only??0))); if(process.argv[5]) list=JSON.parse((await import('node:fs')).readFileSync(process.argv[5],'utf8'))
const rows=[]; const jobs=[]
for(const g of list){ const row={id:g.id}; rows.push(row); try{row.js=jsOf(g)}catch(e){row.jsErr=e.message;continue}
 let r; try{r=compile(g.src,{fileName:'/a.shade.ts',...(g.lib?{readDocument:(f)=>/lib\.shade(\.ts)?$/.test(f)?g.lib:undefined}:{})})}catch(e){row.crash=e.message;continue}
 const er=r.diagnostics.filter(d=>d.category==='error'); if(er.length){row.refused=er[0].code+' '+er[0].message;continue}
 for(const L of ['O0','O2']){ try{const v=compileModule(optimizeAt(r.module,L),{precision:'f32'}).fns.t(1); if(Math.abs(v-row.js)>1e-3*Math.max(1,Math.abs(row.js)))row['cpu'+L]=v}catch(e){row['cpu'+L]=e.message}
  try{globalThis.__LVL=L;jobs.push({row:rows.length-1,L,wgsl:DF.wgslAt({result:r},L),glsl:emitGlslModule(r.module,'fragment',{})})}catch(e){row['emit'+L]=e.message.slice(0,200)} } row.ok=true }
const srv=createServer((_,r)=>r.end('<html></html>')); await new Promise(r=>srv.listen(0,'127.0.0.1',r))
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-webgpu','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan']}); const page=await b.newPage(); await page.goto(`http://127.0.0.1:${srv.address().port}/`)
const probeW='fn fs() -> i32 { return 1.5; }'
const run=(js)=>page.evaluate(async({js,probeW})=>{ const ad=await navigator.gpu.requestAdapter(); const dev=await ad.requestDevice(); const out=[]
 const cv=new OffscreenCanvas(1,1), gl=cv.getContext('webgl2'); gl.getExtension('EXT_color_buffer_float'); const tx=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tx); gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,1,1); const fb=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,fb); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tx,0)
 const V='#version 300 es\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}'
 const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x}; const vs=sh(gl.VERTEX_SHADER,V)
 const vm=dev.createShaderModule({code:'@vertex fn v(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{let p=vec2f(f32((i<<1u)&2u),f32(i&2u));return vec4f(p*2.-1.,0.,1.);}'})
 const pe=(await dev.createShaderModule({code:probeW}).getCompilationInfo()).messages.filter(m=>m.type==='error').length
 for(const j of js){ const o={}; const m=dev.createShaderModule({code:j.wgsl}); const e=(await m.getCompilationInfo()).messages.filter(m=>m.type==='error'); if(e.length)o.tint=e[0].message; else { const pl=await dev.createRenderPipelineAsync({layout:'auto',vertex:{module:vm},fragment:{module:m,entryPoint:'fs',targets:[{format:'rgba32float'}]}}); const T=dev.createTexture({size:[1,1],format:'rgba32float',usage:17}); const B=dev.createBuffer({size:256,usage:9}); const c=dev.createCommandEncoder(); const ps=c.beginRenderPass({colorAttachments:[{view:T.createView(),loadOp:'clear',storeOp:'store'}]}); ps.setPipeline(pl);ps.draw(3);ps.end(); c.copyTextureToBuffer({texture:T},{buffer:B,bytesPerRow:256},[1,1]); dev.queue.submit([c.finish()]); await B.mapAsync(1); o.w=new Float32Array(B.getMappedRange())[0]; B.destroy();T.destroy() }
  const f=sh(gl.FRAGMENT_SHADER,j.glsl); if(!gl.getShaderParameter(f,gl.COMPILE_STATUS))o.angle=gl.getShaderInfoLog(f); else {const p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,f);gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS))o.angle=gl.getProgramInfoLog(p); else {gl.useProgram(p);gl.viewport(0,0,1,1);gl.drawArrays(gl.TRIANGLES,0,3);const a=new Float32Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,a);o.g=a[0]} gl.deleteProgram(p)} gl.deleteShader(f); out.push(o)} return {pe,out} },{js,probeW})
let pe=0; for(let i=0;i<jobs.length;i+=40){const ch=jobs.slice(i,i+40); const r=await run(ch); pe=r.pe; r.out.forEach((o,k)=>{const j=ch[k],row=rows[j.row]; const bad=(v)=>Math.abs(v-row.js)>1e-3*Math.max(1,Math.abs(row.js)); if(o.tint)row['tint'+j.L]=o.tint; else if(bad(o.w))row['gpu'+j.L]=o.w; if(o.angle)row['angle'+j.L]=o.angle.slice(0,160); else if(bad(o.g))row['gl'+j.L]=o.g})}
await b.close(); srv.close()
const c={programs:list.length,imported:list.filter(g=>g.lib).length,jsErr:0,crash:0,refused:0,right:0,wrong:0}; const wrong=[]; const ref={}
for(const r of rows){ if(r.jsErr)c.jsErr++; else if(r.crash)c.crash++; else if(r.refused){c.refused++;const k=r.refused.slice(0,110);(ref[k]??=[]).push(r.id)} else if(Object.keys(r).some(k=>/O[02]$/.test(k))){c.wrong++;wrong.push(r)} else c.right++ }
console.log(root.split('/').pop(),'tint probe errors',pe,JSON.stringify(c)); for(const [k,v] of Object.entries(ref))console.log('  refused',v.length,k,v.slice(0,3).join(',')); for(const w of wrong.slice(0,6))console.log('  WRONG',JSON.stringify(w).slice(0,420)); const je=rows.find(r=>r.jsErr); if(je)console.log(je)
writeFileSync(process.env.OUT,JSON.stringify({rows,list}))
