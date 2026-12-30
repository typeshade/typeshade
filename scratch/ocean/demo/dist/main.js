class Fc{#e=new Set;#t=new WeakMap;track=(e,n)=>{for(const r of this.#e)r.deref()===void 0&&this.#e.delete(r);const i=this.#t.get(e);if(!n)i!==void 0&&this.#e.delete(i),this.#t.delete(e);else if(i===void 0){const r=new WeakRef(e);this.#t.set(e,r),this.#e.add(r)}};live(){return[...this.#e].map(e=>e.deref()).filter(e=>e!==void 0)}}const Ic="modulepreload",Dc=function(t){return"/"+t},us={},Ga=function(e,n,i){let r=Promise.resolve();if(n&&n.length>0){let a=function(l){return Promise.all(l.map(f=>Promise.resolve(f).then(u=>({status:"fulfilled",value:u}),u=>({status:"rejected",reason:u}))))};document.getElementsByTagName("link");const o=document.querySelector("meta[property=csp-nonce]"),c=o?.nonce||o?.getAttribute("nonce");r=a(n.map(l=>{if(l=Dc(l),l in us)return;us[l]=!0;const f=l.endsWith(".css"),u=f?'[rel="stylesheet"]':"";if(document.querySelector(`link[href="${l}"]${u}`))return;const d=document.createElement("link");if(d.rel=f?"stylesheet":Ic,f||(d.as="script"),d.crossOrigin="",d.href=l,c&&d.setAttribute("nonce",c),document.head.appendChild(d),f)return new Promise((p,m)=>{d.addEventListener("load",p),d.addEventListener("error",()=>m(Error(`Unable to preload CSS for ${l}`)))})}))}function s(a){const o=new Event("vite:preloadError",{cancelable:!0});if(o.payload=a,window.dispatchEvent(o),!o.defaultPrevented)throw a}return r.then(a=>{for(const o of a||[])o.status==="rejected"&&s(o.reason);return e().catch(s)})},Bc="load(): the CPU tier runs a module's CPU program, which this manifest does not carry; a manifest read from JSON or made by packModule() has none. Load the default export of the module's host import (change 0120, O2 (a)).";function Rc(t,e,n){const i=n===void 0?t:t.map(r=>La(r,n));return e===void 0?[...i]:e.map(r=>typeof r=="string"?r:i[r])}function La(t,e){if(!Array.isArray(t))return t;const n=t;return Array.from({length:n.length/e},(i,r)=>n.slice(r*e,(r+1)*e))}const Ir=new Float32Array(1),ps=new Uint32Array(Ir.buffer),Wc=new Int32Array(Ir.buffer);function Ua(t,e){const n=t[0]??0,i=t[1]??0,r=t.subarray(2),s=Math.min(n,r.length),a=[];let o=0,c=0;const l=u=>(ps[0]=u,Ir[0]),f=u=>{if(typeof u=="string"){const p=r[c++];switch(u){case"u32":return p;case"i32":return ps[0]=p,Wc[0];case"bool":return p!==0;case"f32":return l(p);case"f64":return l(p)+l(r[c++])}}if("vec"in u)return Array.from({length:u.vec},()=>f(u.of));if("mat"in u)return Array.from({length:u.mat[0]*u.mat[1]},()=>f(u.of));if("array"in u)return Array.from({length:u.n},()=>f(u.array));const d={};for(const[p,m]of u.struct)d[p]=f(m);return d};for(;o<s;){const u=e.sites[r[o]];if(u===void 0||o+u.words>r.length)break;const d=[r[o+1],r[o+2],r[o+3]];c=o+4;const p=u.args.map(m=>{if("label"in m)return m.label;const x=f(m.shape);return u.method==="table"&&typeof m.shape=="object"&&"mat"in m.shape?La(x,m.shape.mat[1]):x});a.push({e:{method:u.method,args:p,...u.span?{span:u.span}:{},invocation:d},seq:a.length}),o+=u.words}return a.sort((u,d)=>{const p=u.e.invocation,m=d.e.invocation;return p[2]-m[2]||p[1]-m[1]||p[0]-m[0]||u.seq-d.seq}),{events:a.map(u=>u.e),dropped:i}}const Gc={GPU:"background:#6d28d9;color:#fff;border-radius:3px;padding:0 4px",CPU:"background:#0f766e;color:#fff;border-radius:3px;padding:0 4px"},Lc="color:#888",Na=t=>t.replace(/%/g,"%%");function ja(t,e){const n=e.length===0?" ":` ${Na(e.join("  "))} `;return[`%c ${t} %c${n}`,Gc[t],Lc]}function Uc(t){return t.span===void 0?void 0:`${t.span.file.split(/[\\/]/).pop()??t.span.file}:${t.span.line+1}`}function Nc(t,e){const n=[],i=Uc(t);i!==void 0&&n.push(i),t.invocation!==void 0&&n.push(`[${t.invocation.join(", ")}]`);const r=ja(e,n);return t.method==="table"?[{method:"log",args:r},{method:"table",args:t.args}]:[{method:t.method,args:[...r,...t.args]}]}function jc(t,e){const[n,...i]=ja("GPU",[]);return{method:"warn",args:[`${n}${Na(t)}(): ${e} console calls did not fit the console buffer.`,...i]}}function Dr(t,e){for(const n of Nc(t,e))console[n.method](...n.args)}function qa(t,e){if(e===0)return;const n=jc(t,e);console[n.method](...n.args)}function qc(t,e,n){return async()=>{const i=[];for(const r of n){const s=new Uint32Array(await t.readBuffer(r.staging)),{events:a,dropped:o}=Ua(s,r.log);if(e!==void 0)for(const c of a)e(c);else{for(const c of a)Dr(c,"GPU");qa(r.entry,o)}i.push({entry:r.entry,lines:a.length,dropped:o})}return i}}function Hc(){try{return(typeof OffscreenCanvas<"u"?new OffscreenCanvas(1,1):typeof document<"u"?document.createElement("canvas"):void 0)?.getContext("webgl2")??null}catch{return null}}let Ni;function vi(){return Ni===void 0&&(Ni=Hc()),Ni}const Ha=1,Yc=8;async function Vn(t,e){try{return await t.mapAsync(Ha),e(new DataView(t.getMappedRange()))}finally{t.unmap(),t.destroy()}}async function Kc(t,e,n,i){const r=t.createBuffer({size:n,usage:Ha|Yc}),s=t.createCommandEncoder();return s.copyBufferToBuffer(e,0,r,0,n),t.queue.submit([s.finish()]),Vn(r,i)}function Br(t){const e={};if(t!==void 0)for(const n in t){const i=t[n];typeof i=="number"&&(e[n]=i)}return Object.freeze(e)}const Xc=new Set(["maxStorageBufferBindingSize","maxVertexBufferArrayStride","maxImmediateSize"]);function Fn(t){return t.startsWith("min")}function Jc(t,e="createRuntime({ limits })"){for(const n of Object.keys(t)){const i=t[n];if(!Number.isInteger(i)||i<0)throw new TypeError(`${e}: ${n} takes a whole number of 0 or more; got ${String(i)}.`);if(Fn(n)&&n.endsWith("Alignment")){let r=1;for(;r<i;)r*=2;if(i===0||r!==i||i>=2**32)throw new TypeError(`${e}: ${n} takes a power of 2 below 2^32; got ${i}.`)}else if(Xc.has(n)&&i%4!==0)throw new TypeError(`${e}: ${n} takes a multiple of 4; got ${i}.`)}}const Gt=256,Ya=Gt*2+2+1+8,qn=Gt*2,Ka=qn+1,Xa=qn+2,Ja=qn+3,Zc=t=>Math.imul(t,2654435761)>>>20;function Qc(){let t=0;const e=new Array(8).fill(0);for(let n=0;n<Gt;n++){const i=Zc(n);t=t+i>>>0,e[i&7]=e[i&7]+n>>>0}return{sum:t,bins:e}}const el=`enable subgroups;

@group(0) @binding(0) var<storage, read_write> out: array<atomic<u32>>;

var<workgroup> tile: array<u32, ${Gt}>;

@compute @workgroup_size(${Gt}) @diagnostic(off, subgroup_uniformity)
fn probe(@builtin(local_invocation_index) lid: u32, @builtin(subgroup_invocation_id) sgi: u32, @builtin(subgroup_size) sgs: u32, @builtin(subgroup_id) sgid: u32, @builtin(num_subgroups) nsg: u32) {
  atomicStore(&out[lid], sgid);
  atomicStore(&out[${Gt}u + lid], sgi);
  if ((lid == 0u)) {
    atomicStore(&out[${qn}u], sgs);
    atomicStore(&out[${Ka}u], nsg);
  }
  let v = ((lid * 2654435761u) >> 20u);
  let f = subgroupAdd(v);
  if ((sgi == 0u)) {
    tile[sgid] = f;
  }
  workgroupBarrier();
  if ((lid == 0u)) {
    var acc: u32 = 0u;
    for (var j: u32 = 0u; (j < nsg); j = (j + 1u)) {
      acc = (acc + tile[j]);
    }
    atomicStore(&out[${Xa}u], acc);
  }
  var k: u32 = (v & 7u);
  var val: u32 = lid;
  var p: bool = true;
  for (var j: u32 = 0u; (j < 128u); j = (j + 1u)) {
    if (subgroupAny(p)) {
      let key = subgroupMin(select(4294967295u, k, p));
      let m = (p && (k == key));
      let s = subgroupAdd(select(0u, val, m));
      if (subgroupElect()) {
        atomicAdd(&out[${Ja}u + key], s);
      }
      p = select(p, false, m);
    } else {
      break;
    }
  }
}
`;function tl(t,e={}){if(t.length<Ya)return null;const n=t[qn],i=t[Ka];if(n<1||i<1||n*i<Gt)return null;const{sum:r,bins:s}=Qc();if(t[Xa]!==r)return null;for(let o=0;o<8;o++)if(t[Ja+o]!==s[o])return null;let a=!0;for(let o=0;o<Gt;o++)(t[o]!==Math.floor(o/n)||t[Gt+o]!==o%n)&&(a=!1);return{minSize:typeof e.subgroupMinSize=="number"?e.subgroupMinSize:null,maxSize:typeof e.subgroupMaxSize=="number"?e.subgroupMaxSize:null,size:n,numSubgroups:i,consecutive:a}}const _r=new WeakMap;function nl(t){return _r.get(t)??null}function il(t){return t.features?.has("subgroups")===!0}const rl=1,sl=4,ds=8,al=128,ol=1;async function Za(t){const e=_r.get(t);if(e!==void 0)return e;let n=null;if(il(t))try{n=await cl(t)}catch{n=null}return _r.set(t,n),n}async function cl(t){const e=Ya*4,n=t.createBuffer({size:e,usage:al|sl|ds}),i=t.createBuffer({size:e,usage:rl|ds});try{t.pushErrorScope("validation");const s={layout:"auto",compute:{module:t.createShaderModule({code:el}),entryPoint:"probe"}},a=t.createComputePipelineAsync!==void 0?await t.createComputePipelineAsync(s):t.createComputePipeline(s),o=t.createBindGroup({layout:a.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n}}]});t.queue.writeBuffer(n,0,new ArrayBuffer(e));const c=t.createCommandEncoder(),l=c.beginComputePass();if(l.setPipeline(a),l.setBindGroup(0,o),l.dispatchWorkgroups(1,1,1),l.end(),c.copyBufferToBuffer(n,0,i,0,e),t.queue.submit([c.finish()]),await t.popErrorScope()!==null)return null;await i.mapAsync(ol);const u=new Uint32Array(i.getMappedRange().slice(0));return i.unmap(),tl(u,ll(t))}finally{n.destroy(),i.destroy()}}function ll(t){const e=t.adapterInfo;return typeof e=="object"&&e!==null?e:{}}const Qa="0.1.0",fl=Object.freeze({version:Qa,revision:null});function ul(t){const e=t.adapterInfo?.vendor??"",n=t.adapterInfo?.architecture??"";if(/apple/i.test(e)||/^apple|metal/i.test(n))return!0;const i=t.rendererString??"";if(/apple|metal/i.test(i))return!0;const r=t.userAgent??"";return!!(/\b(iPhone|iPad|Macintosh)\b/.test(r)&&/AppleWebKit/.test(r))}function pl(t){return ul(t)?"integer":"float"}const Rr=new WeakMap,hs=new WeakMap;function eo(t,e,n){if(t==="cpu")return"float";const i=e==null?void 0:hs.get(e);if(i!==void 0)return i;const r=n??Wr(t,e),s=e==null?void 0:Rr.get(e),a=pl({adapterInfo:{vendor:r.webgpu?.vendor??s?.vendor??void 0,architecture:r.webgpu?.architecture??s?.architecture??void 0},rendererString:`${r.webgl?.renderer??""} ${r.webgl?.unmaskedRenderer??""}`,userAgent:Ot(()=>globalThis.navigator?.userAgent)});return e!=null&&hs.set(e,a),a}function Ot(t){try{return t()}catch{return}}function Ct(t,e){return Ot(()=>t?.[e])}function An(t){return typeof t=="string"&&t.trim()!==""?t:null}function mr(t,e,n){const i=typeof t=="object"&&t!==null?t:void 0,r=Ct(i,"isFallbackAdapter");return Object.freeze({provenance:i===void 0?"unavailable":e,vendor:An(Ct(i,"vendor")),architecture:An(Ct(i,"architecture")),device:An(Ct(i,"device")),description:An(Ct(i,"description")),fallback:typeof r=="boolean"?r:typeof n=="boolean"?n:null})}function dl(t,e){Rr.set(t,mr(Ct(e,"info"),"adapter",Ct(e,"isFallbackAdapter")))}function Wr(t,e,n=null){let i=null,r=null;if(t==="webgpu"){const s=Ct(e??void 0,"adapterInfo"),a=e==null?void 0:Rr.get(e),o=s!==null&&typeof s=="object"?mr(s,"device",a?.fallback):a??mr(void 0,"unavailable"),c=Ot(()=>Array.from(Ct(e??void 0,"features")??[]).filter(f=>typeof f=="string").sort())??[],l=Ot(()=>Br(Ct(e??void 0,"limits")))??Object.freeze({});i=Object.freeze({...o,features:Object.freeze(c),limits:l})}else if(t==="webgl2"&&e!=null){const s=e,a=Ot(()=>s.getExtension("WEBGL_debug_renderer_info")),o=c=>c===void 0?null:An(Ot(()=>s.getParameter(c)));r=Object.freeze({vendor:o(Ot(()=>s.VENDOR)),renderer:o(Ot(()=>s.RENDERER)),unmaskedVendor:o(Ot(()=>a?.UNMASKED_VENDOR_WEBGL)),unmaskedRenderer:o(Ot(()=>a?.UNMASKED_RENDERER_WEBGL))})}return Object.freeze({build:fl,tier:t,webgpu:i,webgl:r,subgroups:n===null?null:Object.freeze({...n})})}const to=35,cn=t=>t.charCodeAt(0)===to?t.slice(1):t,no=t=>t.charCodeAt(0)===to?`the field is missing. ${JSON.stringify(t)} is a private name, which an instance holds and a plain object does not. Build the value with new`:"the field is missing",io=new WeakMap,hl=t=>io.get(t);function Ph(t,e){if(t.e.k!=="o"||e.k!=="a"||e.e.k!=="o")return;const n=new Map(e.e.f.map(([r,s])=>[cn(r),s])),i=new Array(t.st/4).fill(-1);for(const[r,s]of t.e.f)i[s/4]=n.get(cn(r))??-1;io.set(e,{logical:t,offsets:i})}class _l extends DataView{constructor(e,n,i,r){super(e),this.stride=n,this.physicalStride=i,this.offsets=r}stride;physicalStride;offsets;at(e){const n=this.offsets[e%this.stride/4];return n<0?-1:Math.floor(e/this.stride)*this.physicalStride+n}setFloat32(e,n,i){const r=this.at(e);r>=0&&super.setFloat32(r,n,i)}setInt32(e,n,i){const r=this.at(e);r>=0&&super.setInt32(r,n,i)}setUint32(e,n,i){const r=this.at(e);r>=0&&super.setUint32(r,n,i)}}function ml(t){switch(t.k){case"s":return t.t==="f64"?8:4;case"v":return t.t==="f64"?(t.lo??0)+t.n*4:t.n*4;case"m":return t.c*t.cs;case"a":return(t.n??0)*t.st;case"o":return t.sz}}function Mi(t,e,n){return n==="f64"?t.getFloat32(e,!0)+t.getFloat32(e+4,!0):n==="f32"?t.getFloat32(e,!0):n==="i32"?t.getInt32(e,!0):t.getUint32(e,!0)}function yi(t,e,n,i){return n.k==="m"?t.getFloat32(e+Math.floor(i/n.r)*n.cs+4*(i%n.r),!0):n.k==="v"&&n.t==="f64"?t.getFloat32(e+4*i,!0)+t.getFloat32(e+(n.lo??0)+4*i,!0):Mi(t,e+4*i,n.t)}let vt=class{constructor(e,n,i){this.problem=n,this.path=i===void 0?e:`${e}[${i}]`}problem;path};const vl={i32:[-2147483648,2147483647],u32:[0,4294967295]};function re(t){return t===null?"null":Array.isArray(t)?`an array of length ${t.length}`:ArrayBuffer.isView(t)?`a ${t.constructor.name}`:typeof t=="object"?"an object":typeof t=="string"?`the string ${JSON.stringify(t)}`:`${typeof t} ${String(t)}`}function _s(t,e,n,i){if(typeof e!="number")throw new vt(n,`got ${re(e)}`,i);if(t==="i32"||t==="u32"){const[r,s]=vl[t];if(!Number.isInteger(e)||e<r||e>s)throw new vt(n,`got ${e}, which is not a whole number in the ${t} range`,i)}return e}function ms(t,e,n){if(typeof t!="object"||t===null||typeof t.length!="number")throw new vt(n,`got ${re(t)}`);const i=t;if(i.length!==e)throw new vt(n,Array.isArray(t)?`got ${re(t)}`:`got ${re(t)} of length ${i.length}`);return i}const Gr={f32:Float32Array,i32:Int32Array,u32:Uint32Array,f64:Float64Array};function Lt(t){if(t.k==="s")return{n:1,t:t.t};if(t.k==="v")return{n:t.n,t:t.t}}function Hn(t,e){return t.k==="m"&&e instanceof Float32Array?{n:t.c*t.r,t:"f32"}:void 0}const yl=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;function ro(t,e){if(!yl||t.k!=="a"||t.n!==null)return;const n=Lt(t.e);if(!(n===void 0||n.t==="f64"||t.st!==4*n.n)&&!(!(e instanceof Gr[n.t])||e.length%n.n!==0))return e}function gl(t,e,n){const i=Lt(t.e)??Hn(t.e,e);if(i!==void 0){const r=Gr[i.t];if(!(e instanceof r))throw new vt(n,`got ${re(e)}, not a ${r.name}`);if(e.length%i.n!==0)throw new vt(n,`got ${e.length} numbers, which is not a whole number of ${i.n}-component elements`);return e.length/i.n}if(!Array.isArray(e))throw new vt(n,`got ${re(e)}, not an array`);return e.length}function hn(t,e,n){if(t.k==="a"&&t.n===null){const i=gl(t,e,n);if(i===0)throw new vt(n,"got an empty array, which WebGPU cannot bind");return i*t.st}return ml(t)}function so(t,e,n,i){if(n==="f64"){const r=Math.fround(i);t.setFloat32(e,r,!0),t.setFloat32(e+4,Math.fround(i-r),!0)}else n==="f32"?t.setFloat32(e,i,!0):n==="i32"?t.setInt32(e,i,!0):t.setUint32(e,i,!0)}function vs(t,e,n,i,r){if(n.k==="m"){t.setFloat32(e+Math.floor(i/n.r)*n.cs+4*(i%n.r),r,!0);return}if(n.k==="v"&&n.t==="f64"){const s=Math.fround(r);t.setFloat32(e+4*i,s,!0),t.setFloat32(e+(n.lo??0)+4*i,Math.fround(r-s),!0)}else so(t,e+4*i,n.t,r)}function ys(t,e,[n,i,r],s,a){if(!(n in s))throw new vt(a,no(n));Zt(t,e+i,r,s[n],a)}function Zt(t,e,n,i,r,s=!1){switch(n.k){case"s":{const a=s?xl(n.t,i,r):_s(n.t,i,r);so(t,e,n.t,a);return}case"v":case"m":{const a=n.k==="v"?n.n:n.c*n.r,o=ms(i,a,r);for(let c=0;c<a;c++)vs(t,e,n,c,_s(n.k==="v"?n.t:"f32",o[c],r,c));return}case"a":{const a=ro(n,i);if(a!==void 0&&e+a.byteLength<=t.byteLength){new Uint8Array(t.buffer,t.byteOffset+e,a.byteLength).set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));return}const o=n.n===null?Lt(n.e)??Hn(n.e,i):void 0;if(o!==void 0){const f=i,u=f.length/o.n;for(let d=0;d<u;d++)for(let p=0;p<o.n;p++)vs(t,e+d*n.st,n.e,p,f[d*o.n+p]);return}const c=n.n===null?i:ms(i,n.n,r);let l=0;try{for(;l<c.length;l++)Zt(t,e+l*n.st,n.e,c[l],"")}catch(f){throw Zt(t,e+l*n.st,n.e,c[l],`${r}[${l}]`),f}return}case"o":{if(typeof i!="object"||i===null||Array.isArray(i))throw new vt(r,`got ${re(i)}`);const a=i;let o=n.f[0];try{for(o of n.f)ys(t,e,o,a,"")}catch(c){throw ys(t,e,o,a,`${r}.${o[0]}`),c}return}}}function xl(t,e,n){const i=Gr[t];if(!(e instanceof i)||e.length!==1)throw new vt(n,`got ${re(e)}; a scalar the entry writes is passed as a ${i.name} of length 1, which the call writes back`);return e[0]}function gi(t,e,n,i){switch(n.k){case"s":return Mi(t,e,n.t);case"v":case"m":{const r=n.k==="v"?n.n:n.c*n.r,s=ao(i,r)??new Array(r);for(let a=0;a<r;a++)s[a]=yi(t,e,n,a);return s}case"a":{const r=ro(n,i);if(r!==void 0&&e+r.byteLength<=t.byteLength)return new Uint8Array(r.buffer,r.byteOffset,r.byteLength).set(new Uint8Array(t.buffer,t.byteOffset+e,r.byteLength)),i;const s=n.n===null?Lt(n.e)??Hn(n.e,i):void 0;if(s!==void 0){const o=i,c=o.length/s.n;for(let l=0;l<c;l++)for(let f=0;f<s.n;f++)o[l*s.n+f]=yi(t,e+l*n.st,n.e,f);return o}const a=i;for(let o=0;o<a.length;o++)a[o]=gi(t,e+o*n.st,n.e,a[o]);return a}case"o":{const r=i;for(const[s,a,o]of n.f)r[s]=gi(t,e+a,o,r[s]);return r}}}function ao(t,e){return typeof t!="object"||t===null?void 0:t.length===e&&!Object.isFrozen(t)?t:void 0}const wl=Symbol.for("typeshade.deviceView"),Jt=new WeakMap;function bl(t,e,n){for(const i of t){const r=Jt.get(i);r!==void 0&&(Jt.delete(i),r.clearPending=!1,e.push([i,r]),n(i,r.gpu?.size??0))}}function kl(t){for(const[e,n]of t.splice(0))Jt.set(e,n),n.clearPending=!0}const Lr=t=>t.space==="uniform"||t.space==="storage",oo=t=>"guard"in t&&t.guard===!0,zl=t=>t.space==="storage"&&t.layout.k==="a"&&t.layout.n===null,gs={clamp:"clamp-to-edge",repeat:"repeat",mirror:"mirror-repeat"};function xs(t,e,n){switch(t.k){case"s":{const i=n?e[0]:e;return t.t==="f32"?Math.fround(i):i}case"v":case"m":{const i=Array.from(e);return t.k==="m"||t.t==="f32"?i.map(Math.fround):i}case"a":{const i=t.n===null?Lt(t.e)??Hn(t.e,e):void 0;if(i!==void 0){const r=e,s=r.length/i.n,a=[];for(let o=0;o<s;o++)i.n===1?a.push(r[o]):a.push(Array.from({length:i.n},(c,l)=>r[o*i.n+l]));return a}return Array.from(e,r=>xs(t.e,r,!1))}case"o":{const i=e,r={};for(const[s,,a]of t.f)r[cn(s)]=xs(a,i[s],!1);return r}}}function ws(t,e,n,i){switch(t.k){case"s":return e;case"v":case"m":{const r=e,s=ao(n,r.length);if(s===void 0)return[...r];for(let a=0;a<r.length;a++)s[a]=r[a];return s}case"a":{const r=t.n===null?Lt(t.e)??Hn(t.e,n):void 0,s=e;if(r!==void 0){const o=n,c=o.length/r.n;for(let l=0;l<c;l++)if(r.n===1)o[l]=s[l];else for(let f=0;f<r.n;f++)o[l*r.n+f]=s[l][f];return o}const a=n;for(let o=0;o<a.length;o++)a[o]=ws(t.e,s[o],a[o]);return a}case"o":{const r=n,s=e;for(const[a,,o]of t.f)r[a]=ws(o,s[cn(a)],r[a]);return r}}}const fi="timestamp-query",ji="subgroups",Sl=4096,Me={MAP_READ:1,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,STORAGE:128,INDIRECT:256,QUERY_RESOLVE:512},co=Me.STORAGE|Me.UNIFORM|Me.VERTEX|Me.INDEX|Me.INDIRECT|Me.COPY_DST|Me.COPY_SRC;function bs(t,e){const n=t.createBuffer({size:e.byteLength,usage:co});return t.queue.writeBuffer(n,0,e),n}function lo(t,e){return t.createBuffer({size:e,usage:co})}function $l(t,e,n){t.queue.writeBuffer(e,0,n)}let Ht,Tl={limits:Object.freeze({}),features:Object.freeze([])},Al;function El(){return Al}function Pl(){if(Ht===void 0){const t=fo(Tl).then(async e=>(e!==null&&await Za(e),e));Ht=t,t.then(e=>{Ht===t&&e!==null&&(Ur(e),e.lost.then(()=>{Ht===t&&(Ht=void 0)}))},()=>{Ht===t&&(Ht=void 0)})}return Ht}const ks=new WeakMap;function Ur(t){let e=ks.get(t);if(e===void 0){const n=Array.from(t.features??[]).sort();e={limits:Br(t.limits),features:Object.freeze(n)},ks.set(t,e)}return e}async function fo(t,e="configure"){const n=globalThis.navigator?.gpu;if(n===void 0)return null;const i=await n.requestAdapter();if(i===null)return null;const r=i.limits??{};for(const[l,f]of Object.entries(t.limits)){const u=r[l];if(typeof u!="number")throw new Error(`${e}({ limits }): "${l}" is not a limit this adapter reports.`);if(Fn(l)?f<u:f>u)throw new Error(`The adapter supports ${l} ${Fn(l)?"down to":"up to"} ${u}; ${e}({ limits }) asks for ${f}.`)}for(const l of t.features)if(i.features?.has(l)!==!0)throw new Error(`The adapter lacks the "${l}" feature that ${e}({ features }) asks for.`);const s=[...t.features];i.features?.has(fi)===!0&&!s.includes(fi)&&s.push(fi),i.features?.has(ji)===!0&&!s.includes(ji)&&s.push(ji);const a={};s.length>0&&(a.requiredFeatures=s);const o={};for(const[l,f]of Object.entries(t.derived??{}))typeof r[l]=="number"&&(o[l]=Math.min(f,r[l]));for(const[l,f]of Object.entries(t.limits))o[l]=Fn(l)?f:Math.max(o[l]??0,f);Object.keys(o).length>0&&(a.requiredLimits=o);const c=await i.requestDevice(Object.keys(a).length>0?a:void 0);return dl(c,i),c}const Ol={COMPUTE:4};function Ml(t,e,n,i,r=!1){const s=new Map,a=(c,l)=>{let f=s.get(c);f===void 0&&s.set(c,f=[]),f.push(l)};for(const c of e){const l={binding:c.binding,visibility:i};c.space==="texture"?a(c.group,{...l,texture:{sampleType:"float",viewDimension:"2d"}}):c.space==="storage-texture"?a(c.group,{...l,storageTexture:{...c.storage,viewDimension:"2d"}}):c.space==="sampler"?a(c.group,{...l,sampler:{type:"filtering"}}):c.space==="uniform"?a(c.group,{...l,buffer:{type:"uniform",hasDynamicOffset:r}}):a(c.group,{...l,buffer:{type:"rw"in c&&c.rw?"storage":"read-only-storage"}})}n!==void 0&&a(n.group,{binding:n.binding,visibility:i,buffer:{type:"storage"}});const o=Math.max(-1,...s.keys());return t.createPipelineLayout({bindGroupLayouts:Array.from({length:o+1},(c,l)=>t.createBindGroupLayout({entries:s.get(l)??[]}))})}const zs=new WeakMap,Ss=new WeakMap;async function Cl(t,e){const n=zs.get(t)??zs.set(t,new Map).get(t);let i=n.get(e);return i===void 0&&(i=(async()=>{let r=Ss.get(t);r===void 0&&Ss.set(t,r=new Map);let s=r.get(e.wgsl);s===void 0&&(s=(async()=>{const l=t.createShaderModule({code:e.wgsl}),{messages:f}=await l.getCompilationInfo(),u=f.filter(d=>d.type==="error").map(d=>`line ${d.lineNum}:${d.linePos} ${d.message}`);return{module:l,errors:u.join("; ")}})(),r.set(e.wgsl,s));const{module:a,errors:o}=await s;if(o!=="")throw new Error(`${e.name}: WebGPU refused the module's WGSL: ${o}`);const c={layout:Ml(t,e.bindings,e.log,Ol.COMPUTE,!0),compute:{module:a,entryPoint:e.entryPoint??e.fn,...e.constants===void 0?{}:{constants:e.constants}}};return t.createComputePipelineAsync!==void 0?await t.createComputePipelineAsync(c):t.createComputePipeline(c)})(),n.set(e,i),i.catch(()=>n.delete(e))),i}const vr=new WeakMap,Nr=new WeakSet,yr=new WeakMap,Vl=new WeakMap;let Fl=0;const qi=(t,e)=>{let n=e.get(t);return n===void 0&&e.set(t,n=++Fl),n},Il=512;function uo(t){let e=vr.get(t);return e===void 0&&vr.set(t,e={cap:0,groups:new Map,keysOf:new Map,stats:{hits:0,misses:0,clears:0}}),e}function In(t){return Nr.add(t),t}function rn(t,e){Nr.delete(e);const n=vr.get(t),i=yr.get(e);if(!(n===void 0||i===void 0)){for(const r of n.keysOf.get(i)??[]){for(const s of n.groups.get(r)?.ids??[])s!==i&&n.keysOf.get(s)?.delete(r);n.groups.delete(r)}n.keysOf.delete(i)}}function Dl(t,e,n){if(e.ring===void 0||e.cap<n){const i=Math.max(n,e.cap*2,4096),r=e.ring;e.ring=In(t.createBuffer({size:i,usage:Me.UNIFORM|Me.COPY_DST})),e.cap=i,r!==void 0&&(rn(t,r),r.destroy())}return e.ring}function Bl(t,e){const n=t.limits?.minUniformBufferOffsetAlignment??256,i=e.map(({e:c,checked:l})=>{const f=new Map;for(const u of c.bindings)Lr(u)&&u.space==="uniform"&&l.onDevice?.get(u.name)===void 0&&f.set(u,po(u,l.values[u.name]));return f});let r=0;for(const c of i)for(const l of c.values())r+=Math.ceil(l.byteLength/n)*n;const s=uo(t),a=r===0?void 0:Dl(t,s,r);let o=0;return i.map(c=>{const l=new Map;for(const[f,u]of c)t.queue.writeBuffer(a,o,u),l.set(f,{buffer:a,at:o,size:u.byteLength}),o+=Math.ceil(u.byteLength/n)*n;return l})}function Rl(t,e,n){return t.filter(i=>i.group===e&&i.space==="uniform").sort((i,r)=>i.binding-r.binding).map(i=>n.get(i))}function Wl(t,e,n,i){let r=`${qi(e,Vl)}/${n}`;for(const{binding:o,resource:c}of i){const l=c;if(l.buffer===void 0||!Nr.has(l.buffer))return t.createBindGroup({layout:e.getBindGroupLayout(n),entries:i});r+=`;${o}:${qi(l.buffer,yr)}:${l.offset??0}:${l.size??"all"}`}const s=uo(t);let a=s.groups.get(r)?.group;if(a!==void 0)s.stats.hits++;else{s.stats.misses++,s.groups.size>=Il&&(s.stats.clears++,s.groups.clear(),s.keysOf.clear()),a=t.createBindGroup({layout:e.getBindGroupLayout(n),entries:i});const o=i.map(({resource:c})=>qi(c.buffer,yr));s.groups.set(r,{group:a,ids:o});for(const c of o){const l=s.keysOf.get(c);l===void 0?s.keysOf.set(c,new Set([r])):l.add(r)}}return a}const $s=t=>t.writes&&t.layout.k==="s";function po(t,e){const n=hl(t.layout);if(n!==void 0&&t.layout.k==="a"){const s=hn(n.logical,e,""),a=new ArrayBuffer(s/n.logical.st*t.layout.st);return Zt(new _l(a,n.logical.st,t.layout.st,n.offsets),0,n.logical,e,"",$s(t)),a}const i=hn(t.layout,e,""),r=new ArrayBuffer(t.space==="uniform"?Math.max(16,Math.ceil(i/16)*16):i);return Zt(new DataView(r),0,t.layout,e,"",$s(t)),r}const kn={COPY_DST:2,TEXTURE_BINDING:4,RENDER_ATTACHMENT:16};function Gl(t,e,n,i){if(oo(e)){const s=t.createTexture({size:[1,1],format:"rgba8unorm",usage:kn.TEXTURE_BINDING|kn.COPY_DST});return t.queue.writeTexture({texture:s},new Uint8Array([255,255,255,255]),{bytesPerRow:4},[1,1]),i.push(s),s.createView()}if(e.space==="storage-texture")return n.images.get(e.name).view;if(e.space==="texture"){const s=n.images.get(e.name);if(s.view!==void 0)return s.view;const a=t.createTexture({size:[s.width,s.height],format:"rgba8unorm",usage:kn.TEXTURE_BINDING|kn.COPY_DST|kn.RENDER_ATTACHMENT});return s.data!==void 0?t.queue.writeTexture({texture:a},s.data,{bytesPerRow:4*s.width,rowsPerImage:s.height},[s.width,s.height]):t.queue.copyExternalImageToTexture({source:s.source},{texture:a},[s.width,s.height]),i.push(a),a.createView()}const r=n.samplers.get(e.name);return t.createSampler({magFilter:r.filter,minFilter:r.filter,addressModeU:gs[r.address],addressModeV:gs[r.address]})}const Hi=1<<20;function Ll(t,e,n){if(n===void 0)return;const i=t.createBuffer({size:Hi,usage:Me.STORAGE|Me.COPY_SRC}),r=t.createBuffer({size:Hi,usage:Me.MAP_READ|Me.COPY_DST});return{group:n.group,entry:{binding:n.binding,resource:{buffer:i}},copy:s=>s.copyBufferToBuffer(i,0,r,0,Hi),async print(){i.destroy();const{events:s,dropped:a}=await Vn(r,o=>Ua(new Uint32Array(o.buffer),n));for(const o of s)Dr(o,"GPU");qa(e,a)},release(){i.destroy(),r.destroy()}}}function Ul(t,e,n){const i=new Map,r=(s,a)=>{let o=i.get(s);o===void 0&&i.set(s,o=[]),o.push(a)};for(const s of t)r(s.group,{binding:s.binding,resource:e(s)});return n!==void 0&&r(n.group,n.entry),new Map([...i].sort(([s],[a])=>s-a))}function Nl(t,e,n=1){t.dispatches+=n,e!==void 0&&t.groupDispatches!==void 0&&(t.groupDispatches[e]=(t.groupDispatches[e]??0)+n)}class Mh{constructor(e,n,i){this.device=e,this.#n=n,this.#i=i}device;#e=[];#t=[];#n;#i;group;get size(){return this.#e.length}async add(e,n,i){const r=this.group,s=await Cl(this.device,e);this.#e.push({e,pipeline:s,checked:n,wg:i,group:r})}read(e,n,i){const r=new Promise((s,a)=>{this.#t.push({buffer:e,offset:n,size:i,resolve:s,reject:a})});return r.catch(()=>{}),r}discard(){this.#e.length=0;for(const e of this.#t.splice(0))e.reject(new Error("The batch was discarded."))}async flush(){const e=this.#e.splice(0),n=this.#t.splice(0);if(e.length===0&&n.length===0)return;const i=this.device,r=this.#n,s=this.#i;i.pushErrorScope("validation");const a=[],o=[],c=[],l=[],f=[],u=new Set;let d;const p=e.filter(({group:T})=>T!==void 0),m=s!==void 0&&p.length>0&&i.features?.has(fi)===!0,x=m&&2*e.length<=Sl;if(m&&!x)for(const{group:T}of p)s.set(T,null);let S,v;try{try{let w;if(x)try{S=i.createQuerySet({type:"timestamp",count:2*e.length})}catch{for(const{group:E}of p)s.set(E,null)}const F=Bl(i,e);for(const[E,{e:B,pipeline:me,checked:J,wg:j,group:he}]of e.entries()){const{values:ve}=J,Se=new Map,Ce=new Map,Ge=new Map;for(const N of B.bindings){if(!Lr(N)){Ce.set(N,Gl(i,N,J,a));continue}const Te=J.onDevice?.get(N.name);if(Te!==void 0){Ce.set(N,{buffer:Te}),N.space==="uniform"&&Ge.set(N,0);continue}if(N.space==="uniform"){const je=F[E].get(N);Ce.set(N,{buffer:je.buffer,offset:0,size:je.size}),Ge.set(N,je.at);continue}const Ie=po(N,ve[N.name]),De=i.createBuffer({size:Ie.byteLength,usage:Me.STORAGE|Me.COPY_DST|Me.COPY_SRC});i.queue.writeBuffer(De,0,Ie),Se.set(N,{buffer:De,size:Ie.byteLength}),Ce.set(N,{buffer:De}),a.push(De)}const Fe=Ll(i,B.name,B.log);Fe!==void 0&&f.push(Fe),w??=i.createCommandEncoder(),bl([...J.onDevice?.values()??[],..."buffer"in j?[j.buffer]:[]],o,(N,Te)=>w.clearBuffer!==void 0?w.clearBuffer(N):i.queue.writeBuffer(N,0,new ArrayBuffer(Te)));const $e=w.beginComputePass(S===void 0?void 0:{timestampWrites:{querySet:S,beginningOfPassWriteIndex:2*E,endOfPassWriteIndex:2*E+1}});$e.setPipeline(me);for(const[N,Te]of Ul(B.bindings,Ie=>Ce.get(Ie),Fe))$e.setBindGroup(N,Wl(i,me,N,Te),Rl(B.bindings,N,Ge));"buffer"in j?$e.dispatchWorkgroupsIndirect(j.buffer,j.offset):$e.dispatchWorkgroups(j[0],j[1],j[2]),r!==void 0&&Nl(r,he),$e.end(),Fe?.copy(w);for(const[N,{buffer:Te,size:Ie}]of Se){if(!N.writes)continue;const De=i.createBuffer({size:Ie,usage:Me.MAP_READ|Me.COPY_DST});u.add(De),w.copyBufferToBuffer(Te,0,De,0,Ie),c.push({b:N,staging:De,values:ve})}}if(S!==void 0)try{const E=16*e.length,B=i.createBuffer({size:E,usage:Me.QUERY_RESOLVE|Me.COPY_SRC});a.push(B),v=i.createBuffer({size:E,usage:Me.MAP_READ|Me.COPY_DST}),u.add(v),w.resolveQuerySet(S,0,2*e.length,B,0),w.copyBufferToBuffer(B,0,v,0,E)}catch{v=void 0;for(const{group:E}of p)s.set(E,null)}for(const E of n){w??=i.createCommandEncoder();const B=i.createBuffer({size:E.size,usage:Me.MAP_READ|Me.COPY_DST});u.add(B),w.copyBufferToBuffer(E.buffer,E.offset,B,0,E.size),l.push(B)}i.queue.submit([w.finish()]),o.length=0,r!==void 0&&r.submissions++,d=i.popErrorScope()}catch(w){d===void 0&&i.popErrorScope().catch(()=>{}),kl(o);for(const F of n)F.reject(w);throw w}const T=await d;if(T!==null){const w=[...new Set(e.map(({e:E})=>`${E.name}()`))].join(", "),F=new Error(`${w}: WebGPU refused the ${e.length===1?"call":"calls"}: ${T.message}`);for(const E of n)E.reject(F);throw F}for(const{b:w,staging:F,values:E}of c)await Vn(F,B=>{w.layout.k==="s"?E[w.name][0]=Mi(B,0,w.layout.t):gi(B,0,w.layout,E[w.name])});for(const[w,F]of l.entries())n[w].resolve(await Vn(F,E=>new DataView(E.buffer.slice(0))));if(v!==void 0){const w=v;try{await Vn(w,F=>{for(const[E,{group:B}]of e.entries()){if(B===void 0||s.get(B)===null)continue;const me=Number(F.getBigUint64(16*E+8,!0)-F.getBigUint64(16*E,!0));s.set(B,(s.get(B)??0)+me)}})}catch{for(const{group:F}of p)s.set(F,null)}}for(const w of a)w.destroy();a.length=0;for(const w of f)await w.print()}finally{for(const T of a)T.destroy();for(const T of u)T.destroy();for(const T of f)T.release();S?.destroy()}}}const Yt={MAP_READ:1,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,STORAGE:128,INDIRECT:256},zn={COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16},Ts=1,Yi={"map-read":Yt.MAP_READ,"copy-src":Yt.COPY_SRC,"copy-dst":Yt.COPY_DST,index:Yt.INDEX,vertex:Yt.VERTEX,uniform:Yt.UNIFORM,storage:Yt.STORAGE,indirect:Yt.INDIRECT},jl={"copy-src":zn.COPY_SRC,"copy-dst":zn.COPY_DST,sampled:zn.TEXTURE_BINDING,storage:zn.STORAGE_BINDING,render:zn.RENDER_ATTACHMENT},As=(t,e)=>e.reduce((n,i)=>n|t[i],0),_t=t=>t,Ne=t=>t;class En{constructor(e){this.native=e}native;beginRenderPass(e){const n=e.depthStencilAttachment;return _t(this.native.beginRenderPass({colorAttachments:e.colorAttachments.map(i=>({view:Ne(i.view),loadOp:i.loadOp,storeOp:i.storeOp,clearValue:i.clearValue})),...n!==void 0?{depthStencilAttachment:{...n,view:Ne(n.view)}}:{}}))}beginComputePass(){return _t(this.native.beginComputePass())}copyBufferToBuffer(e,n,i,r,s){this.native.copyBufferToBuffer(Ne(e),n,Ne(i),r,s)}}function ql(t){const e=t.bias,n=t.stencil;return{format:t.format,depthCompare:t.compare,depthWriteEnabled:t.write,...e.constant!==0?{depthBias:e.constant}:{},...e.slopeScale!==0?{depthBiasSlopeScale:e.slopeScale}:{},...e.clamp!==0?{depthBiasClamp:e.clamp}:{},...n!==void 0?{stencilFront:{...n.front},stencilBack:{...n.back},stencilReadMask:n.readMask,stencilWriteMask:n.writeMask}:{}}}const Hl=t=>t.count===1&&t.mask===4294967295?{}:{multisample:{...t.count!==1?{count:t.count}:{},...t.mask!==4294967295?{mask:t.mask}:{}}},Ki=(t,e)=>typeof t[e]=="function",Yl={buffer:t=>"mapAsync"in t&&"getMappedRange"in t,texture:t=>"createView"in t,view:()=>!0,sampler:()=>!0,canvas:t=>"getCurrentTexture"in t,encoder:t=>t instanceof En||Ki(t,"finish"),"compute-pass":t=>"dispatchWorkgroups"in t,"render-pass":t=>Ki(t,"setPipeline")&&Ki(t,"draw")};class Kl{constructor(e){this.native=e;const n=e;this.caps={compute:"native",shaderLanguage:"wgsl",immediate:!1,get limits(){return Br(n.limits)},hasFeature:i=>n.features.has(i)}}native;backend="webgpu";caps;createBuffer(e){return _t(this.native.createBuffer({size:e.size,usage:As(Yi,e.usage)}))}writeBuffer(e,n,i){this.native.queue.writeBuffer(Ne(e),n,i)}async readBuffer(e){const n=Ne(e);await n.mapAsync(Ts);const i=n.getMappedRange().slice(0);return n.unmap(),i}destroyBuffer(e){Ne(e).destroy()}createTexture(e){return _t(this.native.createTexture({size:e.size,format:e.format,...e.dimension!==void 0?{dimension:e.dimension}:{},...e.sampleCount!==void 0?{sampleCount:e.sampleCount}:{},usage:As(jl,e.usage)}))}writeTexture(e,n,i,r,s){this.native.queue.writeTexture({texture:Ne(e)},n,{bytesPerRow:i},[r,s,1])}async readTexture(e,n){const{width:i,height:r,format:s}=e,a=i*n,o=Math.ceil(a/256)*256,c=this.native.createBuffer({size:o*r,usage:Yi["map-read"]|Yi["copy-dst"]}),l=this.native.createCommandEncoder();l.copyTextureToBuffer({texture:Ne(e),...s==="depth32float"?{aspect:"depth-only"}:{}},{buffer:c,bytesPerRow:o},[i,r,1]),this.native.queue.submit([l.finish()]),await c.mapAsync(Ts);const f=new Uint8Array(c.getMappedRange()),u=new Uint8Array(a*r);for(let d=0;d<r;d++)u.set(f.subarray(d*o,d*o+a),d*a);return c.unmap(),c.destroy(),u}destroyTexture(e){Ne(e).destroy()}createView(e){return _t(Ne(e).createView())}currentTexture(e){return _t(Ne(e).getCurrentTexture())}createSampler(e){return _t(this.native.createSampler({...e}))}createShaderModule(e){if(typeof e!="string")throw new TypeError("The WebGPU backend runs WGSL text; it got a module's CPU program.");return _t(this.native.createShaderModule({code:e}))}createBindGroupLayout(e){return _t(this.native.createBindGroupLayout({entries:e.map(({name:n,label:i,samplerBinding:r,...s})=>s)}))}createBindGroup(e,n){return _t(this.native.createBindGroup({layout:Ne(e),entries:n.map(({binding:i,resource:r})=>({binding:i,resource:"buffer"in r?{buffer:Ne(r.buffer),...r.size!==void 0?{size:r.size}:{}}:"view"in r?Ne(r.view):"sampler"in r?Ne(r.sampler):r.native}))}))}#e(e){return this.native.createPipelineLayout({bindGroupLayouts:e.map(n=>Ne(n))})}async createComputePipeline(e){const n={layout:this.#e(e.layouts),compute:{module:Ne(e.module),entryPoint:e.entryPoint,...e.constants!==void 0?{constants:e.constants}:{}}},i=this.native;return _t(typeof i.createComputePipelineAsync=="function"?await i.createComputePipelineAsync(n):i.createComputePipeline(n))}async createRenderPipeline(e){const n=Ne(e.module),i=e.constants===void 0?{}:{constants:e.constants},{vertex:r,fragment:s,primitive:a,depthStencil:o}=e;return _t(await this.native.createRenderPipelineAsync({layout:this.#e(e.layouts),vertex:{module:n,entryPoint:r.entryPoint,buffers:r.buffers,...i},...s!==void 0?{fragment:{module:s.module===void 0?n:Ne(s.module),entryPoint:s.entryPoint,targets:s.targets,...i}}:{},primitive:{topology:a.topology,cullMode:a.cullMode,frontFace:a.frontFace},...o!==void 0?{depthStencil:ql(o)}:{},...Hl(e.multisample)}))}createCommandEncoder(){return new En(this.native.createCommandEncoder())}submit(e){this.native.queue.submit(e.map(i=>i.native.finish()));const n=this.native.queue;return typeof n.onSubmittedWorkDone=="function"?n.onSubmittedWorkDone.call(this.native.queue):Promise.resolve()}pushValidationScope(){this.native.pushErrorScope("validation")}async popValidationScope(){const e=await this.native.popErrorScope();return e===null?null:e.message}fromNative(e,n){if(Yl[e](n))return e==="encoder"&&!(n instanceof En)?new En(n):_t(n)}toNative(e){return e instanceof En?e.native:e}destroy(){this.native.destroy?.()}}function Xl(t){return new Kl(t)}const Jl=Symbol.for("typeshade.cpuProgram");function ho(t){return typeof t=="object"&&t!==null&&"code"in t&&"entries"in t&&"bindings"in t&&"workgroupZero"in t}function _o(t){const e=t[Jl];return ho(e)?e:void 0}const Dn=34028234663852886e22,Ke=t=>t?.line===void 0?"":` (${t.line.file.split(/[\\/]/).pop()}:${t.line.line})`;function Zl(t,e){const n=t.type==="i32"||t.type==="u32",i=t.type==="u32"?0:n?-2147483648:-Dn,r=t.type==="u32"?4294967295:n?2147483647:Dn;if(t.type==="bool"){if(typeof e=="boolean")return e?1:0;if(typeof e=="number"&&Number.isFinite(e))return e===0?0:1}else if(typeof e=="number"&&e>=i&&e<=r&&(!n||Number.isInteger(e)))return n?e||0:e;const s=t.type==="bool"?"a boolean or a finite number, where 0 is false":n?`a whole number from ${i} to ${r}`:`a finite number no larger than ${Dn} in magnitude`;throw new TypeError(`The override "${t.name}" (${t.type}) takes ${s}; got ${e===void 0?"undefined":re(e)}.`)}function mo(t,e){if(e===void 0)return;if(typeof e!="object"||e===null||Array.isArray(e))throw new TypeError(`The constants are ${re(e)}, not an object of override names and values.`);const n=t.overrides,i=Object.keys(e).find(a=>!n.some(o=>o.name===a));if(i!==void 0)throw new TypeError(`The program has no override "${i}"; its overrides are ${n.map(a=>`"${a.name}" (${a.type})`).join(", ")||"none"}.`);const r={};let s="";for(const a of n){if(!Object.hasOwn(e,a.name))continue;const o=r[a.name]=Zl(a,e[a.name]);s+=`${a.name}=${Object.is(o,-0)?"-0":o};`}return s===""?void 0:{values:r,key:s}}function Es(t,e){const n={};for(const[i,r]of Object.entries(e)){const s=t.overrides.find(a=>a.name===i);n[s?.emitted??i]=r}return n}function Ql(t,e={}){const n=t.workgroupSize??[64,1,1],i=t.workgroupSizeOverrides;return[0,1,2].map(r=>{const s=i?.[r];return s==null?n[r]:e[s]??n[r]})}function ef(t,e,n){const i=[t.maxComputeWorkgroupSizeX??256,t.maxComputeWorkgroupSizeY??256,t.maxComputeWorkgroupSizeZ??64];for(let a=0;a<3;a++){const o=n[a];if(!Number.isInteger(o)||o<=0||o>i[a])throw new TypeError(`"${e.name}"${Ke(e)}: workgroup shape [${n.join(", ")}] has an invalid ${"xyz"[a]} dimension; this device allows 1 to ${i[a]}.`)}const r=n[0]*n[1]*n[2],s=t.maxComputeInvocationsPerWorkgroup??256;if(r>s)throw new TypeError(`"${e.name}"${Ke(e)}: workgroup shape [${n.join(", ")}] has ${r} invocations; this device allows ${s}.`)}function tf(t,e,n){const i=t.maxComputeWorkgroupsPerDimension;if(i!==void 0){for(let r=0;r<3;r++)if(n[r]>i)throw new RangeError(`"${e.name}"${Ke(e)}: ${n[r]} workgroups in ${"xyz"[r]}; this device dispatches at most ${i} in one dimension (maxComputeWorkgroupsPerDimension).`)}}const Ee=t=>typeof t=="number"?String(t):re(t);function nf(t,e,n,i,r,s,a){const o=[["x",t],["y",e],["width",n],["height",i]];for(const[x,S]of o)if(!Number.isInteger(S))throw new TypeError(`pass.setViewport takes whole numbers; ${x} is ${Ee(S)}.`);const[c,l,f,u]=[t,e,n,i];for(const[x,S]of[["width",f],["height",u]])if(S<0||S>a)throw new TypeError(`pass.setViewport takes a width and a height from 0 to ${a}, the viewport limit here; got ${x} ${S}.`);const d=[["x",c],["y",l],["x + width",c+f],["y + height",l+u]];for(const[x,S]of d)if(x==="x"||x==="y"?S<-2*a:S>2*a-1)throw new TypeError(`pass.setViewport takes x and y from ${-2*a}, and x + width and y + height up to ${2*a-1}, the viewport bounds here; got ${x} ${S}.`);const p=r===void 0?0:r,m=s===void 0?1:s;if(!(typeof p=="number"&&typeof m=="number"&&p>=0&&p<=m&&m<=1))throw new TypeError(`pass.setViewport takes depths with 0 <= minDepth <= maxDepth <= 1; got minDepth ${Ee(p)} and maxDepth ${Ee(m)}.`);return{rect:[c,l,f,u],minDepth:p,maxDepth:m}}function rf(t,e,n,i,r){const s=[["x",t],["y",e],["width",n],["height",i]];for(const[d,p]of s)if(!Number.isInteger(p))throw new TypeError(`pass.setScissorRect takes whole numbers; ${d} is ${Ee(p)}.`);for(const[d,p]of s)if(p<0)throw new TypeError(`pass.setScissorRect takes whole numbers from 0 up; got ${d} ${p}.`);const[a,o,c,l]=[t,e,n,i];if(r===void 0)return[a,o,c,l];const f=Math.min(a,r.width),u=Math.min(o,r.height);return[f,u,Math.max(0,Math.min(a+c,r.width)-f),Math.max(0,Math.min(o+l,r.height)-u)]}function sf(t){if(typeof t!="object"||t===null||!("length"in t))throw new TypeError(`pass.setBlendConstant takes four numbers; color is ${re(t)}.`);const e=Array.from(t);if(e.length!==4)throw new TypeError(`pass.setBlendConstant takes four numbers; color has ${e.length} numbers.`);const n=e.findIndex(i=>!(typeof i=="number"&&i>=0&&i<=1));if(n>=0)throw new TypeError(`pass.setBlendConstant takes components from 0 to 1; got ${Ee(e[n])} in component ${n}.`);return e}function af(t,e){const n=typeof e=="number"?[e]:e;if(!Array.isArray(n)||n.length<1||n.length>3||!n.every(i=>Number.isInteger(i)&&i>=0))throw new TypeError(`"${t.name}"${Ke(t)}: workgroups is ${re(e)}; give n or [x, y?, z?], whole numbers.`);return[n[0],n[1]??1,n[2]??1]}function of(t,e){const n=(t.outputs??[]).filter(s=>s.location!==void 0),i=Math.max(0,...n.map(s=>s.location+1)),r=[];for(let s=0;s<i;s++){const a=e?.[s]??"rgba8unorm",o=typeof a=="string"?{format:a}:a,c=n.find(l=>l.location===s);if(c!==void 0){const l=/(^|<)(u32|i32)\b/.test(c.type),f=/(uint|sint)$/.test(o.format);if(l!==f)throw new TypeError(`"${t.name}"${Ke(t)} writes ${c.type} at @location(${s}), which a ${o.format} target cannot hold; use ${l?"an integer format such as rgba32uint":"a float or normalized format such as rgba8unorm"}.`)}r.push(o)}return r}const cf=t=>(t??[]).filter(e=>e.builtin===void 0&&e.location!==void 0);function lf(t,e,n){if(e!==void 0)for(const i of cf(e.inputs)){const r=`@location(${i.location})`,s=t.outputs?.find(a=>a.builtin===void 0&&a.location===i.location);if(s?.name!==i.name)throw new TypeError(`${n}: ${s===void 0?`"${e.name}" reads ${r}, which "${t.name}" does not produce. Give it an output there`:`${r} leaves "${t.name}" as "${s.name}" and enters "${e.name}" as "${i.name}"; GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name. Rename one of them`}, or draw another pair.`)}}function Zn(t,e,n){return t.set(e,n),n.catch(()=>{t.get(e)===n&&t.delete(e)}),n}const jr=[],mt={active:void 0},ff=(()=>{const t=globalThis;if(typeof t.setImmediate=="function"){const e=t.setImmediate;return n=>{e(n)}}if(typeof t.MessageChannel=="function"){const e=new t.MessageChannel,n=[];return e.port1.onmessage=()=>n.shift()?.(),e.port1.unref?.(),i=>{n.push(i),e.port2.postMessage(0)}}return e=>{setTimeout(e,0)}})();let Bn;function vo(){const t=Error.stackTraceLimit;Error.stackTraceLimit=64;const e=new Error().stack;return Error.stackTraceLimit=t,(e??"").split(`
`).map(r=>r.trim()).filter(r=>r.startsWith("at ")||/@/.test(r)).find(r=>/\.test\.[cm]?[jt]s\b/.test(r)||!/[\\/](core|runtime|rhi)[\\/]|\.shade\./.test(r))?.replace(/^at /,"")}function uf(t){Bn===void 0&&(Bn=t)}function gr(){if(Bn===void 0)return;const t=Bn;throw Bn=void 0,t}const xr=new Set;function Ch(t){xr.add(t)}function pf(){for(const t of xr)t.flush();xr.clear()}const Qe={last:Promise.resolve(),pending:0,held:[],scheduled:!1,run(t){return mt.active?.refuse("the kernel queue","a call that joins it"),this.submit(),this.enqueue(t)},enqueue(t){this.pending++;const e=this.last.then(t);return this.last=e.catch(()=>{}).finally(()=>{this.pending--}),e},record(t){return mt.active?.refuse("the kernel queue","a call that joins it"),new Promise((e,n)=>{this.held.push(()=>{this.enqueue(t).then(e,n)}),this.scheduled||(this.scheduled=!0,ff(()=>{this.scheduled=!1,this.submit()}))})},submit(){if(this.held.length!==0){for(const t of this.held.splice(0))t();this.enqueue(async()=>pf())}},whenIdle(t){mt.active?.refuse("the kernel queue","a call that waits on it"),this.submit(),this.pending===0?t():this.enqueue(async()=>t())},idle(){return mt.active?.refuse("the kernel queue","a call that waits on it"),this.submit(),this.last}};function yo(){return new Promise(t=>{const e=new MessageChannel;e.port1.onmessage=()=>{e.port1.close(),t()},e.port2.postMessage(void 0)})}async function Vh(t){const e=t.fenceSync(t.SYNC_GPU_COMMANDS_COMPLETE,0);for(t.flush();;){const n=t.clientWaitSync(e,0,0);if(n===t.ALREADY_SIGNALED||n===t.CONDITION_SATISFIED)break;if(n===t.WAIT_FAILED)throw t.deleteSync(e),new Error("typeshade/webgl2: a read-back fence failed (was the context lost?)");await yo()}t.deleteSync(e)}async function df(t){if(t.isContextLost?.()===!0)return;const e=t.fenceSync(t.SYNC_GPU_COMMANDS_COMPLETE,0);if(e!==null){t.flush();try{for(;;){const n=t.clientWaitSync(e,0,0);if(n===t.ALREADY_SIGNALED||n===t.CONDITION_SATISFIED||n===t.WAIT_FAILED)return;await yo()}}finally{t.deleteSync(e)}}}const sn=["webgpu","webgl2","cpu"];function hf(){return`${sn.slice(0,-1).join(", ")} and ${sn[sn.length-1]}`}const qr=new WeakMap;function pt(t){return typeof t=="object"&&t!==null?qr.get(t):void 0}function _f(t,e){qr.set(t,e)}let _n;const xi=new Set;function Fh(t){return t.open!==void 0||xi.has(t)}function Un(t){const e=_n,n=[];_n=n;try{const i=t();return _n=e,e===void 0?xi.clear():e.push(...n),i}catch(i){_n=e;for(const r of n.reverse())r();throw i}}function wi(t){if(t.k==="s"||t.k==="v")return t.t;if(t.k==="m")return"f32";if(t.k==="a")return wi(t.e)}function mf(t,e){if(t==="indices")return"u32";const n=new Set((e??[]).map(i=>i.format.startsWith("float32")?"f32":i.format.startsWith("uint32")?"u32":i.format.startsWith("sint32")?"i32":""));return n.size===1?[...n][0]:void 0}function mn(t,e,n,i){if(t===void 0||e!=="f32"&&e!=="i32"&&e!=="u32"&&e!=="f64")return;const r=t.fixed;if(r!==void 0&&r.kind!==e)throw new TypeError(`${n} takes a Buffer of ${e}; this Buffer's element is ${r.kind}, which its first use fixed${r.site===void 0?"":` at ${r.site}`} (change 0138, Amendment A12, Q10). Make another Buffer, or pass a typed array to array() to state the element.`);const s=t.open;if(s===void 0)return;s.forEach((l,f)=>{if((e==="i32"||e==="u32")&&!Hr(e,l))throw new TypeError(`${n} (${e}): element ${f} is ${l}, which is not a whole number in the ${e} range.`)});const a=new vf[e](s),o=t.nextBox!==void 0&&t.next===t.nextBox.v?t.nextBox:void 0,c={host:t.host,next:t.next,boxed:o?.v};o!==void 0?(o.v=a,t.next=a):t.host=a,t.open=void 0,t.fixed={kind:e,site:typeof i=="function"?i():i},_n!==void 0&&xi.add(t),_n?.push(()=>{xi.delete(t),t.host=c.host,t.next=c.next,o!==void 0&&(o.v=c.boxed),t.open=s,t.fixed=void 0,t.fresh="host"})}const go={f32:Float32Array,i32:Int32Array,u32:Uint32Array},vf={...go,f64:Float64Array};function Hr(t,e){return Number.isInteger(e)?t==="i32"?e>=-2147483648&&e<=2147483647:e>=0&&e<=4294967295:!1}class Ci{host;components=1;ahead=!1;writes=0;next;nextBox;elem;open;fixed;markWritten(){this.ahead=!0,this.writes++}#e="host";#t=0;version=0;get fresh(){return this.#e}set fresh(e){e==="host"&&this.version++,this.#t++,this.#e=e}gpu;error;fence;async fenced(){const e=this.fence;e!==void 0&&(this.fence=void 0,await df(e))}destroyed=!1;#n=!1;#i=!1;get clearPending(){return this.#n}set clearPending(e){this.#n=e,this.#i=!1}ownedBy;constructor(e){this.host=e}async sync(e=!1){this.clearPending&&this.dropClear();let n=!1;if(this.fresh==="device"&&this.gpu!==void 0){const i=this.#t,{d:r,buffer:s,size:a,layout:o}=this.gpu;if(await Kc(r,s,a,c=>gi(c,0,o,this.host)),n=!0,e&&this.#t===i)return this.#e="both",n}else if(e)return n;return this.fresh="host",n}assign(e){this.clearPending&&this.dropClear(),this.host=e,this.fresh="host"}dropClear(){this.clearPending=!1,this.gpu!==void 0&&Jt.delete(this.gpu.buffer),this.fresh="host"}async snapshot(){return await this.sync(!0),xf(this.host,"read()")}view(){return this.host}bufferFor(e,n,i,r){if(this.destroyed)throw new TypeError("This Buffer was disposed; make a new one with array().");if(this.clearPending&&!this.#i&&this.gpu?.d===e){const s=n.k==="a"?Lt(n.e):void 0,a=n.k==="a"&&s!==void 0&&ArrayBuffer.isView(this.host)?this.host.byteLength/4/s.n*n.st:i().byteLength;if(a!==this.gpu.size){const o=In(lo(e,a));this.dropClear(),rn(e,this.gpu.buffer),this.gpu.buffer.destroy(),this.gpu={d:e,buffer:o,size:a,layout:n},this.fresh="both"}}if(this.gpu===void 0||this.gpu.d!==e){const s=i();this.gpu!==void 0&&rn(this.gpu.d,this.gpu.buffer),this.gpu={d:e,buffer:In(bs(e,s)),size:s.byteLength,layout:n}}else if(this.fresh==="host"){const s=i();s.byteLength===this.gpu.size?$l(e,this.gpu.buffer,s):(rn(e,this.gpu.buffer),this.gpu.buffer.destroy(),this.gpu={d:e,buffer:In(bs(e,s)),size:s.byteLength,layout:n})}return r?this.fresh="device":this.fresh==="host"&&(this.fresh="both"),this.#i=this.clearPending,this.gpu.buffer}}const an={f32:t=>new Float32Array(t),i32:t=>new Int32Array(t),u32:t=>new Uint32Array(t)};class ln extends Ci{length;element;constructor(e,n){super(void 0),this.length=e,this.element=n}view(){return this.host??an[this.element](this.length)}measure(e,n){const i=`${e}(): parameter "${n.name}"`,{e:r,n:s}=n.layout,a=s===null?Lt(r):r.k==="s"?{n:1,t:r.t}:void 0;if(a===void 0||a.t!==this.element)throw new TypeError(`${i} (${n.s}): got a zeroed array of ${this.element} numbers, which only an array of ${this.element} scalars or vectors takes.`);if(this.length%a.n!==0)throw new TypeError(`${i} (${n.s}): got a zeroed array of ${this.length} numbers, which is not a whole number of ${a.n}-component elements.`);const o=this.length/a.n;if(s!==null&&s!==o)throw new TypeError(`${i} (${n.s}): got a zeroed array of ${this.length} numbers, which takes ${s}.`);return o}async sync(e=!1){return this.host??=an[this.element](this.length),super.sync(e)}async snapshot(){return this.host===void 0&&this.fresh==="host"?an[this.element](this.length):super.snapshot()}assign(e){this.measure=void 0,super.assign(e)}bufferFor(e,n,i,r){if(this.host!==void 0)return super.bufferFor(e,n,i,r);if(this.destroyed)throw new TypeError("This Buffer was disposed; make a new one with array().");if(this.gpu===void 0||this.gpu.d!==e){const s=n.k==="a"&&n.n===null?Lt(n.e):void 0,a=s===void 0?this.length*4:this.length/s.n*n.st;this.gpu!==void 0&&rn(this.gpu.d,this.gpu.buffer),this.gpu={d:e,buffer:In(lo(e,a)),size:a,layout:n}}return r&&(this.fresh="device"),this.gpu.buffer}}jr.push(t=>pt(t)!==void 0?"Buffer":void 0);function Ps(t){if(t===void 0)return"the value";const e=[];for(let n=t;n!==void 0;n=n.up)e.push(n.key);return e.reverse().map((n,i)=>typeof n=="number"?`[${n}]`:/^[A-Za-z_$][\w$]*$/u.test(n)?`${i===0?"":"."}${n}`:`[${JSON.stringify(n)}]`).join("")}function yf(t){if(Array.isArray(t)||t instanceof Map||t instanceof Set)return;if(ArrayBuffer.isView(t))return t instanceof DataView?"a DataView":void 0;const e=Object.getPrototypeOf(t);if(e===Object.prototype||e===null)return;const n=Object.prototype.toString.call(t).slice(8,-1);return n==="Object"?void 0:`${/^[AEIOU]/u.test(n)?"an":"a"} ${n}`}const xo=Symbol("lookAgain"),gf=100;function xf(t,e){if(typeof t!="object"||t===null)return t;try{return Os(t,e,!1)}catch(n){if(n!==xo)throw n}return Os(t,e,!0)}function Os(t,e,n){const i=new Map,r=(o,c)=>{throw n?new TypeError(`${e}: takes a host value, and ${Ps(o)} ${c}, which no binding holds.`):xo},s=(o,c,l,f)=>typeof o=="object"&&o!==null?a(o,n?{up:c,key:l}:void 0,f+1):o,a=(o,c,l)=>{if(n?i.has(o):l>gf)return r(c,`refers back to ${Ps(i.get(o))}, a cycle`);n&&i.set(o,c);let f;if(Array.isArray(o)){const d=[];for(let p=0;p<o.length;p++)d.push(s(o[p],c,p,l));f=d}else if(Object.getPrototypeOf(o)===Object.prototype)f=u(o,{});else{const d=yf(o);if(d!==void 0)return r(c,`is ${d}`);if(ArrayBuffer.isView(o))f=o.slice();else if(o instanceof Map){const p=new Map;let m=0;for(const[x,S]of o){const v=n?{up:c,key:m}:void 0;m++,p.set(s(x,v,0,l),s(S,v,1,l))}f=p}else if(o instanceof Set){const p=new Set;let m=0;for(const x of o)p.add(s(x,c,m++,l));f=p}else f=u(o,Object.create(Object.getPrototypeOf(o)))}return n&&i.delete(o),f;function u(d,p){const m=p;for(const x of Object.keys(d)){const S=s(d[x],c,x,l);x==="__proto__"?Object.defineProperty(m,x,{value:S,writable:!0,enumerable:!0,configurable:!0}):m[x]=S}return m}};return a(t,void 0,0)}const wo=[Float32Array,Int32Array,Uint32Array,Float64Array];function Yr(t){return wo.some(e=>t instanceof e)}function bo(t,e){return e.length<2?bi(wf(e[0],t)):bi(kf(e[0],e[1],t))}function wf(t,e="array()"){if(Yr(t))return new Ci(t.slice());const n=ko(t,e);if(n!==void 0)return bf(n);throw Array.isArray(t)||ArrayBuffer.isView(t)?new TypeError(`${e}: takes an array of numbers, a Float32Array, an Int32Array, a Uint32Array or a Float64Array; got ${bt(t)}. Write array(Class, data) for an array of structs of an exported class, or pass the array to the call as it is (change 0138, Amendment A11, Q4).`):new TypeError(`${e}: takes an array; got ${bt(t)}. A value the host keeps on the device is uniform(Class, init); pass any other value to the call as it is (change 0138, Amendment A11, Q3).`)}function bf(t){const e=new Ci(new Float32Array(t));return e.open=[...t],e}function ko(t,e="array()"){if(Array.isArray(t)&&!(t.length>0&&typeof t[0]!="number"))return t.forEach((n,i)=>{if(typeof n!="number")throw new TypeError(`${e}: element ${i} is ${bt(n)}, not a number.`)}),[...t]}function bt(t){return Array.isArray(t)?"an array":t===null?"null":t===void 0?"undefined":ArrayBuffer.isView(t)?`a ${t.constructor.name}`:typeof t=="object"?"an object":typeof t=="string"?`'${t}'`:`a ${typeof t}`}function kf(t,e,n="array()"){if(typeof t!="number")throw new TypeError(`${n}: with an element, the first argument is the length, a whole number; got ${bt(t)}.`);if(!Number.isInteger(t)||t<1||t>Ms)throw new TypeError(`${n}: a zeroed Buffer takes a length that is a whole number from 1 to ${Ms}; got ${t}.`);if(e!=="f32"&&e!=="i32"&&e!=="u32")throw new TypeError(`${n}: a zeroed Buffer takes the element 'f32', 'i32' or 'u32'; got ${typeof e=="string"?`'${e}'`:String(e)}.`);return new ln(t,e)}const Ms=4294967295;function Pn(t){const e=t.next??t.host;for(const n of wo)if(e instanceof n)return n;return t instanceof ln?go[t.element]:Float32Array}const Kr=new Map([[Float32Array,"f32"],[Int32Array,"i32"],[Uint32Array,"u32"],[Float64Array,"f64"]]);function Ih(t){return Kr.get(Pn(t))}function zf(t){const e=t.next??t.host;return ArrayBuffer.isView(e)?e.length:t instanceof ln?t.length:Array.isArray(e)?e.length:0}function Qn(t){return Math.floor(zf(t)/t.components)}function Sf(t,e,n,i,r=!1){const s=e;if(!Yr(e)&&!Array.isArray(e))throw new TypeError(`${i}: takes a typed array or an array of numbers; got ${bt(e)}.`);const a=Kr.get(t);for(let o=0;o<s.length;o++){const c=s[o];if(typeof c!="number")throw new TypeError(`${i}: element ${o} is ${bt(c)}, not a number.`);if(!r&&(a==="i32"||a==="u32")&&!Hr(a,c))throw new TypeError(`${i}: element ${o} is ${c}, which is not a whole number in the ${a} range.`)}if(s.length%n!==0)throw new TypeError(`${i}: takes a whole number of ${n}-component elements; got ${s.length} numbers.`);return new t(s)}function Cs(t,e){return t?.k==="bool"?Array.from(e,n=>n!==0):t?.k==="key"?Array.from(e,n=>t.m[n]):e}function zo(t,e,n){if(t.k==="bool"){if(typeof e!="boolean")throw new TypeError(`${n}: takes a boolean; got ${bt(e)}.`);return e?1:0}const i=typeof e=="string"?t.m.indexOf(e):-1;if(i<0)throw new TypeError(`${n}: takes one of ${t.m.map(r=>`'${r}'`).join(", ")}; got ${bt(e)}.`);return i}function $f(t,e,n,i){if(!Array.isArray(e))throw new TypeError(`${i}: takes an array; got ${bt(e)}.`);const r=e.map((s,a)=>zo(t,s,`${i}: element ${a}`));if(r.length%n!==0)throw new TypeError(`${i}: takes a whole number of ${n}-component elements; got ${r.length} values.`);return new Uint32Array(r)}function ei(t){return t.next!==void 0?t.next:(t.host===void 0&&t instanceof ln&&(t.host=an[t.element](t.length)),t.host)}function ui(t,e,n){const i={v:e};t.next=e,t.nextBox=i,Qe.whenIdle(()=>{t.next===i.v&&(t.next=void 0,t.nextBox=void 0),n?.(),t.assign(i.v)})}function Tf(t){return t.fresh==="device"&&t.next===void 0&&t.error===void 0&&!t.clearPending}function bi(t,e={}){const n=()=>{if(t.destroyed)throw new TypeError("This Buffer was disposed; make a new one with array().")},i=o=>{if(n(),t.ahead||Tf(t))throw new TypeError(`${o}: a call wrote this Buffer, and its values are on the device until \`await read()\` brings them back; await it first.`)},r=o=>{if(t.next===void 0&&Qe.pending===0&&Qe.held.length===0){t.clearPending&&t.dropClear(),o(ei(t)),t.measure=void 0,t.fresh="host";return}const l=ei(t).slice();o(l),ui(t,l)},s={get length(){return Qn(t)},read(){return mt.active?.refuse("read()","a read of a Buffer"),(async()=>{n();const o=t.writes;if(await Qe.idle(),gr(),t.error!==void 0)throw t.error;await t.fenced();const c=await t.snapshot();return t.writes===o&&(t.ahead=!1),e.read?.(c),Cs(t.elem,c)})()},set(o){mt.active?.refuse("set()","a set of a Buffer"),i("set()");const c=t.elem?.k==="bool"||t.elem?.k==="key"?$f(t.elem,o,t.components,"set()"):Sf(Pn(t),o,t.components,"set()",t.open!==void 0);t.open!==void 0&&(t.open=Array.from(o)),e.set?.(c),t.error=void 0,ui(t,c)},resize(o){if(mt.active?.refuse("resize()","a resize of a Buffer"),i("resize()"),typeof o!="number"||!Number.isInteger(o)||o<0||o>4294967295)throw new TypeError(`resize(): takes a length that is a whole number from 0 to 4294967295, got ${bt(o)}.`);const c=Pn(t),l=new c(o*t.components),f=ei(t);l.set(f.subarray(0,Math.min(f.length,l.length))),t.open!==void 0&&(t.open=Array.from({length:o},(u,d)=>t.open[d]??0)),t.error=void 0,ui(t,l)},at(o){n();const c=Qn(t);if(typeof o!="number"||!Number.isInteger(o)||o<0||o>=c)throw new RangeError(`at(): takes a whole number from 0 to ${c-1}, got ${bt(o)}.`);const l=t.components,f=o*l,u=Kr.get(Pn(t)),d=t.elem,p=(x,S)=>{if(d?.k==="bool"||d?.k==="key")return zo(d,x,S);if(typeof x!="number")throw new TypeError(`${S}: takes a number; got ${bt(x)}.`);if((u==="i32"||u==="u32")&&!Hr(u,x))throw new TypeError(`${S}: got ${x}, which is not a whole number in the ${u} range.`);return x},m=x=>{if(i(x),o>=Qn(t))throw new TypeError(`${x}: element ${o} is gone; the Buffer holds ${Qn(t)} elements since resize() or set().`)};return{get(){if(m(`at(${o}).get()`),t.next===void 0&&t.host===void 0&&t instanceof ln)return l===1?0:new(Pn(t))(l);const x=ei(t);if(d?.k==="bool"||d?.k==="key"){const S=Cs(d,x.subarray(f,f+l));return l===1?S[0]:S}return l===1?x[f]:x.slice(f,f+l)},set(...x){mt.active?.refuse("set()","a set of a Buffer");const S=`at(${o}).set()`;m(S);const v=l>1&&x.length===1&&typeof x[0]=="object"&&x[0]!==null?Array.from(x[0]):x;if(v.length!==l)throw new TypeError(`${S}: takes ${l===1?"one number":`${l} numbers`}; got ${v.length}.`);const T=v.map(w=>p(w,S));t.open!==void 0&&T.forEach((w,F)=>t.open[f+F]=w),r(w=>{for(let F=0;F<l;F++)w[f+F]=T[F]})}}},get needsUpdate(){return n(),t.next!==void 0||t.fresh==="host"},set needsUpdate(o){i("needsUpdate"),o?r(()=>{}):Qe.whenIdle(()=>{t.gpu!==void 0&&t.fresh==="host"&&t.next===void 0&&(t.fresh="both")})},dispose(){mt.active?.refuse("dispose()","the dispose of a Buffer"),!t.destroyed&&(e.dispose?.(),pi(t))}},a=Symbol.dispose;return typeof a=="symbol"&&Object.defineProperty(s,a,{value(){s.dispose()}}),qr.set(s,t),s}function pi(t){t.destroyed||(t.destroyed=!0,Qe.whenIdle(()=>{t.gpu!==void 0&&rn(t.gpu.d,t.gpu.buffer),t.gpu?.buffer.destroy(),t.gpu=void 0}))}function Af(t,e){So(t),Array.isArray(e)&&(t.open=[...e]);const n=Yr(e)?e.slice():Array.isArray(e)?new Float32Array(e):e;if(!ArrayBuffer.isView(n)){Qe.whenIdle(()=>t.assign(n));return}ui(t,n,()=>{t.error=void 0})}function So(t){t.error=void 0,t.ahead=!1,t.open=void 0,t.fixed=void 0}let Ef=sn;function Pf(){return Ef}const Of=["float","integer"];function Mf(t){const e=t??El()?.device;return e===void 0?"float":eo("webgpu",e)}function Cf(t,e){if(e!=="auto"&&!Of.includes(e))throw new TypeError(`${t}: "${String(e)}" is not a flavor setting of the emulated double; the choices are 'auto', 'float' and 'integer'.`);return e}const Vs=4;function Dh(t){if(t.emittedGlsl===void 0)throw new Error(`the binding "${t.name}" has no GLSL name`);return t.emittedGlsl}function wr(t){switch(t.kind){case"scalar":return{k:"s",t:t.type};case"vector":return{k:"v",n:t.size,t:t.type,...t.lo!==void 0?{lo:t.lo}:{}};case"matrix":return{k:"m",c:t.columns,r:t.rows,cs:t.columnStride};case"array":return{k:"a",n:t.length,st:t.stride,e:wr(t.element)};case"struct":return{k:"o",sz:t.size,f:t.fields.map(e=>[e.name,e.offset,wr(e.layout)])}}}const Fs={vertex:1,fragment:2,compute:4};function $o(t,e,n){const i=new Map;for(const s of t)for(const a of s.bindings??[])i.set(a.name,(i.get(a.name)??0)|Fs[s.stage]);let r;return n&&e.has("_console")&&(r=t.find(s=>s.stage==="compute"||s.stage==="fragment"),r!==void 0&&i.set("_console",Fs[r.stage])),r===void 0?{visibility:i}:{visibility:i,recorder:r}}function Vf(t,e){return t.console!==void 0||t.variants?.console!==void 0||e&&t.ir!==void 0}function Ff(t,e){const n=t.console??t.variants?.console;if(e&&n?.bindings!==void 0)return new Map(n.bindings.map(o=>[o.name,o]));const i=new Map(t.bindings.map(o=>[o.name,o]));if(!e||i.has("_console"))return i;let r=-1;for(const o of t.bindings)o.group===0&&o.name!=="_fp64"&&(r=Math.max(r,o.binding));const s=r+1;i.set("_console",{name:"_console",emitted:"_console",emittedGlsl:"_console",space:"storage",group:0,binding:s,type:"array<u32>",stages:[],resource:{resourceKind:"storage-buffer"},injected:!0});const a=i.get("_fp64");return a!==void 0&&a.group===0&&i.set("_fp64",{...a,binding:s+1}),i}function To(t,e,n){const{visibility:i}=$o([e],t,n),r={};let s=-1,a=-1;for(const o of i.keys()){const c=t.get(o);if(c===void 0)continue;s=Math.max(s,c.group),a=Math.max(a,c.binding);const l={"storage-buffer":"maxStorageBuffersPerShaderStage","uniform-buffer":"maxUniformBuffersPerShaderStage",texture:"maxSampledTexturesPerShaderStage",sampler:"maxSamplersPerShaderStage","storage-texture":"maxStorageTexturesPerShaderStage"}[c.resource.resourceKind];r[l]=(r[l]??0)+1}if(s>=0&&(r.maxBindGroups=s+1,r.maxBindingsPerBindGroup=a+1),e.stage==="compute"&&e.workgroupSize!==void 0){const[o,c,l]=e.workgroupSize;r.maxComputeWorkgroupSizeX=o,r.maxComputeWorkgroupSizeY=c,r.maxComputeWorkgroupSizeZ=l,r.maxComputeInvocationsPerWorkgroup=o*c*l}return{need:r,console:i.has("_console")}}const If=["maxStorageBuffersPerShaderStage","maxUniformBuffersPerShaderStage","maxSampledTexturesPerShaderStage","maxSamplersPerShaderStage","maxStorageTexturesPerShaderStage","maxBindGroups","maxBindingsPerBindGroup"];function Df(t,e){const n={};for(const i of t){const r=Vf(i,e),s=Ff(i,r);for(const a of i.entries)for(const[o,c]of Object.entries(To(s,a,r).need))n[o]=Math.max(n[o]??0,c)}return n}const Bf={filter:!0,address:!0,compare:!0},Rf={size:!0,format:!0,dimension:!0,sampleCount:!0,storage:!0};function Ao(t,e,n,i){const r=Object.keys(i),s=Object.keys(n).find(a=>!r.includes(a));if(s!==void 0)throw new TypeError(wt(t,s,e,r))}const Wf=t=>Ao("rt.sampler()","SamplerOptions",t,Bf),Gf=t=>Ao("rt.texture()","TextureOptions",t,Rf),Lf={clamp:"clamp-to-edge",repeat:"repeat",mirror:"mirror-repeat"};function Uf(t,e){const n=new Float32Array(t.length);for(let i=0;i<t.length;i++)n[i]=e(t[i]);return n}function di(t,e){const n=t>>e,i=t&(1<<e)-1;return n===0?i*2**(-14-e):n===31?i===0?1/0:NaN:(1+i/2**e)*2**(n-15)}const Xi=(t,e)=>({bytes:4,floats:n=>{const i=new Uint32Array(n.buffer),r=new Float32Array(i.length*t);for(let s=0;s<i.length;s++)r.set(e(i[s]),s*t);return r}}),Nf={__proto__:null,rgb10a2uint:{bytes:4},rgb10a2unorm:Xi(4,t=>[(t&1023)/1023,(t>>>10&1023)/1023,(t>>>20&1023)/1023,(t>>>30)/3]),rg11b10ufloat:Xi(3,t=>[di(t&2047,6),di(t>>>11&2047,6),di(t>>>22,5)]),rgb9e5ufloat:Xi(3,t=>{const e=2**((t>>>27)-24);return[(t&511)*e,(t>>>9&511)*e,(t>>>18&511)*e]})},jf=/^(r|rg|rgba|bgra)(8|16|32)(unorm|snorm|uint|sint|float)(-srgb)?$/;function qf(t){const e=Nf[t];if(e!==void 0)return e;const n=jf.exec(t==="depth32float"?"r32float":t);if(n===null)return;const i=Number(n[2]),r=n[3],s=n[1].length*i/8;if(r==="uint"||r==="sint")return{bytes:s};const a=r==="snorm",o=2**(i-(a?1:0))-1,c=r==="float"?f=>(f&32768?-1:1)*di(f&32767,10):a?f=>Math.max(f/o,-1):f=>f/o,l=i===32?Float32Array:i===16?a?Int16Array:Uint16Array:a?Int8Array:Uint8Array;return{bytes:s,floats:f=>i===32?new Float32Array(f.buffer):Uf(new l(f.buffer),c)}}class Yn{constructor(e,n,i){this.device=e,this.track=i;const r=e.fromNative("texture",n);r!==void 0?(this.#e=r,this.#n=!1,this.#i=void 0):(Gf(n),this.#i=n,this.#e=this.#s(this.#i.size[0],this.#i.size[1]),this.#n=!0,this.track?.(this,!0))}device;track;[wl](){return this.view()}#e;#t;#n;#i;#r=!1;#s(e,n){const i=this.#i,r=i.sampleCount??1,s=["render","sampled"];return r===1&&s.push("copy-src","copy-dst"),i.storage===!0&&s.push("storage"),this.device.createTexture({size:[e,n,i.size[2]??1],format:i.format,dimension:i.dimension??"2d",sampleCount:r,usage:s})}get texture(){return this.device.toNative(this.#e)}get handle(){return this.#e}get destroyed(){return this.#r}get format(){return this.#e.format}get width(){return this.#e.width}get height(){return this.#e.height}view(){return this.#t??=this.device.createView(this.#e)}resize(e,n){if(!this.#n)throw new TypeError("This texture wraps one the host made; resize the host’s texture instead.");e===this.width&&n===this.height||(this.#r||this.device.destroyTexture(this.#e),this.#e=this.#s(e,n),this.#t=void 0,this.#r&&(this.#r=!1,this.track?.(this,!0)))}async read(){return this.device.readTexture(this.#e,this.#a("read").bytes)}async readFloats(){const e=this.#a("readFloats");if(e.floats===void 0)throw new TypeError(`readFloats() takes a float, unorm or snorm format and depth32float; a ${this.format} texture holds integers, which read() gives as bytes.`);return e.floats(await this.device.readTexture(this.#e,e.bytes))}#a(e){const n=qf(this.format);if(n===void 0)throw new TypeError(`${e}() cannot copy a ${this.format} texture back; it copies every uncompressed colour format and depth32float.`);return n}destroy(){!this.#n||this.#r||(this.#r=!0,this.track?.(this,!1),this.device.destroyTexture(this.#e))}}class Eo{constructor(e,n){if(this.device=e,n!==void 0&&!Hf(n)){this.handle=e.fromNative("sampler",n);return}const i=n??{};Wf(i);const r=i.filter??"linear",s=Lf[i.address??"clamp"];this.handle=e.createSampler({magFilter:r,minFilter:r,mipmapFilter:r,addressModeU:s,addressModeV:s,addressModeW:s,...i.compare!==void 0?{compare:i.compare}:{}})}device;handle;get sampler(){return this.device.toNative(this.handle)}}function Hf(t){const e=Object.getPrototypeOf(t);return e===Object.prototype||e===null}class Bh{constructor(e){this.words=e}words}class Yf{constructor(e,n){this.buffer=e,this.size=n}buffer;size}const br=["never","less","equal","less-equal","greater","not-equal","greater-equal","always"],Ji=["keep","zero","replace","invert","increment-clamp","decrement-clamp","increment-wrap","decrement-wrap"],st={state:["vertex","fragment","targets","blendConstant","depth","primitive","multisample","constants"],depth:["format","compare","write","bias","stencil"],bias:["constant","slopeScale","clamp"],stencil:["compare","failOp","depthFailOp","passOp","front","back","readMask","writeMask","reference"],face:["compare","failOp","depthFailOp","passOp"],primitive:["topology","cullMode","frontFace"],multisample:["count","mask"],target:["format","blend","writeMask"]},Kt={targets:["color","depth"],color:["target","clear","load","store"],depth:["target","clear","load","store","readOnly","stencil"],stencil:["clear","load","store","readOnly"]},Is=new Set(["uniform-buffer","storage-buffer"]);function Kf(t){if(typeof t!="object"||t===null||!("wgsl"in t))throw new TypeError("load() takes a manifest: packModule()’s result, or a module’s default export.");const e=t;if(e.schema!==Vs)throw new TypeError(`This manifest is schema ${String(e.schema)} (written by typeshade ${e.compiler??"unknown"}); this runtime (typeshade ${Qa}) reads schema ${Vs}.`)}function ti(t,e,n){const i=t.entries.filter(s=>s.stage===n);if(e===void 0){if(i.length===1)return i[0];throw new TypeError(i.length===0?`The program has no @${n} entry.`:`The program has ${i.length} @${n} entries (${i.map(s=>s.name).join(", ")}); name the one to use.`)}const r=i.find(s=>s.name===e);if(r===void 0)throw new TypeError(`The program has no @${n} entry "${e}"; its @${n} entries are ${i.map(s=>`"${s.name}"`).join(", ")||"none"}.`);return r}const Xf=t=>t.length<=1?t.join(""):`${t.slice(0,-1).join(", ")} and ${t[t.length-1]}`,Po=t=>t.length<=1?t.join(""):`${t.slice(0,-1).join(", ")} or ${t[t.length-1]}`,Tt=t=>typeof t=="object"&&t!==null&&!Array.isArray(t),wt=(t,e,n,i)=>`${t} sets ${e}, which ${n} does not take; ${n} takes the ${i.length===1?"key":"keys"} ${Xf(i)}.`,Jf=t=>{if(typeof t!="object"||t===null||!("length"in t))return;const e=Array.from(t);if(e.length===4&&e.every(n=>typeof n=="number"&&n>=0&&n<=1))return e},At=(t,e)=>Object.keys(t).find(n=>!e.includes(n)),Zf=new Map([["depthBias","depth.bias.constant"],["depthBiasSlopeScale","depth.bias.slopeScale"],["depthBiasClamp","depth.bias.clamp"],["stencilFront","depth.stencil.front"],["stencilBack","depth.stencil.back"],["stencilReadMask","depth.stencil.readMask"],["stencilWriteMask","depth.stencil.writeMask"]]),Qf=new Set(["line-list","line-strip","point-list"]),Oo=(t,e,n)=>typeof t=="number"&&Number.isInteger(t)&&t>=e&&t<=n,ki=t=>/stencil/.test(t),ni=(t,e,n)=>t!==void 0?t:e!==void 0?e:n,Mt=(t,e,n,i)=>{if(n!==void 0&&!i.includes(n))throw new TypeError(`${t} sets ${e} to ${Ee(n)}; it takes ${Po(i)}.`)},Rn=(t,e,n,i,r)=>{if(n!==void 0&&!Oo(n,i,r))throw new TypeError(`${t} sets ${e} to ${Ee(n)}; it takes a whole number from ${i} to ${r}.`)},Ds=(t,e,n)=>{Mt(t,`${e}.compare`,n.compare,br),Mt(t,`${e}.failOp`,n.failOp,Ji),Mt(t,`${e}.depthFailOp`,n.depthFailOp,Ji),Mt(t,`${e}.passOp`,n.passOp,Ji)};function Bs(t,e){if(!Tt(e))throw new TypeError(`${t} sets depth.bias to ${Ee(e)}; it takes an object.`);const n=At(e,st.bias);if(n!==void 0)throw new TypeError(wt(t,`depth.bias.${n}`,"depth.bias",st.bias));if(e.constant!==void 0&&!Oo(e.constant,-2147483648,2147483647))throw new TypeError(`${t} sets depth.bias.constant to ${Ee(e.constant)}; it takes a whole number in the int32 range.`);for(const i of["slopeScale","clamp"]){const r=e[i];if(r!==void 0&&!(typeof r=="number"&&Number.isFinite(r)))throw new TypeError(`${t} sets depth.bias.${i} to ${Ee(r)}; it takes a finite number.`)}return{constant:(e.constant??0)+0,slopeScale:(e.slopeScale??0)+0,clamp:(e.clamp??0)+0}}function eu(t,e,n){if(!Tt(n))throw new TypeError(`${t} sets depth.stencil to ${Ee(n)}; it takes an object.`);const i=At(n,st.stencil);if(i!==void 0)throw new TypeError(wt(t,`depth.stencil.${i}`,"depth.stencil",st.stencil));if(!ki(e))throw new TypeError(`${t} sets depth.stencil, which needs a format with a stencil aspect; got ${e}; use depth24plus-stencil8.`);Ds(t,"depth.stencil",n);for(const s of["front","back"]){const a=n[s];if(a===void 0)continue;if(!Tt(a))throw new TypeError(`${t} sets depth.stencil.${s} to ${Ee(a)}; it takes an object.`);const o=At(a,st.face);if(o!==void 0)throw new TypeError(wt(t,`depth.stencil.${s}.${o}`,`depth.stencil.${s}`,st.face));Ds(t,`depth.stencil.${s}`,a)}Rn(t,"depth.stencil.readMask",n.readMask,0,4294967295),Rn(t,"depth.stencil.writeMask",n.writeMask,0,4294967295),Rn(t,"depth.stencil.reference",n.reference,0,255);const r=s=>{const a=s??{};return{compare:ni(a.compare,n.compare,"always"),failOp:ni(a.failOp,n.failOp,"keep"),depthFailOp:ni(a.depthFailOp,n.depthFailOp,"keep"),passOp:ni(a.passOp,n.passOp,"keep")}};return{front:r(n.front),back:r(n.back),readMask:((n.readMask??4294967295)&255)+0,writeMask:((n.writeMask??4294967295)&255)+0,...n.reference!==void 0?{reference:n.reference+0}:{}}}function tu(t,e,n,i){const r=`The render pipeline of "${(n??e).name}"${Ke(n??e)}`;lf(e,n,r);const s=Object.keys(i).find(v=>!st.state.includes(v));if(s==="stencil"||s==="bias")throw new TypeError(`${r} sets ${s}, which RenderState does not take; the TypeShade name is depth.${s}.`);if(s!==void 0)throw new TypeError(`${r} sets ${s}, which RenderState does not take.`);const a=mo(t,i.constants);let o;if(i.depth!==void 0){const v=i.depth;if(!Tt(v))throw new TypeError(`${r} sets depth to ${Ee(v)}; it takes an object.`);const T=At(v,st.depth);if(T!==void 0){const E=Zf.get(T);throw E!==void 0?new TypeError(`${r} sets depth.${T}, a WebGPU name; the TypeShade name is ${E}.`):new TypeError(wt(r,`depth.${T}`,"depth",st.depth))}if(v.format==="stencil8")throw new TypeError(`${r} sets depth.format stencil8, which the runtime does not take on either tier; use depth24plus-stencil8.`);const w=v.compare??"less";if(!br.includes(w))throw new TypeError(`${r} sets depth.compare to ${JSON.stringify(w)}; it takes ${Po(br)}.`);const F=v.bias===void 0?Bs(r,{}):Bs(r,v.bias);o={format:v.format,compare:w,write:v.write??!0,bias:F,...v.stencil!==void 0?{stencil:eu(r,v.format,v.stencil)}:{}}}let c;{const v=i.primitive??{};if(!Tt(v))throw new TypeError(`${r} sets primitive to ${Ee(v)}; it takes an object.`);const T=At(v,st.primitive);if(T!==void 0)throw new TypeError(wt(r,`primitive.${T}`,"primitive",st.primitive));c={topology:v.topology??"triangle-list",cullMode:v.cullMode??"none",frontFace:v.frontFace??"ccw"}}if(o!==void 0&&Qf.has(c.topology)){const v=o.bias,T=v.constant!==0?"constant":v.slopeScale!==0?"slopeScale":v.clamp!==0?"clamp":void 0;if(T!==void 0)throw new TypeError(`${r} sets depth.bias.${T} ${Ee(v[T])} on a ${c.topology} topology; a bias applies to triangles only; give 0.`)}let l;{const v=i.multisample??{};if(!Tt(v))throw new TypeError(`${r} sets multisample to ${Ee(v)}; it takes an object.`);const T=At(v,st.multisample);if(T!==void 0)throw new TypeError(wt(r,`multisample.${T}`,"multisample",st.multisample));const w=v.count??1;if(Rn(r,"multisample.mask",v.mask,0,4294967295),v.mask!==void 0&&v.mask!==4294967295&&w!==1)throw new TypeError(`${r} sets multisample.mask with count ${w}; the mask takes count 1 only; remove the mask or set count 1.`);l={count:w,mask:(v.mask??4294967295)+0}}let f;if(i.blendConstant!==void 0){const v=Jf(i.blendConstant);if(v===void 0){const T=i.blendConstant,w=typeof T=="object"&&T!==null&&"length"in T?`[${Array.from(T).join(", ")}]`:re(T);throw new TypeError(`${r} sets blendConstant to ${w}; it takes four numbers from 0 to 1.`)}f=v}(i.targets??[]).forEach((v,T)=>{if(typeof v=="string"||!Tt(v))return;const w=At(v,st.target);if(w!==void 0)throw new TypeError(wt(r,`targets[${T}].${w}`,"a target",st.target))});const d=n===void 0?[]:of(n,i.targets),p=o&&{format:o.format,compare:o.compare,write:o.write,bias:o.bias,stencil:o.stencil&&{front:o.stencil.front,back:o.stencil.back,readMask:o.stencil.readMask,writeMask:o.stencil.writeMask}},m={vertex:e.name,fragment:n?.name??null,targets:d.map(v=>({format:v.format,blend:v.blend??null,writeMask:v.writeMask??15})),depth:p,primitive:c,multisample:l,constants:a?.key},x=JSON.stringify(m),S=JSON.stringify({...m,blendConstant:f,stencilReference:o?.stencil?.reference});return{...o!==void 0?{depth:o}:{},primitive:c,multisample:l,...f!==void 0?{blendConstant:f}:{},...a!==void 0?{constants:a.values}:{},targets:d,key:S,gpuKey:x,writes:{depth:o!==void 0&&o.write,stencil:su(o?.stencil,c.cullMode)}}}function nu(t){if(!Number.isInteger(t))throw new TypeError(`pass.setStencilReference takes a whole number; reference is ${Ee(t)}.`);const e=t;if(e<0||e>255)throw new TypeError(`pass.setStencilReference takes a whole number from 0 to 255; reference is ${Ee(e)}.`);return e+0}function iu(t,e,n,i){const r=`pass.draw: the pipeline of "${t}"`;if(e?.stencil!==void 0){if(i.depthFormat===void 0)throw new TypeError(`${r} sets depth.stencil, and the pass has no depth attachment; give the pass a depth attachment of depth24plus-stencil8.`);if(!ki(i.depthFormat))throw new TypeError(`${r} sets depth.stencil, and the pass depth format ${i.depthFormat} has no stencil aspect; use ${e.format}.`);if(i.depthFormat!==e.format)throw new TypeError(`${r} has depth format ${e.format}; the pass depth format is ${i.depthFormat}, and the two must match; give the pipeline the pass depth format.`)}if(n.depth&&i.depthReadOnly)throw new TypeError(`${r} writes depth, and the pass depth attachment is read-only; set depth.write to false.`);if(n.stencil&&i.stencilReadOnly)throw new TypeError(`${r} writes stencil, and the pass stencil aspect is read-only; set stencil: { readOnly: false } on the depth attachment, or set the stencil write mask to 0.`)}const Rs={color:new Map([["storeOp","store"]]),depth:new Map([["depthStoreOp","store"],["depthReadOnly","readOnly"],["stencilLoadOp","stencil.load"],["stencilStoreOp","stencil.store"],["stencilClearValue","stencil.clear"],["stencilReadOnly","stencil.readOnly"]])},Zi=["clear","load"],Qi=["store","discard"],Ws=(t,e,n)=>{for(const i of Object.keys(n)){const r=e.get(i);if(r!==void 0)throw new TypeError(`${t} sets ${i}, a WebGPU name; the TypeShade name is ${r}.`)}},Gs=(t,e,n)=>{if(n!==void 0&&typeof n!="boolean")throw new TypeError(`${t} sets ${e} to ${Ee(n)}; it takes true or false.`)},Ls=t=>{for(const e of["clear","load","store"])if(t[e]!==void 0)return[e,t[e]]};function ru(t,e){const n=t,i=At(n,Kt.targets);if(i!==void 0)throw new TypeError(wt("pass()",i,"PassTargets",Kt.targets));const r=(n.color??[]).map((v,T)=>{const w=`The colour target ${T}`;if(!Tt(v)||e.isTexture(v)||!("target"in v))return{target:v,clear:[0,0,0,0],load:"clear",store:"store"};Ws(w,Rs.color,v);const F=At(v,Kt.color);if(F!==void 0)throw new TypeError(wt(w,F,"a colour target",Kt.color));Mt(w,"load",v.load,Zi),Mt(w,"store",v.store,Qi);const E=v.store??"store";if(E==="discard"&&e.isCanvas(v.target))throw new TypeError(`${w} is the canvas: store 'discard' is refused; give store 'store'.`);return{target:v.target,clear:v.clear??[0,0,0,0],load:v.load??"clear",store:E}}),s=n.depth;if(s===void 0)return{color:r};const a="The depth attachment";let o,c={};if(Tt(s)&&e.isTexture(s))o=s;else{if(!Tt(s))throw new TypeError(`pass() sets depth to ${Ee(s)}; it takes a Texture or an object.`);Ws(a,Rs.depth,s);const v=At(s,Kt.depth);if(v!==void 0)throw new TypeError(wt(a,v,"a depth attachment",Kt.depth));o=s.target,c=s}const l=e.formatOf(o)??"unknown";if(l==="stencil8")throw new TypeError(`${a} has stencil8, which the runtime does not take on either tier; use depth24plus-stencil8.`);if(c.stencil!==void 0&&!ki(l))throw new TypeError(`${a} has ${l}, which has no stencil aspect; stencil takes a stencil format; use depth24plus-stencil8.`);Gs(a,"readOnly",c.readOnly);const f=c.readOnly===!0,u=f?Ls(c):void 0;if(u!==void 0)throw new TypeError(`${a} is readOnly: it takes no clear, load or store; got ${u[0]} ${Ee(u[1])}.`);if(Mt(a,"load",c.load,Zi),Mt(a,"store",c.store,Qi),c.clear!==void 0&&!(typeof c.clear=="number"&&c.clear>=0&&c.clear<=1))throw new TypeError(`${a} sets clear to ${Ee(c.clear)}; a depth clear takes a number from 0 to 1.`);const d={readOnly:f,load:f?"load":c.load??"clear",store:f?"store":c.store??"store",clear:f?1:(c.clear??1)+0};if(!ki(l))return{color:r,depth:{target:o,format:l,depth:d}};let p={};if(c.stencil!==void 0){if(!Tt(c.stencil))throw new TypeError(`${a} sets stencil to ${Ee(c.stencil)}; it takes an object.`);const v=At(c.stencil,Kt.stencil);if(v!==void 0)throw new TypeError(wt(a,`stencil.${v}`,"stencil",Kt.stencil));p=c.stencil}Gs(a,"stencil.readOnly",p.readOnly);const m=p.readOnly??d.readOnly,x=m?Ls(p):void 0;if(x!==void 0)throw new TypeError(p.readOnly===!0?`${a} sets stencil.readOnly to true; the stencil object takes no clear, load or store; got stencil.${x[0]} ${Ee(x[1])}.`:`${a} is readOnly, so stencil.load is inherited as load because the depth aspect is read-only, and the stencil object takes no ${x[0]}; got stencil.${x[0]} ${Ee(x[1])}.`);if(Mt(a,"stencil.load",p.load,Zi),Mt(a,"stencil.store",p.store,Qi),Rn(a,"stencil.clear",p.clear,0,255),!m&&p.clear!==void 0&&p.load===void 0&&d.load==="load")throw new TypeError("The stencil clear needs stencil.load 'clear'; stencil.load follows the depth load, which is 'load' here; give stencil.load 'clear'.");const S={readOnly:m,load:m?"load":p.load??d.load,store:m?"store":p.store??d.store,clear:m?0:(p.clear??0)+0};return{color:r,depth:{target:o,format:l,depth:d,stencil:S}}}const Us=t=>t.failOp!=="keep"||t.depthFailOp!=="keep"||t.passOp!=="keep",su=(t,e)=>t!==void 0&&t.writeMask!==0&&(e!=="front"&&Us(t.front)||e!=="back"&&Us(t.back));function au(t,e){const n=e.depth,i=e.stencil;return{view:t,...n.readOnly?{depthReadOnly:!0}:{depthLoadOp:n.load,depthStoreOp:n.store,depthClearValue:n.clear},...i===void 0?{}:i.readOnly?{stencilReadOnly:!0}:{stencilLoadOp:i.load,stencilStoreOp:i.store,stencilClearValue:i.clear}}}function ou(t,e){const n=t.resource,i={binding:t.binding,visibility:e};switch(n.resourceKind){case"uniform-buffer":return{...i,buffer:{type:"uniform"}};case"storage-buffer":return{...i,buffer:{type:t.access==="read_write"?"storage":"read-only-storage"}};case"sampler":return{...i,sampler:{type:n.samplerComparison===!0?"comparison":"filtering"}};case"storage-texture":return{...i,storageTexture:{access:n.storageAccess??"write-only",format:n.storageFormat,viewDimension:n.textureDim==="2d-ms"?"2d":n.textureDim??"2d"}};case"texture":{const r=n.sampleType??(n.textureDepth===!0?"depth":n.textureElem==="u32"?"uint":n.textureElem==="i32"?"sint":n.textureDim==="2d-ms"?"unfilterable-float":"float");return{...i,texture:{sampleType:r,viewDimension:n.textureDim==="2d-ms"?"2d":n.textureDim??"2d",multisampled:n.textureDim==="2d-ms"}}}}}const Ns=new WeakMap;let cu=1;const lu=t=>{let e=Ns.get(t);return e===void 0&&Ns.set(t,e=cu++),e};class js{constructor(e,n,i,r){this.rt=e,this.manifest=n,this.recording=i;const s=i?n.console??n.variants?.console:void 0;this.#e=s?.wgsl??n.wgsl,this.#t=new Map((s?.bindings??n.bindings).map(a=>[a.name,a])),this.#n=s?.log,this.#i=r}rt;manifest;recording;#e;#t;#n;#i;#r=new Map;#s=new Map;#a=new Map;get device(){return this.rt.rhi}shaderModule(){return this.#i??=this.device.createShaderModule(this.device.backend==="cpu"?_o(this.manifest):this.#e)}#o(e){const n=this.#n!==void 0,i=e.map(r=>({entry:r,...To(this.#t,r,n)}));for(const r of If){const s=this.rt.limits[r];if(s===void 0)continue;let a;for(const c of i){const l=c.need[r]??0;(a===void 0||l>a.value)&&(a={...c,value:l})}if(a===void 0||a.value<=s)continue;const o=a.console&&r==="maxStorageBuffersPerShaderStage"?", the console buffer among them":"";throw new TypeError(`The entry "${a.entry.name}"${Ke(a.entry)} needs ${r} ${a.value}${o}; this device has ${s}. ${this.rt.limitRemedy(r,s)}`)}}#c(e){const{visibility:n,recorder:i}=$o(e,this.#t,this.#n!==void 0);let r;if(this.#n!==void 0&&i!==void 0){const f=this.#t.get("_console");f!==void 0&&(r={slot:f,log:this.#n,entry:i.name})}const s=new Map,a=this.device.backend==="cpu";a&&(r=void 0);for(const[f,u]of n){const d=this.#t.get(f);if(d===void 0||a&&(f==="_fp64"||f==="_console"))continue;let p=s.get(d.group);p===void 0&&s.set(d.group,p=[]),p.push({binding:d,...d.layout!==void 0?{layout:wr(d.layout)}:{}})}const o=Math.max(-1,...s.keys()),c=[],l=[];for(let f=0;f<=o;f++){const u=(s.get(f)??[]).sort((x,S)=>x.binding.binding-S.binding.binding),d=u.map(x=>ou(x.binding,n.get(x.binding.name))),p=JSON.stringify(d);let m=this.#a.get(p);m===void 0&&this.#a.set(p,m=this.device.createBindGroupLayout(d)),l.push(m),c.push({index:f,layout:m,slots:u})}return{groups:c,layouts:l,...r!==void 0?{console:r}:{}}}compute(e,n){try{return this.#l(e,n?.constants)}catch(i){return Promise.reject(i)}}#l(e,n){const i=ti(this.manifest,e,"compute"),r=mo(this.manifest,n),s=Ql(i,r?.values);ef(this.rt.limits,i,s);const a=`compute:${i.name}:${r?.key??""}`;let o=this.#r.get(a);if(o===void 0){this.#o([i]);const c=this.#c([i]);o=this.device.createComputePipeline({layouts:c.layouts,module:this.shaderModule(),entryPoint:i.emitted,...r!==void 0?{constants:Es(this.manifest,r.values)}:{}}).then(l=>new Hs(this,i,c,l,s),l=>{throw new Error(`The compute pipeline of "${i.name}"${Ke(i)} could not be created: ${qs(l)}`)}),o=Zn(this.#r,a,o)}return o}callPipeline(e,n){const i=ti(this.manifest,e,"compute"),r=`call:${i.name}:${n===void 0?"":JSON.stringify(n)}`;let s=this.#r.get(r);if(s===void 0){const a=this.#c([i]);s=this.device.createComputePipeline({layouts:a.layouts,module:this.shaderModule(),entryPoint:i.emitted,...n!==void 0?{constants:n}:{}}).then(o=>new Hs(this,i,a,o,i.workgroupSize??[1,1,1])),s=Zn(this.#r,r,s)}return s}render(e={}){try{return this.#u(e)}catch(n){return Promise.reject(n)}}#u(e){const n=ti(this.manifest,e.vertex,"vertex"),i=e.fragment===null?void 0:ti(this.manifest,e.fragment??void 0,"fragment"),r=tu(this.manifest,n,i,e);let s=this.#r.get(`render:${r.key}`);if(s===void 0){let a=this.#s.get(r.gpuKey);a===void 0&&(a=Zn(this.#s,r.gpuKey,this.#p(n,i,r)));const o=r.blendConstant;s=a.then(({gpu:c,shape:l})=>new uu(this,n,i,l,c,n.vertex!==void 0,o,r.depth,r.writes)),s=Zn(this.#r,`render:${r.key}`,s)}return s}#p(e,n,i){this.#o(n===void 0?[e]:[e,n]);const r=this.#c(n===void 0?[e]:[e,n]),s=e.vertex;return this.device.createRenderPipeline({layouts:r.layouts,module:this.shaderModule(),vertex:{entryPoint:e.emitted,buffers:s===void 0?[]:[{arrayStride:s.arrayStride,attributes:s.attributes.map(a=>({shaderLocation:a.location,offset:a.offset,format:a.format}))}]},...n!==void 0?{fragment:{entryPoint:n.emitted,targets:i.targets}}:{},...i.constants!==void 0?{constants:Es(this.manifest,i.constants)}:{},primitive:i.primitive,...i.depth!==void 0?{depthStencil:i.depth}:{},multisample:i.multisample}).then(a=>({gpu:a,shape:r}),a=>{throw new Error(`The render pipeline of "${e.name}"${n!==void 0?` and "${n.name}"`:""}${Ke(n??e)} could not be created: ${qs(a)}`)})}checkBindingSizes(e,n,i){if(typeof i!="object"||i===null)return;const r=this.rt.limits;for(const s of e.groups)for(const a of s.slots){const o=a.binding;if(o.name==="_console"||o.name==="_fp64"||!Is.has(o.resource.resourceKind))continue;const c=i[o.name];if(c===void 0)continue;const l=this.#_(a,c);if(l===void 0)continue;const f=o.resource.resourceKind==="uniform-buffer",u=f?"maxUniformBufferBindingSize":"maxStorageBufferBindingSize",d=`"${n.name}"${Ke(n)}, binding "${o.name}" (${o.type})`,p=r[u];if(p!==void 0&&l.bound>p)throw new RangeError(`${d} is ${l.bound} bytes; this device binds at most ${p} bytes in one ${f?"uniform":"storage"} binding (${u}).`);const m=r.maxBufferSize;if(l.made!==void 0&&m!==void 0&&l.made>m)throw new RangeError(`${d} is ${l.made} bytes; this device makes at most ${m} bytes in one buffer (maxBufferSize).`)}}#_(e,n){const i=e.binding,r=i.resource.resourceKind==="uniform-buffer";try{const s=typeof n=="object"&&n!==null?this.device.fromNative("buffer",n):void 0;if(s!==void 0)return{bound:s.size};const a=pt(n);if(a!==void 0){if(e.layout===void 0)return;const l=hn(e.layout,a.host,i.name);return{bound:l,made:l}}if(e.layout===void 0)return;const o=hn(e.layout,n,i.name),c=Math.max(16,Math.ceil(o/16)*16);return{bound:r?c:o,made:c}}catch{return}}bindGroups(e,n,i){if(typeof i!="object"||i===null)throw new TypeError(`"${n.name}"${Ke(n)}: the bindings are ${re(i)}, not an object.`);const r=new Set;for(const s of e.groups)for(const a of s.slots)r.add(a.binding.name);for(const s of Object.keys(i))if(!r.has(s))throw new TypeError(`"${n.name}"${Ke(n)} reaches no binding "${s}"; it binds ${[...r].filter(a=>!a.startsWith("_")).map(a=>`"${a}"`).join(", ")||"nothing"}.`);return Un(()=>this.#h(e,n,i))}#h(e,n,i){const r=e.groups.map(o=>o.slots.map(c=>c.binding.name==="_console"?void 0:this.#f(c,n,i))),s=e.console,a=s!==void 0?this.rt.consoleBuffer(s.log,s.entry):void 0;return e.groups.map((o,c)=>{const l=[],f=[];for(const[u,d]of o.slots.entries()){const p=r[c][u]??{buffer:a};l.push({binding:d.binding.binding,resource:p});const m=lu("buffer"in p?p.buffer:"view"in p?p.view:"sampler"in p?p.sampler:p.native);f.push("buffer"in p&&p.size!==void 0?`${m}/${p.size}`:m)}return this.rt.bindGroup(o.layout,f.join(","),l)})}#f(e,n,i){const r=e.binding;if(r.name==="_fp64")return{view:this.rt.guardView()};const s=i[r.name],a=`"${n.name}"${Ke(n)}, binding "${r.name}" (${r.type})`;if(s===void 0)throw new TypeError(`${a} is not given.`);if(Is.has(r.resource.resourceKind)){if(s instanceof Yf)return s.size===void 0?{buffer:s.buffer}:{buffer:s.buffer,size:s.size};const o=typeof s=="object"&&s!==null?this.device.fromNative("buffer",s):void 0;if(o!==void 0)return{buffer:o};const c=pt(s);if(c!==void 0&&this.device.backend==="cpu")throw new TypeError(`${a} is a Buffer, which the CPU tier of a program runtime does not support yet; pass its host value (Rule 11.7).`);if(c!==void 0){if(mn(c,e.layout===void 0?void 0:wi(e.layout),a,vo),e.layout===void 0)throw new TypeError(`${a} has no host value${r.noLayout!==void 0?`: ${r.noLayout}`:""}.`);const l=e.layout,f=n.bindings?.find(u=>u.name===r.name)?.writes??!1;try{return{buffer:this.residentBuffer(c.bufferFor(this.device.native,l,()=>{const u=new ArrayBuffer(hn(l,c.host,r.name));return Zt(new DataView(u),0,l,c.host,r.name),u},f))}}catch(u){throw u instanceof vt?new TypeError(`${a}: ${u.path} ${u.problem}.`):u}}if(e.layout===void 0)throw new TypeError(`${a} has no host value${r.noLayout!==void 0?`: ${r.noLayout}`:""}; pass a GPUBuffer.`);return this.#m(e.layout,s,r,a)}if(s instanceof Yn)return{view:s.view()};if(s instanceof Eo)return{sampler:s.handle};if(typeof s=="object"&&s!==null){const o=this.device.fromNative("texture",s);return o!==void 0?{view:this.device.createView(o)}:{native:s}}throw new TypeError(`${a} takes a Texture, a Sampler or the host's GPU object; got ${re(s)}.`)}#m(e,n,i,r){let s;try{const o=hn(e,n,i.name);s=new ArrayBuffer(o),Zt(new DataView(s),0,e,n,i.name)}catch(o){throw o instanceof vt?new TypeError(`${r}: ${o.path} ${o.problem}.`):o}const a=this.rt.pool.take(s.byteLength,[i.resource.resourceKind==="uniform-buffer"?"uniform":"storage","copy-dst"]);return this.device.writeBuffer(a,0,s),i.resource.resourceKind==="uniform-buffer"?{buffer:a}:{buffer:a,size:s.byteLength}}residentBuffer(e){return this.device.fromNative("buffer",e)}}const qs=t=>t instanceof Error?t.message:String(t);function fu(t,e){const n=t.fromNative("compute-pass",e);if(n!==void 0)return{pass:n,end:!1};const i="encoder"in e&&"pass"in e?t.fromNative("encoder",e.encoder):"beginComputePass"in e?t.fromNative("encoder",e):void 0;if(i!==void 0)return{pass:i.beginComputePass(),end:!0};throw new TypeError(`dispatch() records into a GPUCommandEncoder, a GPUComputePassEncoder or a Frame; got ${re(e)}.`)}class Hs{constructor(e,n,i,r,s){this.program=e,this.e=n,this.shape=i,this.gpu=r,this.workgroupShape=s}program;e;shape;gpu;workgroupShape;get entry(){return this.e.name}dispatch(e,n,i,r){const s=this.program.rt,a={verb:"dispatch",host:r};Un(()=>s.recordingInto(e,()=>this.#e(e,n,i),a))}#e(e,n,i){const r=af(this.e,i),s=this.program.rt;this.program.checkBindingSizes(this.shape,this.e,n),tf(s.limits,this.e,r);const a=this.program.bindGroups(this.shape,this.e,n),{pass:o,end:c}=fu(s.rhi,e);o.setPipeline(this.gpu),a.forEach((l,f)=>o.setBindGroup(f,l)),o.dispatchWorkgroups(...r),c&&o.end()}record(e,n,i){const r=this.program.bindGroups(this.shape,this.e,n);e.setPipeline(this.gpu),r.forEach((s,a)=>e.setBindGroup(a,s)),"buffer"in i?e.dispatchWorkgroupsIndirect(i.buffer,i.offset):e.dispatchWorkgroups(i[0],i[1],i[2])}}class uu{constructor(e,n,i,r,s,a,o,c,l={depth:!1,stencil:!1}){this.program=e,this.vs=n,this.fs=i,this.shape=r,this.gpu=s,this.takesVertices=a,this.blendConstant=o,this.depth=c,this.writes=l}program;vs;fs;shape;gpu;takesVertices;blendConstant;depth;writes;get vertex(){return this.vs.name}get fragment(){return this.fs?.name??null}draw(e,n,i,r){const s=this.program.rt,a={verb:"draw",host:r};Un(()=>s.recordingInto(e,()=>this.#e(e,n,i),a))}#e(e,n,i){const r=this.program.device,s=e.rhiPass??r.fromNative("render-pass","raw"in e?e.raw:e),a=e.passState;if(s===void 0)throw new TypeError(`draw() records into a GPURenderPassEncoder or a frame's pass; got ${re(e)}.`);const o=this.fs??this.vs;if(typeof i!="object"||i===null||!Number.isInteger(i.count)||i.count<0)throw new TypeError(`"${o.name}"${Ke(o)}: the geometry needs a whole-number count; got ${re(i)}.`);a!==void 0&&iu(o.name,this.depth,this.writes,a),this.program.checkBindingSizes(this.shape,o,n);const c=this.program.bindGroups(this.shape,o,n);s.setPipeline(this.gpu),c.forEach((p,m)=>s.setBindGroup(m,p)),this.blendConstant!==void 0?(s.setBlendConstant(this.blendConstant),a!==void 0&&(a.blendDeclared=!0)):a?.blendDeclared===!0&&(s.setBlendConstant(a.blend),a.blendDeclared=!1);const l=this.depth?.stencil;if(l!==void 0&&(l.reference!==void 0?s.setStencilReference(l.reference):a!==void 0&&s.setStencilReference(a.stencilReference)),this.takesVertices){const p=i.vertices;if(p===void 0)throw new TypeError(`"${this.vs.name}"${Ke(this.vs)} reads vertex attributes; the geometry gives no vertices.`);s.setVertexBuffer(0,this.#t(p,"vertices",this.vs)??this.#n(p,"vertex",this.vs))}const f=i.instances??1,u=i.indices;if(u===void 0){s.draw(i.count,f);return}const d=this.#t(u,"indices",o);if(d!==void 0)s.setIndexBuffer(d,"uint32");else if(ArrayBuffer.isView(u))s.setIndexBuffer(this.#n(u,"index",o),u instanceof Uint16Array?"uint16":"uint32");else{const p=u;s.setIndexBuffer(this.#n(p.buffer,"index",o),p.format)}s.drawIndexed(i.count,f)}#t(e,n,i){const r=pt(e);if(r===void 0)return;mn(r,mf(n,i.vertex?.attributes),`"${i.name}"${Ke(i)}: the geometry's ${n}`,vo);const s=r.view();if(!(n==="indices"?s instanceof Uint32Array:s instanceof Float32Array||s instanceof Int32Array||s instanceof Uint32Array))throw new TypeError(`"${i.name}"${Ke(i)}: the geometry's ${n} is a Buffer of ${re(s)}; ${n==="indices"?"indices take a Buffer<u32>":"vertices take a Buffer<f32>, a Buffer<i32> or a Buffer<u32>"}.`);const c={k:"a",n:null,st:4,e:{k:"s",t:s instanceof Float32Array?"f32":s instanceof Int32Array?"i32":"u32"}},l=()=>{const f=r.host;return f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength)};return this.program.residentBuffer(r.bufferFor(this.program.device.native,c,l,!1))}#n(e,n,i){const r=this.program.rt;if(!ArrayBuffer.isView(e)){const c=r.rhi.fromNative("buffer",e);if(c===void 0)throw new TypeError(`"${i.name}"${Ke(i)}: the geometry's ${n==="vertex"?"vertices":"indices"} ${re(e)} is no buffer of this device.`);return c}const s=Math.ceil(e.byteLength/4)*4,a=r.pool.take(s,[n,"copy-dst"]),o=new Uint8Array(s);return o.set(new Uint8Array(e.buffer,e.byteOffset,e.byteLength)),r.rhi.writeBuffer(a,0,o),a}}const zi=new WeakMap;function pu(t,e){const n=t.length;try{return e()}catch(i){throw t.splice(n),i}}const Mo=new WeakMap,Xr=new WeakSet,kr=new WeakSet,zr={dispatch:"GPUComputePassEncoder",draw:"GPURenderPassEncoder"},du={dispatch:"dispatch(pass, bindings, workgroups, { encoder })",draw:"draw(pass, bindings, geometry, { encoder })"},hi=t=>new TypeError(t),hu=t=>"beginComputePass"in t||zi.has(t),_u=t=>hi(`${t}() takes { encoder } only when it records into a ${zr[t]}.`);function mu(t,e,n){if("rhiPass"in e)return;const i="raw"in e?e.raw:e,r=n==="dispatch"?"compute-pass":"render-pass";return t.fromNative(r,i)===void 0?void 0:t.toNative(i)}function vu(t,e,n){const{verb:i}=n,r=Object(n.host),s=Object(r.encoder),a=s.encoder??s,o=r.encoder===void 0?void 0:t.toNative(a);if(o===void 0||!hu(o))throw hi(`${i}() into a ${zr[i]} needs the encoder that began the pass: write ${du[i]}.`);const c=Mo.get(e);if(c!==void 0&&c!==o)throw hi(`${i}() was given a different encoder for this ${zr[i]} than before: a pass belongs to one GPUCommandEncoder.`);if(Xr.has(o))throw hi(`${i}() was given a GPUCommandEncoder that was submitted already: record into a new encoder.`);return o}function yu(t,e,n,i){const r=mu(t,e,n.verb);if(r===void 0){if(n.host!==void 0)throw _u(n.verb);return{via:t.toNative(Object(e).encoder??e),record:i}}if(n.host===void 0&&kr.has(r))return{via:t.toNative(e),record:i};const s=vu(t,r,n);return{via:s,record:()=>{const o=i();return Mo.set(r,s),o}}}const gu=t=>({isTexture:e=>e instanceof Yn,isCanvas:e=>t.fromNative("canvas",e)!==void 0,formatOf:e=>e.format});class xu{constructor(e,n,i,r,s){this.rhiPass=e,this.raw=n,this.limit=i,this.size=r,this.passState={...s,blend:[0,0,0,0],blendDeclared:!1,stencilReference:0}}rhiPass;raw;limit;size;passState;draw(e,n,i){e.draw(this,n,i)}setViewport(e,n,i,r,s,a){const o=nf(e,n,i,r,s,a,this.limit);this.rhiPass.setViewport(...o.rect,o.minDepth,o.maxDepth)}setScissorRect(e,n,i,r){this.rhiPass.setScissorRect(...rf(e,n,i,r,this.size))}setBlendConstant(e){const n=sf(e);this.rhiPass.setBlendConstant(n),this.passState.blend=n,this.passState.blendDeclared=!1}setStencilReference(e){const n=nu(e);this.rhiPass.setStencilReference(n),this.passState.stencilReference=n}}class wu{constructor(e){this.rt=e,this.#e=e.rhi.createCommandEncoder(),this.#t=e.recordingOf(this.encoder),this.#t.scope=n=>this.scoped(n),zi.set(this.encoder,{owner:e,scope:this.#t.scope})}rt;#e;#t;#n=[];#i=!1;#r=!1;get encoder(){return this.rt.rhi.toNative(this.#e)}dispatch(e,n,i){this.scoped(()=>e.dispatch(this.#e,n,i))}scoped(e,n=!0){if(this.#i&&n)return e();const i=this.rt.rhi,r=this.#i;i.pushValidationScope(),this.#i=!0;try{return e()}finally{this.#i=r;const s=i.popValidationScope();s.catch(()=>{}),this.#n.push(s)}}pass(e,n){this.scoped(()=>{const i=this.rt.rhi,r=ru(e,gu(i));let s;const a=r.color.map(d=>{const p=Ys(i,d.target);return s??=p.size,{view:p.view,loadOp:d.load,storeOp:d.store,clearValue:d.clear}}),o=r.depth,c=o===void 0?void 0:Ys(i,o.target);s??=c?.size;const l=this.#e.beginRenderPass({colorAttachments:a,...o!==void 0&&c!==void 0?{depthStencilAttachment:au(c.view,o)}:{}}),f=this.rt.limits.maxTextureDimension2D??8192,u=new xu(l,i.toNative(l),f,s,{depthFormat:o?.format,depthReadOnly:o?.depth.readOnly??!1,stencilReadOnly:o?.stencil?.readOnly??!1});kr.add(u.raw);try{this.rt.recording(this.#t,()=>n(u))}finally{kr.delete(u.raw),l.end()}})}async submit(){if(this.#r)throw new TypeError("This frame was submitted already; make a new one with rt.frame().");this.#r=!0;const e=this.rt.recording(this.#t,()=>this.rt.takeConsole(this.#e)),n=this.scoped(()=>this.rt.rhi.submit([this.#e]),!1);zi.delete(this.encoder),Xr.add(this.encoder),this.#t.scope=void 0;let i;const r=new Promise(s=>i=s);this.rt.pool.release(e===void 0?n:Promise.allSettled([n,r]),this.#t.taken);try{const s=(await Promise.all(this.#n)).find(o=>o!==null);if(s!==void 0)throw this.rt.rhi.backend==="cpu"&&await n,new Error(`The frame did not validate: ${s}`);const a=e===void 0?[]:await e();return await n,{console:a}}finally{i()}}}function Ys(t,e){if(e instanceof Yn)return{view:e.view(),size:{width:e.width,height:e.height}};const n=t.fromNative("canvas",e);if(n!==void 0){const r=t.currentTexture(n);return{view:t.createView(r),size:{width:r.width,height:r.height}}}const i=t.fromNative("texture",e);return i!==void 0?{view:t.createView(i)}:{view:t.fromNative("view",e)}}const Sr={rgba8unorm:{n:4,e:"unorm8"},bgra8unorm:{n:4,e:"unorm8"},rgba8snorm:{n:4,e:"snorm8"},rgba8uint:{n:4,e:"uint8"},rgba8sint:{n:4,e:"sint8"},rgba16uint:{n:4,e:"uint16"},rgba16sint:{n:4,e:"sint16"},r32float:{n:1,e:"f32"},rg32float:{n:2,e:"f32"},rgba32float:{n:4,e:"f32"},r32uint:{n:1,e:"u32"},rg32uint:{n:2,e:"u32"},rgba32uint:{n:4,e:"u32"},r32sint:{n:1,e:"i32"},rg32sint:{n:2,e:"i32"},rgba32sint:{n:4,e:"i32"}},bu={unorm8:Uint8Array,snorm8:Int8Array,uint8:Uint8Array,sint8:Int8Array,uint16:Uint16Array,sint16:Int16Array,f32:Float32Array,u32:Uint32Array,i32:Int32Array},ku={unorm8:1,snorm8:1,uint8:1,sint8:1,uint16:2,sint16:2,f32:4,u32:4,i32:4};function Co(t){return Sr[t]!==void 0?void 0:`a ${t} texture is not supported yet on the CPU tier (Rule 11.7); the CPU tier holds ${Object.keys(Sr).join(", ")}`}let Jr=class Vo{format;width;height;texels;#e;#t;constructor(e,n,i,r){const s=Sr[i];if(s===void 0)throw new TypeError(Co(i));this.format=i,this.width=e,this.height=n,this.#e=s.n,this.#t=s.e,this.texels=new bu[s.e](r??new ArrayBuffer(e*n*s.n*ku[s.e]),0,e*n*s.n)}static fromImageData(e){const n=new Vo(e.width,e.height,"rgba8unorm");return n.texels.set(e.data),n}get texture(){return this}resize(){throw new TypeError("A CPU texture keeps its size; make a new one with device.texture().")}read(){const e=this.texels;return Promise.resolve(new Uint8Array(e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength)))}readFloats(){const e=this.#t;return e!=="f32"&&e!=="unorm8"&&e!=="snorm8"?Promise.reject(new TypeError(`readFloats() takes a float, unorm or snorm format; a ${this.format} texture holds integers, which read() gives as bytes.`)):Promise.resolve(Float32Array.from(this.texels,n=>Ks(e,n)))}destroy(){}load(e){const n=Math.min(Math.max(Math.trunc(e[0]),0),this.width-1),i=Math.min(Math.max(Math.trunc(e[1]),0),this.height-1),r=[0,0,0,1],s=(i*this.width+n)*this.#e;for(let a=0;a<this.#e;a++)r[this.#n(a)]=Ks(this.#t,this.texels[s+a]);return r}store(e,n){const i=Math.trunc(e[0]),r=Math.trunc(e[1]);if(!(i>=0&&r>=0&&i<this.width&&r<this.height))return;const s=(r*this.width+i)*this.#e;for(let a=0;a<this.#e;a++)this.texels[s+a]=Su(this.#t,n[this.#n(a)]??0)}#n(e){return this.format==="bgra8unorm"&&e!==3?2-e:e}};const Fo=Symbol.for("typeshade.cpuMemory"),Rh=t=>typeof t=="object"&&t!==null&&typeof t[Fo]=="function",zu=t=>t instanceof Jr;function Ks(t,e){return t==="unorm8"?e/255:t==="snorm8"?Math.max(e/127,-1):e}function Su(t,e){switch(t){case"unorm8":return Number.isNaN(e)?0:Math.round(Math.min(Math.max(e,0),1)*255);case"snorm8":return Number.isNaN(e)?0:Math.round(Math.min(Math.max(e,-1),1)*127);case"f32":return Math.fround(e);default:return Math.trunc(e)}}function $u(t,e){const n=e[0];if(zu(n)){if(t==="textureDimensions")return[n.width,n.height];if(t==="textureLoad"||t==="textureLoadU")return n.load(e[1]);if(t==="textureStore")return n.store(e[1],e[2]),0}}class Tu extends Yn{[Fo](){const{buffer:e}=this.handle.bytes,n=new Jr(this.width,this.height,this.format,e);return Promise.resolve({texture:n,flush:()=>Promise.resolve()})}}function Au(t,e,n){return t.backend==="cpu"?new Tu(t,e,n):new Yn(t,e,n)}const Io=64*1024*1024;class Do{constructor(e,n){this.budget=e,this.evict=n}budget;evict;#e=new Map;#t=new Map;#n=0;get bytes(){return this.#n}has(e){return this.#t.has(e)}put(e,n,i){if(i>this.budget){this.evict(n);return}const r=this.#e.get(e);r===void 0?this.#e.set(e,[n]):r.push(n),this.#t.set(n,{key:e,bytes:i}),this.#n+=i;for(const s of this.#t.keys()){if(this.#n<=this.budget)break;this.remove(s),this.evict(s)}}takeNewest(e){return this.#i(this.#e.get(e)?.at(-1))}takeOldest(e,n){return this.#i(this.#e.get(e)?.find(n))}remove(e){const n=this.#t.get(e);if(n===void 0)return;this.#t.delete(e),this.#n-=n.bytes;const i=this.#e.get(n.key);i.splice(i.lastIndexOf(e),1),i.length===0&&this.#e.delete(n.key)}drain(){const e=[...this.#t.keys()];return this.#e.clear(),this.#t.clear(),this.#n=0,e}#i(e){return e!==void 0&&this.remove(e),e}}class Eu{constructor(e){this.device=e}device;#e=new Do(Io,e=>this.device.destroyBuffer(e));#t=[];#n=new Set;#i=new Set;#r=new WeakMap;#s=!1;take(e,n){const i=Math.max(16,Math.ceil(e/16)*16),r=`${[...n].sort().join("|")}:${i}`,s=this.#e.takeNewest(r)??this.device.createBuffer({size:i,usage:n});if(this.#t.push([r,s,i]),!this.#r.has(this.#t)){const a=new WeakRef(this.#t);this.#r.set(this.#t,a),this.#i.add(a)}return s}within(e,n){const i=this.#t;this.#t=e;try{return n()}finally{this.#t=i}}release(e,n=this.#t){const i=this.#r.get(n);i!==void 0&&this.#i.delete(i),this.#r.delete(n);for(const a of this.#i)a.deref()===void 0&&this.#i.delete(a);const r=n.splice(0).reverse();this.#n.add(r);const s=()=>{if(this.#n.delete(r))for(const[a,o,c]of r)this.#s?this.device.destroyBuffer(o):this.#e.put(a,o,c)};e.then(s,s)}destroy(){for(const n of this.#e.drain())this.device.destroyBuffer(n);const e=[...this.#i].map(n=>n.deref()).filter(n=>n!==void 0);for(const n of[...e,...this.#n])for(const[,i]of n)this.device.destroyBuffer(i);for(const n of e)n.splice(0),this.#r.delete(n);this.#i.clear(),this.#n.clear(),this.#s=!0}}const Pu=1<<20;class Bo{constructor(e,n,i,r={}){this.rhi=e,this.pool=new Eu(e),this.info=Wr(e.backend==="cpu"?"cpu":"webgpu",e.native),this.limits=e.caps.limits,this.#e=typeof n.console=="function"?n.console:void 0,this.#t=n.consoleBytes??Pu,this.#o=i,this.#c=n.emit,this.#l=r}rhi;info;limits;pool;#e;#t;#n=[];#i=new WeakMap;#r=new Map;#s;#a=new Fc;#o;#c;#l;limitRemedy(e,n){return this.#o?this.#l[e]===n?"This adapter supports no more.":"Pass the program in createRuntime({ programs }), or raise the limit with createRuntime({ limits }).":"Request the limit in requestDevice({ requiredLimits }) for the device the runtime was given."}get tier(){return this.rhi.backend==="cpu"?"cpu":"webgpu"}get device(){return this.rhi.native??this.rhi}load(e,n={}){if(Kf(e),this.rhi.backend==="cpu"){if(_o(e)===void 0)throw new TypeError(Bc);return new js(this,e,!1)}for(const r of e.features)if(!this.rhi.caps.hasFeature(r))throw new TypeError(`The program needs the "${r}" feature, which this device lacks; request it, or pass the program in createRuntime({ programs }).`);const i=n.console??e.console!==void 0;if(i&&e.console===void 0&&e.variants?.console===void 0){if(this.#c===void 0||e.ir===void 0)throw new TypeError(this.#c===void 0?"load({ console: true }): this manifest carries no recorded variant; build it with packModule(m, { console: true }) or in vite dev, or pass the load-time emitter, createRuntime({ emit: repack }), with a manifest that carries its IR.":"load({ console: true }): this manifest carries no recorded variant and no IR to emit one from; build it with packModule(m, { ir: true }) or typeshade({ ir: true }).");e=this.#c(e,{console:!0})}return new js(this,e,i)}texture(e){return Au(this.rhi,e,this.#a.track)}sampler(e){return new Eo(this.rhi,e)}frame(){return new wu(this)}bindGroup(e,n,i){let r=this.#r.get(e);r===void 0&&this.#r.set(e,r=new Map);let s=r.get(n);return s===void 0&&(r.size>4096&&r.clear(),r.set(n,s=this.rhi.createBindGroup(e,i))),s}guardView(){if(this.#s===void 0){const e=this.rhi.createTexture({size:[1,1,1],format:"rgba8unorm",usage:["sampled","copy-dst"]});this.rhi.writeTexture(e,new Uint8Array([255,255,255,255]),4,1,1),this.#s={texture:e,view:this.rhi.createView(e)}}return this.#s.view}consoleBuffer(e,n){const i=this.#t,r=this.pool.take(i,["storage","copy-src","copy-dst"]);return this.rhi.writeBuffer(r,0,new Uint32Array(2)),this.#n.push({buffer:r,log:e,entry:n,size:i}),r}recording(e,n){const i=this.#n;this.#n=e.pending;try{return this.pool.within(e.taken,n)}finally{e.pending=this.#n,this.#n=i}}recordingOf(e){let n=this.#i.get(e);return n===void 0&&this.#i.set(e,n={taken:[],pending:[]}),n}recordingInto(e,n,i){const{via:r,record:s}=yu(this.rhi,e,i,n),a=()=>pu(this.#n,s),o=zi.get(r);if(o!==void 0&&o.owner!==this)return o.scope(a);if(!("beginComputePass"in r))return a();const c=this.recordingOf(r);return this.recording(c,()=>c.scope===void 0?a():c.scope(a))}takeConsole(e){const n=this.#n;if(this.#n=[],n.length===0)return;const i=n.map(r=>{const s=this.pool.take(r.size,["map-read","copy-dst"]);return e.copyBufferToBuffer(r.buffer,0,s,0,r.size),{...r,staging:s}});return qc(this.rhi,this.#e,i)}async submit(...e){if(e.length===0)throw new TypeError("submit() takes the GPUCommandEncoders to submit.");const n=e.map(f=>{const u=typeof f=="object"&&f!==null?this.rhi.fromNative("encoder",f):void 0;if(u===void 0)throw new TypeError("submit() takes the GPUCommandEncoders to submit.");return u}),i=e.map(f=>this.recordingOf(f));for(const f of e)Xr.add(f);const r=i[i.length-1];r.pending.unshift(...[this.#n,...i.slice(0,-1).map(f=>f.pending)].flatMap(f=>f.splice(0)));const s=this.recording(r,()=>this.takeConsole(n[n.length-1])),a=this.rhi.submit(n),o=s?.(),c=o===void 0?a:Promise.allSettled([a,o]);for(const f of i)this.pool.release(c,f.taken);this.pool.release(c);const l=o===void 0?[]:await o;return await a,{console:l}}destroy(){this.pool.destroy();for(const e of this.#a.live())e.destroy();this.#s!==void 0&&this.rhi.destroyTexture(this.#s.texture),this.#s=void 0,this.#r.clear(),this.#o&&this.rhi.destroy()}}function Xs(t){const e=t;return typeof e.getParameter=="function"&&typeof e.createTransformFeedback=="function"}const Nn=[];function Ou(t){const e={device:t,done:!1};return Nn.push(e),e}function Mu(t){if(t.done)return;t.done=!0;const e=Nn.lastIndexOf(t);e>=0&&Nn.splice(e,1)}function Ro(){return Nn[Nn.length-1]?.device}const er=16,Js=64*1024,Zs=256*1024*1024,tr=(t,e)=>Math.ceil(t/e)*e;function Qs(t,e,n){if(n)try{const i=ArrayBuffer,r=new i(t,{maxByteLength:Math.max(t,e)});if(r.resizable===!0)return r}catch{}return new ArrayBuffer(t)}class Cu{#e;#t=0;#n=[];#i;constructor(e=Js,n=!0){this.#i=n,this.#e=Qs(tr(Math.max(e,er),er),Zs,n)}get buffer(){return this.#e}get generation(){return this.#t}get used(){let e=0;for(const n of this.#n)e+=n.size;return e}get count(){return this.#n.length}allocate(e){const n=tr(e,er),i={offset:0,size:n,freed:!1};if(n===0)return i;let r=this.#r(n);if(r===void 0&&(this.#e.byteLength-this.used>=n&&this.#a(),r=this.#r(n)),r===void 0){const s=this.#s();this.#o(s+n),r={index:this.#n.length,offset:s}}return i.offset=r.offset,this.#n.splice(r.index,0,i),new Uint8Array(this.#e,i.offset,n).fill(0),i}free(e){if(e.freed||(e.freed=!0,e.size===0))return;const n=this.#n.indexOf(e);n>=0&&this.#n.splice(n,1)}#r(e){let n=0;for(let i=0;i<this.#n.length;i++){const r=this.#n[i];if(r.offset-n>=e)return{index:i,offset:n};n=r.offset+r.size}if(this.#e.byteLength-n>=e)return{index:this.#n.length,offset:n}}#s(){const e=this.#n[this.#n.length-1];return e===void 0?0:e.offset+e.size}#a(){const e=new Uint8Array(this.#e);let n=0;for(const i of this.#n)i.offset!==n&&(e.copyWithin(n,i.offset,i.offset+i.size),i.offset=n),n+=i.size;this.#t++}#o(e){const n=tr(Math.max(e,this.#e.byteLength*2),Js),i=this.#e;if(i.resizable===!0&&i.resize!==void 0&&n<=(i.maxByteLength??0)){i.resize(n);return}const r=Qs(n,Math.max(Zs,n*2),this.#i);new Uint8Array(r).set(new Uint8Array(this.#e)),this.#e=r,this.#t++}}let Vu;function Wo(){return Vu??=new Cu}const Kn=Object.freeze({label:"the default owner (array())",tiers:()=>Pf(),device:()=>Pl(),fp64Flavor:t=>Mf(t),subgroupFolds:t=>t!=null&&nl(t)!==null});function Wh(t){const e=t.gl?.();return e===void 0?vi():e}const $r=new WeakMap;function Go(t){return t.ownedBy??Kn}function Gh(t,e){const n=pt(t);if(n?.destroyed===!0)throw new TypeError("This Buffer was disposed; make a new one with array().");return n===void 0?$r.get(t):Go(n)}const Lo={of:()=>{}};function Fu(){return Lo.of()??Kn}function Lh(t,e,n,i=Kn){let r=n,s="this call";for(const[o,c]of e)if(c!==void 0){if(r===void 0)r=c,s=o;else if(r!==c)throw new TypeError(`${t}: ${o} belongs to ${c.label}, while ${s} belongs to ${r.label}. A call takes resources from one owner.`)}const a=r??i;return n===void 0&&a.assertCall?.(),a}function nr(t,e,n){if(n===void 0)return;const i=Go(n);if(i!==e)return new TypeError(`${t} is a Buffer of ${i.label}, and a call of ${e.label} takes the arrays of ${e.label} only. ${e===Kn?"Make the call inside that device’s fuse(), or make the array with array().":"Make the array with device.array(), or make the call outside device.fuse()."}`)}const Tr=16;class Uo{region;slot;name;remedy;stride;#e;#t=0;bytes;ahead;states=new Map;owner=Fu();constructor(e,n,i,r,s=0){this.region=e,this.slot={region:e,range:e.allocate(n)},this.name=i,this.remedy=r,this.bytes=n,this.stride=s,this.#e=new Float64Array(s>0?2*(Tr+1):2),this.markAll()}get range(){return this.slot.range}get dirty(){return this.#t>0}ranges(){const e=[];for(let n=0;n<this.#t;n++)e.push([this.#e[2*n],this.#e[2*n+1]]);return e}span(){return this.#t===0?void 0:{from:this.#e[0],to:this.#e[2*this.#t-1]}}markAll(){this.#e[0]=0,this.#e[1]=this.range.size,this.#t=1}clean(){this.#t=0}resize(e,n){const i=this.slot.range,r=this.region.allocate(e);n>0&&new Uint8Array(this.region.buffer).copyWithin(r.offset,i.offset,i.offset+n),this.region.free(i),this.slot.range=r,this.bytes=e,this.markAll()}current(e){if(this.ahead!==void 0)throw new TypeError(`${e}: a call wrote ${this.name}, and its values are on the device until \`await ${this.name}.read()\` brings them back; await it first.`)}error(){for(const e of this.states.values())if(e.error!==void 0)return e.error;return this.kept}kept;live(){if(this.range.freed)throw new TypeError(`${this.name} was disposed; its fields cannot be read or set. Make a new one with ${this.remedy}.`)}mark(e,n){const i=this.#e,r=this.stride;r>0&&(e=Math.floor(e/r)*r,n=Math.ceil(n/r)*r);let s=this.#t;if(s===0){i[0]=e,i[1]=n,this.#t=1;return}if(r===0){e<i[0]&&(i[0]=e),n>i[1]&&(i[1]=n);return}let a=0;for(;a<s&&i[2*a+1]<e;)a++;if(a===s||i[2*a]>n)i.copyWithin(2*a+2,2*a,2*s),i[2*a]=e,i[2*a+1]=n,s++;else{let o=a;for(;o+1<s&&i[2*(o+1)]<=n;)o++;e<i[2*a]&&(i[2*a]=e),i[2*a+1]=Math.max(i[2*o+1],n),o>a&&(i.copyWithin(2*a+2,2*o+2,2*s),s-=o-a)}s>Tr&&(i[1]=i[2*s-1],s=1),this.#t=s}}const yn=new WeakMap,No=typeof FinalizationRegistry=="function"?new FinalizationRegistry(({region:t,range:e})=>t.free(e)):void 0;function jo(t,e){yn.set(t,e),No?.register(t,e.slot,e)}function qo(t){t.range.freed||(t.region.free(t.range),No?.unregister(t))}function on(t,e,n,i,r=!1){switch(n.k){case"s":{const s=Mi(t,e,n.t);return r?n.b===1?s!==0:n.m!==void 0?n.m[s]:s:s}case"v":{const s=[];for(let a=0;a<n.n;a++){const o=yi(t,e,n,a);s.push(r&&n.b===1?o!==0:o)}return s}case"m":{const s=[];for(let a=0;a<n.c;a++)for(let o=0;o<n.r;o++)s.push(yi(t,e,n,a*n.r+o));return s}case"a":{const s=[];for(let a=0;a<(n.n??0);a++)s.push(on(t,e+a*n.st,n.e,void 0,r));return s}case"o":{const s=i===void 0?{}:Object.create(i);for(const[a,o,c]of n.f)s[a]=on(t,e+o,c,void 0,r);return s}}}class Iu extends Ci{layout;proto;length=0;captured=-1;handle;checking;pending=[];#e;constructor(e,n,i){super(void 0),this.layout=e,this.proto=n,this.#e=i}measure(){return this.checking??this.length}view(){if(this.checking===void 0)return this.host;const e=on(new DataView(new ArrayBuffer(this.layout.st)),0,this.layout.e,this.proto);return new Array(this.checking).fill(e)}failed(){this.#e.ahead===this&&(this.#e.ahead=void 0)}apply(e){const n=this.layout.st,i=this.layout.e;if("full"in e){const c=new DataView(e.full),l=[];for(let f=0;f<e.length;f++)l.push(on(c,f*n,i,this.proto));this.host=l,this.length=e.length,this.fresh="host";return}const r=this.gpu,s=r!==void 0&&this.fresh!=="host";if(s)for(const[c,l]of e.ranges)r.d.queue.writeBuffer(r.buffer,c,l.slice().buffer);if(this.fresh==="device"&&r!==void 0)return;const a=this.host;for(const[c,l]of e.ranges){const f=new DataView(l.buffer,l.byteOffset,l.byteLength);for(let u=0;u+n<=l.byteLength;u+=n)a[(c+u)/n]=on(f,u,i,this.proto)}const o=this.fresh==="both"&&s;this.fresh="host",o&&(this.fresh="both")}}function ea(t){const e=[...t].sort((i,r)=>i[0]-r[0]),n=[];for(const[i,r]of e){const s=n[n.length-1];s!==void 0&&i<=s[1]?s[1]=Math.max(s[1],r):n.push([i,r])}return n.length>Tr?[[n[0][0],n[n.length-1][1]]]:n}function Du(t,e,n){t.live();const i=t.region,r=t.range.offset,s=n*e.layout.st,a=t.ranges(),o=()=>{if(a.length>0)for(const l of t.states.values())l!==e&&(l.pending=ea([...l.pending,...a]));e.pending=[],t.clean()};if(e.captured!==n){e.captured=n;const l=new Uint8Array(i.buffer,r,s).slice().buffer;return o(),{full:l,length:n}}if(a.length===0&&e.pending.length===0)return;const c=ea([...e.pending,...a]).map(([l,f])=>[l,new Uint8Array(i.buffer,r+l,Math.max(0,Math.min(f,s)-l)).slice()]).filter(([,l])=>l.byteLength>0);return o(),{ranges:c}}const Bu=Symbol.for("typeshade.layout");function Ho(t,e){const n=typeof t=="function"&&typeof t.name=="string"&&t.name!==""?t.name:void 0,i=typeof t=="function"?t[Bu]:void 0;if(n===void 0||typeof i!="object"||i===null)throw new TypeError(`${e}: takes a class a shader module exports (an import of a .shade.ts), got ${typeof t=="function"?`the function ${n??"(anonymous)"}, which no shader module made`:re(t)}.`);const r=i;if(r.a===1)throw new TypeError(`${e}: ${n} is abstract, so it has no layout of its own; pass a class that extends it.`);return{...r,name:n}}const Yo={f32:Float32Array,f64:Float32Array,i32:Int32Array,u32:Uint32Array};function Ru(t,e,n,i){if(typeof e=="number"){if(t==="f32")return Math.fround(e);if(t==="f64"||Number.isInteger(e)&&(t==="i32"?e>=-2147483648&&e<=2147483647:e>=0&&e<=4294967295))return e}const r=i<0?n:`${n}[${i}]`;throw new TypeError(typeof e=="number"?`${r}: got ${e}, which is not a whole number in the ${t} range.`:`${r}: takes a number (${t}), got ${re(e)}.`)}class Wu{#e;#t;#n;#i;#r;#s;#a;#o;#c;#l=-1;constructor(e,n,i,r){this.#e=e,this.#t=n,this.#n=i,this.#i=r,this.#r=i.k==="s"?1:i.k==="v"?i.n:i.c*i.r,this.#s=i.k==="m"?"f32":i.t}#u(){const e=this.#e;e.live();const n=e.region;if(this.#a===void 0||this.#l!==n.generation||this.#o!==n.buffer||this.#c!==e.range){const i=this.#n,r=i.k==="s"?i.t==="f64"?2:1:i.k==="v"?i.t==="f64"?(i.lo??0)/4+i.n:i.n:i.c*i.cs/4-(i.cs/4-i.r);if(this.#t+4*r>e.bytes)throw this.#a=void 0,new TypeError(`${this.#i}: ${e.name} was resized, and this element is no longer in it. Take the accessor again with at().`);this.#a=new Yo[this.#s](n.buffer,e.range.offset+this.#t,r),this.#o=n.buffer,this.#c=e.range,this.#l=n.generation}return this.#a}#p(e){const n=this.#n;return n.k==="m"?Math.floor(e/n.r)*(n.cs/4)+e%n.r:e}#_(e,n){const i=this.#n,r=n<0?this.#i:`${this.#i}[${n}]`;if(i.k!=="m"&&i.b===1){if(typeof e!="boolean")throw new TypeError(`${r}: takes a boolean, got ${re(e)}.`);return e?1:0}if(i.k==="s"&&i.m!==void 0){const s=typeof e=="string"?i.m.indexOf(e):-1;if(s<0)throw new TypeError(`${r}: takes one of ${i.m.map(a=>`'${a}'`).join(", ")}, got ${re(e)}.`);return s}return Ru(this.#s,e,this.#i,n)}#h(e,n,i){if(this.#s==="f64"){const s=Math.fround(i),a=Math.fround(i-s),o=this.#n.k==="v"?n:2*n,c=this.#n.k==="v"?(this.#n.lo??0)/4+n:o+1;return Object.is(e[o],s)&&Object.is(e[c],a)?!1:(e[o]=s,e[c]=a,!0)}const r=this.#p(n);return Object.is(e[r],i)?!1:(e[r]=i,!0)}#f(e){this.#e.mark(this.#t,this.#t+e.byteLength)}set(){const e=this.#u();this.#e.current(`${this.#i}.set()`);const n=this.#r,i=arguments.length;let r=!1;if(i===1&&typeof arguments[0]=="object"&&arguments[0]!==null&&n>1){const s=arguments[0];if(s.length!==n)throw new TypeError(`${this.#i}.set(): takes ${n} numbers, got ${re(s)}${Array.isArray(s)?"":` of length ${String(s.length)}`}.`);for(let a=0;a<n;a++)this.#h(e,a,this.#_(s[a],a))&&(r=!0)}else if(i===n)for(let s=0;s<n;s++)this.#h(e,s,this.#_(arguments[s],n>1?s:-1))&&(r=!0);else throw new TypeError(n===1?`${this.#i}.set(): takes one number, got ${i} arguments.`:`${this.#i}.set(): takes ${n} numbers or one array of ${n}, got ${i} arguments.`);r&&this.#f(e)}get(){const e=this.#u();if(this.#e.current(`${this.#i}.get()`),this.#s==="f64"){if(this.#n.k==="s")return e[0]+e[1];const i=new Float64Array(this.#r),r=(this.#n.lo??0)/4;for(let s=0;s<i.length;s++)i[s]=e[s]+e[r+s];return i}const n=this.#n;return n.k!=="m"&&n.b===1?n.k==="s"?e[0]!==0:Array.from(e,i=>i!==0):n.k==="s"&&n.m!==void 0?n.m[e[0]]:n.k==="s"?e[0]:e}}class Gu{#e;#t;#n;#i;#r=[];length;constructor(e,n,i,r){this.#e=e,this.#t=n,this.#n=i,this.#i=r,this.length=i.n??0}at(e){if(this.#e.live(),!Number.isInteger(e)||e<0||e>=this.length)throw new RangeError(`${this.#i}.at(): takes a whole number from 0 to ${this.length-1}, got ${String(e)}.`);return this.#r[e]??=Ko(this.#e,this.#t+e*this.#n.st,this.#n.e,`${this.#i}[${e}]`)}set(e){this.#e.live(),this.#e.current(`${this.#i}.set()`);const n=e;if(typeof e!="object"||e===null||n.length!==this.length)throw new TypeError(`${this.#i}.set(): takes an array of ${this.length} values, got ${re(e)}.`);for(let i=0;i<this.length;i++)this.at(i).set(n[i])}get(){const e=this.#e;e.live(),e.current(`${this.#i}.get()`);const n=this.#n.e;if(n.k!=="s"&&n.k!=="v"||n.t==="f64")throw new TypeError(`${this.#i}.get(): this array has no one view; read each element with at(i).get().`);return new Yo[n.t](e.region.buffer,e.range.offset+this.#t,this.length*this.#n.st/4)}}const Ar=Symbol("field"),Zr=["set","constructor"],Lu=[...Zr,"needsUpdate","dispose"];class Qr{#e;#t;#n;#i;#r=new Map;constructor(e,n,i,r){this.#e=e,this.#t=n,this.#n=i,this.#i=r}[Ar](e){this.#e.live();let n=this.#r.get(e);if(n===void 0){const i=this.#n.f.find(([r])=>r===e);n=Ko(this.#e,this.#t+i[1],i[2],`${this.#i}.${e}`),this.#r.set(e,n)}return n}set(e){if(this.#e.live(),this.#e.current(`${this.#i}.set()`),typeof e!="object"||e===null||Array.isArray(e)||ArrayBuffer.isView(e))throw new TypeError(`${this.#i}.set(): takes an object of its fields, got ${re(e)}.`);const n=e;for(const i in n){if(!this.#n.f.some(([r])=>r===i))throw new TypeError(`${this.#i}.set(): ${JSON.stringify(i)} is not a field; the fields are ${this.#n.f.map(([r])=>r).join(", ")}.`);this[Ar](i).set(n[i])}}}const ta=new Map;function es(t,e,n,i){let r=ta.get(t);r===void 0&&ta.set(t,r=new WeakMap);let s=r.get(e);if(s===void 0){s=class extends t{};for(const[a]of e.f){if(n.includes(a))throw new TypeError(`${i}: the field ${JSON.stringify(a)} has the name of the accessor's own ${a==="constructor"?"property":"method"}, so a host cannot reach it; rename the field in the shader.`);Object.defineProperty(s.prototype,a,{get(){return this[Ar](a)},enumerable:!0})}r.set(e,s)}return s}function Ko(t,e,n,i){switch(n.k){case"a":if(n.n===null)throw new TypeError(`${i}: an array with no size has no field accessor.`);return new Gu(t,e,n,i);case"o":return new(es(Qr,n,Zr,i))(t,e,n,i);default:return new Wu(t,e,n,i)}}class Xo extends Qr{get needsUpdate(){const e=yn.get(this);return e.live(),e.dirty}set needsUpdate(e){const n=yn.get(this);n.live(),e?n.markAll():n.clean()}dispose(){qo(yn.get(this))}}class Vi{#e;#t;#n;#i;#r;#s;#a;constructor(e,n,i,r,s){this.#e=e,this.#t=n,this.#a=i,this.#i=r,this.#r=s.fixed,this.#s=s.unset,this.#n=es(Qr,n.e,Zr,e.name),jo(this,e)}get length(){return this.#a}#o(e){if(this.#e.live(),this.#s!==void 0){const n=this.#e.name;throw new TypeError(`${n}.${e}: ${n} is a storage array with no size that ${this.#s} exports, and its length is not set. Call ${n}.resize(n) or ${n}.set(data) first.`)}}#c(e,n){const i=this.#r;if(i!==void 0&&n!==i.length){const r=this.#e.name;throw new TypeError(`${r}.${e}: ${r} is a storage array of ${i.length} elements in ${i.module}, which states its size, so it cannot hold ${n}. Declare it storage<array<T>>, with no size, for a length the host sets.`)}}at(e){if(this.#o("at()"),!Number.isInteger(e)||e<0||e>=this.#a)throw new RangeError(`${this.#e.name}.at(): takes a whole number from 0 to ${this.#a-1}, got ${String(e)}.`);return new this.#n(this.#e,e*this.#t.st,this.#t.e,`${this.#e.name}[${e}]`)}read(){const e=this.#e;this.#o("read()");try{gr()}catch(n){return Promise.reject(n)}return Qe.submit(),e.states.size===0?Promise.resolve(this.#u(e.region.buffer,e.range.offset)):(async()=>{await Qe.idle(),gr();const n=e.error();if(n!==void 0)throw n;const i=e.ahead;if(i===void 0)return this.#u(e.region.buffer,e.range.offset);const r=await this.#l(i);return this.#u(r,0,i.length)})()}async#l(e){const n=this.#e;await e.fenced(),await e.sync(!0),n.live();const i=this.#t.st,r=e.length*i,s=new ArrayBuffer(Math.max(4,r));if(Zt(new DataView(s),0,{...this.#t,n:e.length},e.host,""),!n.dirty&&e.length===this.#a&&n.ahead===e){new Uint8Array(n.region.buffer,n.range.offset,r).set(new Uint8Array(s,0,r)),n.ahead=void 0;for(const a of n.states.values())a!==e&&(a.captured=-1)}return s}async forget(e){const n=this.#e,i=n.states.get(e);if(i!==void 0){if(n.ahead===i&&i.error===void 0&&!n.range.freed)try{await this.#l(i)}catch(r){n.kept=r,uf(r)}n.ahead===i&&(n.ahead=void 0),i.error!==void 0&&(n.kept??=i.error),n.states.delete(e),i.handle?.dispose()}}#u(e,n,i=this.#a){const r=new DataView(e,n,i*this.#t.st),s=[];for(let a=0;a<i;a++)s.push(on(r,a*this.#t.st,this.#t.e,this.#i,!0));return s}prepare(e,n){const i=this.#e;this.#o("a call");let r=i.states.get(n);r===void 0&&(r=new Iu(this.#t,this.#i,i),r.ownedBy=n,i.states.set(n,r)),r.handle??=bi(r);const s=i.error();if(s!==void 0)throw s;if(i.ahead!==void 0&&i.ahead!==r){const o=i.name;throw new TypeError(`${o}: a call on ${i.ahead.ownedBy?.label??"another device"} wrote ${o}, and its values are on that device until \`await ${o}.read()\` brings them back; await it first. A call on ${n.label} takes it after that read.`)}const a=this.#a;return r.checking=a,{handle:r.handle,layout:this.#t,name:i.name,done:()=>{r.checking=void 0},commit:()=>{const o=Du(i,r,a);return e&&(i.ahead=r),o===void 0?void 0:()=>r.apply(o)}}}resize(e){const n=this.#e;n.live(),n.current(`${n.name}.resize()`);const i=n.name;if(typeof e!="number"||!Number.isInteger(e)||e<0||e>4294967295)throw new TypeError(`${i}.resize(): takes a length that is a whole number from 0 to 4294967295, got ${re(e)}.`);this.#c("resize()",e),n.resize(e*this.#t.st,Math.min(e,this.#a)*this.#t.st),this.#a=e,this.#s=void 0,this.#p()}#p(){this.#e.kept=void 0;for(const e of this.#e.states.values())e.error=void 0,e.captured=-1}set(e){const n=this.#e;n.live(),n.current(`${n.name}.set()`);const i=n.name,r=e;if(typeof e!="object"||e===null||typeof r.length!="number"||!Number.isInteger(r.length)||r.length<0)throw new TypeError(`${i}.set(): takes an array of the elements' values, got ${re(e)}.`);const s=r.length;this.#c("set()",s);const a=n.slot.range,o=n.bytes,c=n.region.allocate(s*this.#t.st);n.slot.range=c,n.bytes=s*this.#t.st;try{const l=this.#t.e;for(let f=0;f<s;f++)new this.#n(n,f*this.#t.st,l,`${i}[${f}]`).set(r[f])}catch(l){throw n.slot.range=a,n.bytes=o,n.region.free(c),l}n.region.free(a),n.markAll(),this.#a=s,this.#s=void 0,this.#p()}get needsUpdate(){return this.#e.live(),this.#e.dirty}set needsUpdate(e){this.#e.live(),this.#e.current(`${this.#e.name}.needsUpdate`),e?this.#e.markAll():this.#e.clean()}dispose(){qo(this.#e);for(const e of this.#e.states.values())e.handle?.dispose()}}const Si=Symbol.dispose;if(typeof Si=="symbol")for(const t of[Xo,Vi])Object.defineProperty(t.prototype,Si,{value(){this.dispose()}});function Uu(t,e,n,i="uniform()",r){const s=Ho(e,i);if(s.u===void 0||s.u.k!=="o")throw new TypeError(`${i}: ${s.name} has no uniform layout a host can write: ${s.un??"it is no struct"}.`);const a=r,o=es(Xo,s.u,Lu,a),c=new Uo(t,s.u.sz,a,`uniform(${s.name})`),l=new o(c,0,s.u,a);return jo(l,c),Jo.set(l,s.u),c.markAll(),l}function Nu(t,e,n,i,r,s,a={}){const o=Ho(e,r);if(o.s===void 0||o.s.e.k!=="o")throw new TypeError(`${r}: ${o.name} has no storage layout a host can write: ${o.sn??"it is no struct"}.`);if(typeof n!="number"||!Number.isInteger(n)||n<0||n>4294967295)throw new TypeError(`${r}: takes a length that is a whole number from 0 to 4294967295, got ${re(n)}.`);const c=`Buffer<${o.name}>`,l=new Uo(t,n*o.s.st,c,`zeros(${o.name}, ${n})`,o.s.st),f=new Vi(l,o.s,n,e.prototype,a);if(i!==void 0){const u=i;for(let d=0;d<n;d++)f.at(d).set(u[d])}return l.markAll(),f}function ir(...t){const[e,n]=t;if(typeof e=="function"&&t.length===2){if(typeof n!="object"||n===null||typeof n.length!="number")throw new TypeError(`array(): takes an array of the elements' values, got ${re(n)}.`);return Nu(Wo(),e,n.length,n,"array()")}const i=Ro();return i!==void 0?i.arrayAs("array()",t):bo("array()",t)}function ju(t,e,n,i,r=Wo()){const s=`${t} of ${e}`,a=Uu(r,n,void 0,s,t),o=()=>{throw new TypeError(`${t}.dispose(): ${t} is a binding that ${e} exports, which lives as long as its module; it is not disposed.`)};return yn.get(a).owner=void 0,a instanceof Vi&&Zo.add(a),Object.defineProperty(a,"dispose",{value:o}),typeof Si=="symbol"&&Object.defineProperty(a,Si,{value:o}),a}function qu(t){if(typeof t!="object"||t===null)return;const e=yn.get(t);if(e===void 0)return;if(t instanceof Vi)return{kind:"buffer",name:e.name,owner:e.owner,prepare:(i,r)=>t.prepare(i,r)};const n=Jo.get(t);if(n!==void 0)return{kind:"uniform",name:e.name,owner:void 0,value:()=>(e.live(),on(new DataView(e.region.buffer,e.range.offset,n.sz),0,n))}}jr.push(t=>{const e=qu(t);return e===void 0?void 0:e.kind==="uniform"?"Uniform":"Buffer"});const Jo=new WeakMap,Zo=new Set;async function Hu(t){for(const e of Zo)await e.forget(t)}function Yu(t,e){return e===t.params.length?void 0:new TypeError(`${t.name}() takes ${t.params.length} argument${t.params.length===1?"":"s"}; got ${e}.`)}function Qo(t){if(typeof t!="object"||t===null||Array.isArray(t)||ArrayBuffer.isView(t))return;const e=Object.keys(t);if(!e.includes("array")||!e.includes("length")||!e.every(i=>i==="array"||i==="length"||i==="offset"))return;const n=t;return{array:n.array,length:n.length,offset:n.offset}}let Ku;const Xu=()=>Ku??=Ga(()=>import("./fuse-plan.js"),[]);function ec(t){if("e"in t){const e=[...t.states].map(([n,i])=>({s:i,writes:n.writes===!0}));return t.indirect!==void 0&&!e.some(n=>n.s===t.indirect)&&e.push({s:t.indirect,writes:!1}),e}return t.k.params.flatMap((e,n)=>{if(e.k!=="array")return[];const i=Qo(t.args[n]),r=pt(i?.array??t.args[n]),s=i===void 0?void 0:pt(i.length);return[...r===void 0?[]:[{s:r,writes:e.writes}],...s===void 0?[]:[{s,writes:!0}]]})}function Ju(t){const e=[],n=c=>{const l=e.indexOf(c);return l>=0?l:e.push(c)-1},i=t.map(c=>{const l=[],f=[];for(const{s:u,writes:d}of ec(c))(d?f:l).push(n(u));return"e"in c?{name:c.e.name,loops:[c.e.fn],reads:l,writes:f,...c.indirect!==void 0?{indirect:!0}:{}}:{name:c.k.name,loops:c.k.gpu?.loops.map(u=>u.entry)??[],reads:l,writes:f}}),r=new Map,s=[];i.forEach((c,l)=>{for(const[f,u]of[["read-after-write",c.reads],["write-after-write",c.writes]])for(const d of u){const p=r.get(d);p!==void 0&&s.push({from:p,to:l,resident:d,kind:f})}for(const f of c.writes)r.set(f,l)});const a=i.map((c,l)=>({calls:[l],fused:!1})),o=a.slice(1).map(c=>c.calls[0]);return{calls:i,residents:e,dependencies:s,groups:a,barriers:o}}const na=4294967295;class ia extends ln{constructor(e,n,i){super(n==="vec4f"?4*e:e,n==="vec4f"?"f32":n),this.owner=i,this.spelled=n}owner;phase="open";spelled;webgpuScratch={allocations:0,allocatedBytes:0,reuses:0,reusedBytes:0};outside(e){return new TypeError(this.phase==="done"?`${e} is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.`:`${e} is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.`)}#e(e){if(this.phase!=="running")throw this.outside(e)}measure(e,n){const i=`${e}(): parameter "${n.name}"`;if(this.#e(i),this.length===0)throw new TypeError(`${i} (${n.s}): got an empty array, which WebGPU cannot bind.`);const r=n.layout.e;if(this.spelled==="vec4f"){if(r.k!=="v"||r.n!==4||r.t!=="f32")throw new TypeError(`${i} (${n.s}): got a scratch array of vec4f, which only an array<vec4f> takes.`);return this.length/4}if(r.k!=="s"||r.t!==this.element)throw new TypeError(`${i} (${n.s}): got a scratch array of ${this.element} numbers, which only an array<${this.element}> takes.`);return this.length}async sync(){return this.#e("This array"),super.sync()}bufferFor(e,n,i,r){this.#e("This array");const s=this.gpu===void 0;s&&this.ownedBy?.scratchBuffer?.(this,e,n);const a=this.gpu;s&&a!==void 0&&(this.webgpuScratch.reuses++,this.webgpuScratch.reusedBytes+=a.size);const o=this.gpu?.buffer,c=super.bufferFor(e,n,i,r);return c!==o&&(this.webgpuScratch.allocations++,this.webgpuScratch.allocatedBytes+=this.gpu.size),c}release(){this.phase!=="done"&&(this.phase="done",this.ownedBy?.releaseScratch?.(this)!==!0&&(this.gpu!==void 0&&rn(this.gpu.d,this.gpu.buffer),this.gpu?.buffer.destroy()),this.gpu=void 0,this.host=void 0)}}const Zu=t=>{const e=r=>{throw new TypeError(`${r}: this is a scratch array, which the host never reads or writes. Make it with array() to use it after the scope.`)},n={length:t,read:()=>Promise.reject(new TypeError("read(): this is a scratch array, which the host never reads. Make it with array() to read it after the scope.")),set:()=>e("set()"),resize:()=>e("resize()"),at:()=>e("at()"),get needsUpdate(){return e("needsUpdate")},set needsUpdate(r){e("needsUpdate")},dispose:()=>{}},i=Symbol.dispose;return typeof i=="symbol"&&Object.defineProperty(n,i,{value:()=>{}}),n};function Uh(t){if(t.kind!=="kernel")throw new Error("fuse(): an entry call forms a group of its own (F8).");return t}const Nh=t=>t.kind==="kernel"?t.k.name:t.e.name;function ra(t){return ec(t).filter(e=>e.writes).map(e=>e.s)}const Qu=t=>typeof t=="object"&&t!==null&&typeof t.then=="function",tc="fuse(): the body is synchronous, and this one is not. A call made after an await runs outside the scope. Remove async, and await the promise that fuse() returns.";function nc(t){if(typeof t!="function")throw new TypeError(`fuse(): takes the body of the scope as a function; got ${re(t)}.`);if(Object.prototype.toString.call(t)==="[object AsyncFunction]")throw new TypeError(tc)}class sa{owner;#e=[];#t=[];#n;#i;#r;view;done;constructor(e){this.owner=e;const n=this.#e;this.view=Object.freeze({get recorded(){return n.length},scratch:(i,r="f32")=>this.#a(i,r)}),this.done=new Promise((i,r)=>{this.#r={resolve:i,reject:r}}),this.done.catch(()=>{})}kernel(e,n,i,r,s,a){const o=Yu(n,i);if(o!==void 0)throw o;Un(()=>this.#s(n,r,a));let c;const l=new Promise((f,u)=>{c={resolve:f,reject:u}});return l.catch(()=>{}),this.#e.push({kind:"kernel",cpu:e,k:n,argc:i,args:r,incoming:s,promise:l,settle:c}),l}#s(e,n,i){for(const[r,s]of e.params.entries()){const a=s.k==="array"?Qo(n[r]):void 0,o=a?.array??n[r];if(s.k==="array"&&(mn(pt(o),wi(s.layout),`${e.name}(): parameter "${s.name}"`,i),a!==void 0&&mn(pt(a.length),"u32",`${e.name}(): "${s.name}.length"`,i)),s.k==="array"&&s.writes&&pt(o)===void 0)throw new TypeError(`${e.name}(): parameter "${s.name}" is ${re(o)}, and a call inside fuse() writes only a Buffer. fuse() reads nothing back. Pass array(...), or call ${e.name}() outside fuse().`);const c=pt(o);if(c instanceof ia&&c.owner!==this)throw c.outside(`${e.name}(): parameter "${s.name}"`);if(s.k==="array"){const l=nr(`${e.name}(): parameter "${s.name}"`,this.owner,c);if(l!==void 0)throw l}if(a!==void 0){const l=nr(`${e.name}(): "${s.name}.length"`,this.owner,pt(a.length));if(l!==void 0)throw l}}}entry(e,n,i,r,s,a,o,c){const l=a,f=l.residentsOf(n,i,r),u=l.indirectOf(n,s);for(const[m,x]of[...[...f].map(([S,v])=>[`binding "${S.name}"`,v]),['"workgroups.indirect"',u]]){const S=nr(`${n.name}(): ${m}`,this.owner,x);if(S!==void 0)throw S}if(typeof r=="object"&&r!==null&&!Array.isArray(r))for(const m of n.bindings){if(!Lr(m)||oo(m)||!Object.hasOwn(r,m.name))continue;const x=r[m.name];if(!f.has(m)){if(zl(m))throw new TypeError(`${n.name}(): binding "${m.name}" is ${re(x)}, and a call inside fuse() takes a storage array with no size only as a Buffer. Pass array(...), or call ${n.name}() outside fuse().`);if(m.writes)throw new TypeError(`${n.name}(): binding "${m.name}" is ${re(x)}, and a call inside fuse() writes only a Buffer. fuse() reads nothing back. Pass array(...), or call ${n.name}() outside fuse().`)}}Un(()=>{for(const[m,x]of f)mn(x,wi(m.layout),`${n.name}(): binding "${m.name}"`,c);mn(u,"u32",`${n.name}(): "workgroups.indirect"`,c)});let d;const p=new Promise((m,x)=>{d={resolve:m,reject:x}});return p.catch(()=>{}),this.#e.push({kind:"entry",cpu:e,e:n,argc:i,bindings:r,workgroups:s,incoming:o,states:f,indirect:u,host:l,promise:p,settle:d}),p}refuse(e,n){throw new TypeError(`${e}: ${n} cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`)}#a(e,n){if(mt.active!==this)throw new TypeError("scratch(): the body of this fuse() scope has returned. Make a scratch array while the body runs, and use it there.");if(typeof e!="number"||!Number.isInteger(e)||e<0||e>na)throw new TypeError(`scratch(): takes a length that is a whole number from 0 to ${na}; got ${re(e)}.`);if(typeof n!="string"||!(Object.hasOwn(an,n)||n==="vec4f"))throw new TypeError(`scratch(): the element is 'f32', 'i32', 'u32' or 'vec4f'; got ${re(n)}.`);const i=new ia(e,n,this);n==="vec4f"&&(i.components=4),i.ownedBy=this.owner,this.#t.push(i);const r=Zu(e);return _f(r,i),r}join(e){return nc(e),this.#o(e(this.view)),this.done}#o(e){if(Qu(e)&&!(e===this.done||this.#e.some(n=>n.promise===e)))throw Promise.resolve(e).catch(()=>{}),new TypeError(tc)}run(e){mt.active=this;try{this.#o(e(this.view)),this.#i=Ju(this.#e);for(const i of this.#e)for(const r of ra(i))r.markWritten()}catch(i){this.#n={error:i}}finally{mt.active=void 0}const n=this.#n;if(n!==void 0){for(const i of this.#e)i.settle.reject(n.error);for(const i of this.#t)i.release();this.#r.reject(n.error);return}Qe.run(async()=>{let i;try{i=await Xu()}catch(r){for(const s of this.#e){for(const a of ra(s))a.error=r,a.ahead=!1;s.settle.reject(r)}for(const s of this.#t)s.release();throw r}return i.runPlan(this.#e,this.#i,this.#t,this.owner)}).then(this.#r.resolve,this.#r.reject)}}function aa(t,e=Kn){const n=mt.active;if(n instanceof sa)return n.join(t);try{nc(t)}catch(r){return Promise.reject(r)}const i=new sa(e);return i.run(t),i.done}function ic(t,e,n){if(typeof n!="string"||n==="")throw new TypeError(`${t}: ${e} takes a non-empty string that names the kernel loop.`)}function ep(t,e){if(e===void 0)return;if(typeof e!="object"||e===null)throw new TypeError(`${t}: the second argument takes an object, { chunk: { key, units } }.`);const n=e.chunk;if(n===void 0)return;if(typeof n!="object"||n===null)throw new TypeError(`${t}: chunk takes an object, { key, units }.`);const{key:i,units:r}=n;if(ic(t,"chunk.key",i),typeof r!="number"||!Number.isSafeInteger(r)||r<1)throw new TypeError(`${t}: chunk.units takes a whole number of 1 or more.`);return{key:i,units:r}}const oa=new WeakSet;class tp{constructor(e,n,i){this.label=e,this.make=n,this.refuse=i}label;make;refuse;#e;#t=!1;#n=new Set;get runtime(){return this.#e??=this.make()}#i(e){if(this.#t)throw new TypeError(`${this.label}.${e}: this Device was disposed. Make a new one with createDevice().`);return this.refuse?.(`${this.label}.${e}`),this.runtime}load(e,n){const i=this.#i("load()").load(e,n);return this.#a(i,["compute","render"],"a Program",r=>this.#a(r,["dispatch","draw"],"a pipeline")),i}texture(e){return this.#i("texture()").texture(e)}sampler(e){return this.#i("sampler()").sampler(e)}frame(){const e=this.#i("frame()").frame(),n=e.submit.bind(e);return this.#a(e,["dispatch","pass"],"a Frame"),e.submit=()=>this.#r(n,"a Frame"),e}submit(...e){try{const n=this.#i("submit()");return this.#r(()=>n.submit(...e),"submit()")}catch(n){return Promise.reject(n)}}#r(e,n){if(this.#t)return Promise.reject(this.#s(n));const i=e();this.#n.add(i);const r=()=>{this.#n.delete(i)};return i.then(r,r),i}#s(e){return new TypeError(`${this.label}: ${e} was made by a Device that was disposed. Make a new one with createDevice().`)}#a(e,n,i,r){if(oa.has(e))return;oa.add(e);const s=e;for(const a of n.filter(o=>typeof s[o]=="function")){const o=s[a].bind(e);s[a]=(...c)=>{if(this.#t)throw this.#s(i);const l=o(...c);return r!==void 0&&l instanceof Promise?l.then(f=>(r(f),f)):l}}}close(){this.#t=!0}async release(){await Promise.allSettled([...this.#n]),this.#e?.destroy()}}function ca(t){if(t instanceof Float32Array)return"f32";if(t instanceof Int32Array)return"i32";if(t instanceof Uint32Array)return"u32";if(t instanceof Float64Array)return"f64"}const la={f32:4,i32:4,u32:4,f64:8};function np(t,e,n,i){const r=e.state;So(r);const s=an[n](i);r.next=s,Qe.whenIdle(()=>{r.next===s&&(r.next=void 0),r.error=void 0;const a=an[n](i),o=t;if(r.gpu!==void 0&&o!==null&&r.gpu.d===o){r.host=a,r.fresh="device",r.clearPending=!0,Jt.set(r.gpu.buffer,r);return}r.assign(a)})}const ts={rgba8unorm:{bytes:4,channels:[0,1,2,3],store:"unorm8"},bgra8unorm:{bytes:4,channels:[2,1,0,3],store:"unorm8"},rg8unorm:{bytes:2,channels:[0,1],store:"unorm8"},r8unorm:{bytes:1,channels:[0],store:"unorm8"},rgba8uint:{bytes:4,channels:[0,1,2,3],store:"u8"},r32float:{bytes:4,channels:[0],store:"f32"},rg32float:{bytes:8,channels:[0,1],store:"f32"},rgba32float:{bytes:16,channels:[0,1,2,3],store:"f32"},r32uint:{bytes:4,channels:[0],store:"u32"},rgba32uint:{bytes:16,channels:[0,1,2,3],store:"u32"},r32sint:{bytes:4,channels:[0],store:"i32"},rgba32sint:{bytes:16,channels:[0,1,2,3],store:"i32"},rgba16float:{bytes:8,channels:[],store:"opaque"},depth16unorm:{bytes:4,channels:[],store:"depth"},depth24plus:{bytes:4,channels:[],store:"depth"},depth32float:{bytes:4,channels:[],store:"depth"},"depth24plus-stencil8":{bytes:4,channels:[],store:"depth"},"depth32float-stencil8":{bytes:4,channels:[],store:"depth"}};class fa{constructor(e,n){this.size=e,this.usage=n,this.bytes=new Uint8Array(e)}size;usage;__rhi="buffer";bytes;destroyed=!1}class rr{constructor(e,n,i,r,s){this.width=e,this.height=n,this.layers=i,this.format=r,this.canvas=s;const a=ts[r];if(a===void 0)throw new TypeError(`Texture format "${r}" is not supported yet on the CPU tier.`);this.kind=a,this.bytes=new Uint8Array(e*n*i*a.bytes)}width;height;layers;format;canvas;__rhi="texture";bytes;kind;destroyed=!1}const ip=t=>{const e=t;return typeof e.putImageData=="function"&&typeof e.createImageData=="function"&&typeof e.canvas=="object"};class sr{constructor(e){this.context=e}context;__rhi="canvas";texture}function rp(t){const e=t.texture;if(e===void 0)return;const n=t.context.createImageData(e.width,e.height);n.data.set(e.bytes),t.context.putImageData(n,0,0)}class ua{constructor(e){this.texture=e}texture;__rhi="view"}class pa{constructor(e){this.desc=e}desc;__rhi="sampler"}class sp{constructor(e){this.program=e}program;__rhi="module"}class ap{constructor(e){this.entries=e}entries;__rhi="bindlayout"}class op{constructor(e,n){this.layout=e,this.entries=n}layout;entries;__rhi="bindgroup"}function Er(t,e){if(t.kind==="field")return e(t.field);const n={};for(const i of t.fields)n[i.name]=e(i);return n}function da(t,e){if(t.kind==="field")return[[t.field,e]];const n=e;return t.fields.map(i=>[i,n[i.name]])}function ar(t,e,n,i){const r=t.program,s=r.entries[e];if(s===void 0||s.stage!==n)throw new TypeError(`The CPU program has no ${n} entry "${e}".`);if(s.noCpu!==void 0)throw new TypeError(`The CPU tier does not run "${e}" yet: ${s.noCpu}.`);if(r.code.F[s.fn]===void 0)throw new TypeError(`The CPU program has no code for "${e}".`);let a=r.code;if(i!==void 0&&Object.keys(i).length>0){if(a.specialize===void 0)throw new TypeError(`The CPU program of "${e}" declares no override, and the pipeline sets ${Object.keys(i).join(", ")}.`);a=a.specialize(i)}return{program:r,code:a,entry:s,name:e}}class cp{constructor(e,n){this.stage=e,this.layouts=n}stage;layouts;__rhi="computepipeline"}class lp{constructor(e,n,i){this.vertex=e,this.fragment=n,this.desc=i}vertex;fragment;desc;__rhi="pipeline"}const fp=[t=>t[2],t=>t[3]-t[2],t=>t[3]-1e-7];function up(t,e,n,i){const r=t.p.map((o,c)=>o+n*(e.p[c]-o)),s=n*e.p[3]/r[3],a=t.v.slice();for(const o of i){const c=o.interpolation==="linear"?s:n;for(let l=o.offset;l<o.offset+o.width;l++)a[l]=t.v[l]+c*(e.v[l]-t.v[l])}return{p:r,v:a}}function pp(t,e){let n=t;for(const i of fp){if(n.length===0)break;const r=n;n=[];for(let s=0;s<r.length;s++){const a=r[s],o=r[(s+1)%r.length],c=i(a.p),l=i(o.p);c>=0&&n.push(a),c>=0!=l>=0&&n.push(up(a,o,c/(c-l),e))}}return n}function dp(t,e){const[n,i,r,s]=t.p,a=e.viewport;return{x:a.x+(n/s+1)/2*a.width,y:a.y+(1-i/s)/2*a.height,z:a.minDepth+r/s*(a.maxDepth-a.minDepth),rw:1/s,v:t.v}}const rc=(t,e,n)=>(e.x-t.x)*(n.y-t.y)-(n.x-t.x)*(e.y-t.y),or=(t,e,n,i)=>(e.x-t.x)*(i-t.y)-(e.y-t.y)*(n-t.x);function cr(t,e,n){if(t.y===e.y)return n.y>t.y;const[i,r]=t.y<e.y?[t,e]:[e,t];return(r.x-i.x)*(n.y-i.y)-(r.y-i.y)*(n.x-i.x)<0}function hp(t){const e=t.viewport,n=t.scissor,i=Math.max(0,n.x,Math.ceil(e.x-.5)),r=Math.max(0,n.y,Math.ceil(e.y-.5)),s=Math.min(t.width,n.x+n.width,Math.ceil(e.x+e.width-.5)),a=Math.min(t.height,n.y+n.height,Math.ceil(e.y+e.height-.5));return{x0:i,y0:r,x1:s,y1:a}}function _p(t,e,n,i,r,s,a,o){const c=rc(t,e,n);if(c===0||!Number.isFinite(c))return;const l=c>0?1:-1,f=[cr(e,n,t),cr(n,t,e),cr(t,e,n)],u=hp(a),d=Math.max(u.x0,Math.floor(Math.min(t.x,e.x,n.x)-.5)),p=Math.min(u.x1,Math.ceil(Math.max(t.x,e.x,n.x)+.5)),m=Math.max(u.y0,Math.floor(Math.min(t.y,e.y,n.y)-.5)),x=Math.min(u.y1,Math.ceil(Math.max(t.y,e.y,n.y)+.5)),S=t.v.length;for(let v=m;v<x;v++){const T=v+.5;for(let w=d;w<p;w++){const F=w+.5,E=l*or(e,n,F,T),B=l*or(n,t,F,T),me=l*or(t,e,F,T);if(E<0||B<0||me<0||E===0&&!f[0]||B===0&&!f[1]||me===0&&!f[2])continue;const J=l*E/c,j=l*B/c,he=1-J-j,ve=J*t.rw+j*e.rw+he*n.rw,Se=J*t.rw/ve,Ce=j*e.rw/ve,Ge=1-Se-Ce,Fe=new Array(S);for(const $e of s)for(let N=$e.offset;N<$e.offset+$e.width;N++)Fe[N]=$e.interpolation==="flat"?i[N]:$e.interpolation==="linear"?J*t.v[N]+j*e.v[N]+he*n.v[N]:Se*t.v[N]+Ce*e.v[N]+Ge*n.v[N];o({x:w,y:v,position:[F,T,J*t.z+j*e.z+he*n.z,ve],frontFacing:r,values:Fe})}}}function mp(t,e,n,i,r,s){const a=pp([t,e,n].map(u=>({p:u.position,v:u.values})),i);if(a.length<3)return;const o=a.map(u=>dp(u,r));let c=0;for(let u=1;u+1<o.length&&c===0;u++)c=rc(o[0],o[u],o[u+1]);if(c===0||!Number.isFinite(c))return;const f=c<0===(r.frontFace==="ccw");if(!(r.cullMode==="back"&&!f)&&!(r.cullMode==="front"&&f))for(let u=1;u+1<o.length;u++)_p(o[0],o[u],o[u+1],t.values,f,i,r,s)}function ha(t,e,n,i=4){switch(n){case"f32":return t.getFloat32(e,!0);case"i32":return t.getInt32(e,!0);case"u32":return t.getUint32(e,!0);default:return t.getFloat32(e,!0)+t.getFloat32(e+i,!0)}}function _a(t,e,n,i,r=4){switch(n){case"f32":t.setFloat32(e,i,!0);return;case"i32":t.setInt32(e,i|0,!0);return;case"u32":t.setUint32(e,i>>>0,!0);return;default:{const s=Math.fround(i);t.setFloat32(e,s,!0),t.setFloat32(e+r,Math.fround(i-s),!0)}}}function Pr(t,e,n,i){switch(n.kind){case"scalar":return ha(t,e,n.type);case"vector":{const r=[];for(let s=0;s<n.size;s++)r.push(ha(t,e+4*s,n.type,n.lo??4*n.size));return r}case"matrix":{const r=[];for(let s=0;s<n.columns;s++)for(let a=0;a<n.rows;a++)r.push(t.getFloat32(e+s*n.columnStride+4*a,!0));return r}case"array":{const r=n.length??Math.max(0,Math.floor((i-e)/n.stride)),s=[];for(let a=0;a<r;a++)s.push(Pr(t,e+a*n.stride,n.element,i));return s}case"struct":{const r={};for(const s of n.fields)r[s.name]=Pr(t,e+s.offset,s.layout,i);return r}}}function Or(t,e,n,i,r){switch(n.kind){case"scalar":_a(t,e,n.type,i);return;case"vector":{const s=i;for(let a=0;a<n.size;a++)_a(t,e+4*a,n.type,s[a],n.lo??4*n.size);return}case"matrix":{const s=i;for(let a=0;a<n.columns;a++)for(let o=0;o<n.rows;o++)t.setFloat32(e+a*n.columnStride+4*o,s[a*n.rows+o],!0);return}case"array":{const s=i;for(let a=0;a<s.length;a++){const o=e+a*n.stride;if(n.length===null&&o+n.stride>r)break;Or(t,o,n.element,s[a],r)}return}case"struct":{const s=i;for(const a of n.fields)Or(t,e+a.offset,a.layout,s[a.name],r);return}}}function sc(t){const e=new Map;for(const[n,i]of t)for(const r of i.entries){const s=r.resource;if(!("buffer"in s))continue;const a=i.layout.entries.find(l=>l.binding===r.binding),o=a!==void 0&&"buffer"in a&&a.buffer.type==="storage",c=s.buffer;e.set(`${n}:${r.binding}`,{buffer:c,size:Math.min(s.size??c.size,c.size),writable:o})}return e}const ac=new WeakMap;function oc(t,e){const n=[],i=new Set;for(const r of t)if(!i.has(r.code)){i.add(r.code);for(const s of r.program.bindings){const a=e.get(`${s.group}:${s.binding}`);if(a===void 0||s.layout===void 0)continue;const o=ac.get(a.buffer);r.code.$.bindings[s.name]=o!==void 0?o.value:Pr(new DataView(a.buffer.bytes.buffer,0,a.size),0,s.layout,a.size),a.writable&&s.kind==="storage"&&n.push({binding:s,code:r.code,buffer:a.buffer,size:a.size})}}return n}function cc(t){for(const{binding:e,code:n,buffer:i,size:r}of t){const s=ac.get(i);if(s!==void 0){s.value=n.$.bindings[e.name];continue}Or(new DataView(i.bytes.buffer,0,r),0,e.layout,n.$.bindings[e.name],r)}}function vp(t){const e=/^(float|uint|sint|unorm|snorm)(8|16|32)(?:x([234]))?$/.exec(t);if(e===null||e[1]==="float"&&e[2]==="8")throw new TypeError(`Vertex format "${t}" is not supported yet on the CPU tier.`);return{kind:e[1],bits:Number(e[2]),n:e[3]===void 0?1:Number(e[3])}}function yp(t){const e=t>>10&31,n=t&1023,i=t&32768?-1:1;return e===0?i*n*2**-24:e===31?n===0?i*(1/0):NaN:i*(1+n/1024)*2**(e-15)}function gp(t,e,n){switch(n.bits){case 32:return n.kind==="float"?t.getFloat32(e,!0):n.kind==="sint"?t.getInt32(e,!0):t.getUint32(e,!0);case 16:{if(n.kind==="float")return yp(t.getUint16(e,!0));const i=n.kind==="sint"||n.kind==="snorm"?t.getInt16(e,!0):t.getUint16(e,!0);return n.kind==="unorm"?i/65535:n.kind==="snorm"?Math.max(-1,i/32767):i}case 8:{const i=n.kind==="sint"||n.kind==="snorm"?t.getInt8(e):t.getUint8(e);return n.kind==="unorm"?i/255:n.kind==="snorm"?Math.max(-1,i/127):i}}}function xp(t,e,n,i){const r=e[t.slot];if(r===void 0)throw new TypeError(`The draw reads vertex buffer slot ${t.slot}, which no buffer is set to.`);const s=new DataView(r.bytes.buffer),a=n*t.stride+t.offset,o=t.format.bits/8*t.format.n;if(a+o>r.size)throw new TypeError(`The draw reads vertex ${n} of slot ${t.slot} at byte ${a}, past the buffer's ${r.size} bytes.`);const c=[];for(let l=0;l<i;l++){const f=l<t.format.n?gp(s,a+l*t.format.bits/8,t.format):l===3?1:0;c.push(t.format.kind==="float"||t.format.kind==="unorm"||t.format.kind==="snorm"?Math.fround(f):f)}return i===1?c[0]:c}const wp=t=>Number.isNaN(t)?0:Math.round(Math.min(1,Math.max(0,t))*255);function lc(t,e,n,i=15){const r=t.kind,s=e*r.bytes,a=new DataView(t.bytes.buffer);r.channels.forEach((o,c)=>{if((i&1<<o)===0)return;const l=n[o]??(o===3?1:0);switch(r.store){case"unorm8":t.bytes[s+c]=wp(l);return;case"u8":t.bytes[s+c]=l&255;return;case"f32":a.setFloat32(s+4*c,l,!0);return;case"u32":a.setUint32(s+4*c,l>>>0,!0);return;case"i32":a.setInt32(s+4*c,l|0,!0);return}})}function bp(t,e){if(t.kind.store==="opaque")throw new TypeError(`A "${t.format}" target clear is not supported yet on the CPU tier.`);const n=t.width*t.height;for(let i=0;i<n;i++)lc(t,i,e)}function kp(t,e){new Float32Array(t.bytes.buffer,0,t.width*t.height).fill(e)}function Mr(t,e,n){const i=t.code.F;return i.$initPrivates?.(),t.code.$.invocation=n,i[t.entry.fn](...e)}const zp=t=>t===void 0?t:JSON.parse(JSON.stringify(t));function ma(t,e,n){const i=t.stage,r=oc([i],sc(e)),[s,a,o]=i.entry.workgroupSize??[1,1,1];try{for(let c=0;c<n[2];c++)for(let l=0;l<n[1];l++)for(let f=0;f<n[0];f++){for(const[u,d]of Object.entries(i.program.workgroupZero))i.code.$.vars[u]=zp(d);for(let u=0;u<o;u++)for(let d=0;d<a;d++)for(let p=0;p<s;p++){const m=[f*s+p,l*a+d,c*o+u],x=S=>{switch(S){case"global_invocation_id":return[...m];case"local_invocation_id":return[p,d,u];case"local_invocation_index":return u*a*s+d*s+p;case"workgroup_id":return[f,l,c];case"num_workgroups":return[...n];default:return 0}};Mr(i,i.entry.params.map(S=>Er(S,v=>x(v.builtin))),m)}}}finally{i.code.$.invocation=void 0}cc(r)}function Sp(t){const e=t.vertex.entry.out;if(e===void 0)return[];const i=(e.kind==="field"?[e.field]:e.fields).filter(s=>s.location!==void 0).sort((s,a)=>s.location-a.location);let r=0;return i.map(s=>{const a=s.width??4,o=(s.interpolate??"perspective").split(/[\s,]+/)[0],c=s.integer===!0||o==="flat"?"flat":o==="linear"?"linear":"perspective",l={location:s.location,varying:{offset:r,width:a,interpolation:c},integer:s.integer===!0};return r+=a,l})}function va(t,e,n,i){const r=t.pipeline;if(r===void 0)throw new TypeError("The draw has no pipeline: call setPipeline first.");const s=r.vertex,a=r.fragment,c=oc(a===void 0?[s]:[s,a],sc(t.groups)),l=new Map;r.desc.vertex.buffers.forEach((v,T)=>{for(const w of v.attributes)l.set(w.shaderLocation,{slot:T,stride:v.arrayStride,offset:w.offset,format:vp(w.format)})});const f=Sp(r),u=f.map(v=>v.varying),d={width:t.width,height:t.height,viewport:t.viewport,scissor:t.scissor,cullMode:r.desc.primitive.cullMode,frontFace:r.desc.primitive.frontFace},p=r.desc.fragment?.targets??[],m=new Map(f.map(v=>[v.location,v])),x=(v,T)=>{const w=s.entry.params.map(J=>Er(J,j=>{if(j.builtin==="vertex_index")return v;if(j.builtin==="instance_index")return T;if(j.location!==void 0){const he=l.get(j.location);if(he===void 0)throw new TypeError(`The vertex entry "${s.name}" reads location ${j.location}, which the pipeline's vertex buffers do not hold.`);return xp(he,t.vertexBuffers,v,j.width??4)}return 0})),F=Mr(s,w);let E;const B=[],me=s.entry.out;if(me!==void 0)for(const[J,j]of da(me,F)){if(J.builtin==="position"&&(E=j),J.location===void 0)continue;const he=m.get(J.location).varying,ve=typeof j=="number"?[j]:j;for(let Se=0;Se<he.width;Se++)B[he.offset+Se]=ve[Se]??0}if(E===void 0)throw new TypeError(`The vertex entry "${s.name}" writes no position.`);return{position:E,values:B}},S=(v,T,w,F,E)=>{if(a===void 0)return;const B=a.entry.params.map(J=>Er(J,j=>{switch(j.builtin){case"position":return w.map(Math.fround);case"front_facing":return F;case"sample_index":return 0;case"sample_mask":return 1}if(j.location===void 0)return 0;const he=m.get(j.location);if(he===void 0)throw new TypeError(`The fragment entry "${a.name}" reads location ${j.location}, which the vertex entry "${s.name}" does not write.`);const ve=E.slice(he.varying.offset,he.varying.offset+he.varying.width),Se=he.integer?ve:ve.map(Math.fround);return he.varying.width===1?Se[0]:Se})),me=Mr(a,B,[v,T,0]);if(!(me===void 0||a.entry.out===void 0))for(const[J,j]of da(a.entry.out,me)){if(J.builtin!==void 0)continue;const he=J.location??0,ve=t.targets[he];ve!==void 0&&lc(ve,T*ve.width+v,typeof j=="number"?[j]:j,p[he]?.writeMask)}};for(let v=0;v<i;v++){const T=new Map,w=F=>{const E=e(F);let B=T.get(E);return B===void 0&&T.set(E,B=x(E,v)),B};for(let F=0;F+2<n;F+=3)mp(w(F),w(F+1),w(F+2),u,d,E=>S(E.x,E.y,E.position,E.frontFacing,E.values))}s.code.$.invocation=void 0,a!==void 0&&(a.code.$.invocation=void 0),cc(c)}class fc{constructor(e){this.commands=e}commands;#e;#t=new Map;setPipeline(e){this.commands.push(()=>this.#e=e)}setBindGroup(e,n){this.commands.push(()=>this.#t.set(e,n))}dispatchWorkgroups(e,n=1,i=1){this.commands.push(()=>{if(this.#e===void 0)throw new TypeError("The dispatch has no pipeline: call setPipeline first.");ma(this.#e,new Map(this.#t),[e,n,i])})}dispatchWorkgroupsIndirect(e,n){this.commands.push(()=>{if(this.#e===void 0)throw new TypeError("The dispatch has no pipeline: call setPipeline first.");const i=e;if(n%4!==0||n+12>i.size)throw new TypeError(`dispatchWorkgroupsIndirect: three counts from byte ${n} do not fit a buffer of ${i.size}.`);const r=new DataView(i.bytes.buffer,i.bytes.byteOffset+n,12),s=[r.getUint32(0,!0),r.getUint32(4,!0),r.getUint32(8,!0)];s.some(a=>a===0)||ma(this.#e,new Map(this.#t),s)})}end(){}}class uc{#e;#t;constructor(e,n){this.#e=e;let i;e.push(()=>{i=n()}),this.#t=()=>i}#n(e){this.#e.push(()=>e(this.#t()))}setPipeline(e){this.#n(n=>n.pipeline=e)}setBindGroup(e,n){this.#n(i=>i.groups.set(e,n))}setVertexBuffer(e,n){this.#n(i=>i.vertexBuffers[e]=n)}setIndexBuffer(e,n){this.#n(i=>i.index={buffer:e,format:n})}draw(e,n=1){this.#n(i=>va(i,r=>r,e,n))}drawIndexed(e,n=1){this.#n(i=>{if(i.index===void 0)throw new TypeError("The indexed draw has no index buffer: call setIndexBuffer first.");const{buffer:r,format:s}=i.index,a=s==="uint16"?2:4;if(e*a>r.size)throw new TypeError(`The indexed draw reads ${e} indices, past the index buffer's ${r.size/a}.`);const o=new DataView(r.bytes.buffer);va(i,c=>a===2?o.getUint16(2*c,!0):o.getUint32(4*c,!0),e,n)})}setViewport(e,n,i,r,s,a){this.#n(o=>o.viewport={x:e,y:n,width:i,height:r,minDepth:s,maxDepth:a})}setScissorRect(e,n,i,r){this.#n(s=>s.scissor={x:e,y:n,width:i,height:r})}setBlendConstant(){}setStencilReference(){}end(){}}function $p(t){for(const e of t.colorAttachments)if(e.clearValue.length!==4)throw new TypeError(`beginRenderPass: clearValue has ${e.clearValue.length} numbers; a colour has 4.`)}class ya{constructor(e){this.drawn=e}drawn;commands=[];beginRenderPass(e){return $p(e),new uc(this.commands,()=>{const n=e.colorAttachments.map(a=>a.view.texture),i=e.depthStencilAttachment,r=i===void 0?void 0:i.view.texture,s=n[0]??r;if(s===void 0)throw new TypeError("The render pass has no attachment.");for(const[a,o]of e.colorAttachments.entries()){const c=n[a];o.loadOp==="clear"&&bp(c,o.clearValue),c.canvas!==void 0&&this.drawn.add(c.canvas)}return r!==void 0&&i.depthReadOnly!==!0&&i.depthLoadOp==="clear"&&kp(r,i.depthClearValue??1),{targets:n,width:s.width,height:s.height,pipeline:void 0,groups:new Map,vertexBuffers:[],index:void 0,viewport:{x:0,y:0,width:s.width,height:s.height,minDepth:0,maxDepth:1},scissor:{x:0,y:0,width:s.width,height:s.height}}})}beginComputePass(){return new fc(this.commands)}copyBufferToBuffer(e,n,i,r,s){this.commands.push(()=>{const a=e,o=i;if(n+s>a.size||r+s>o.size)throw new TypeError(`copyBufferToBuffer: ${s} bytes from ${n} of ${a.size} to ${r} of ${o.size} do not fit.`);o.bytes.set(a.bytes.subarray(n,n+s),r)})}}const Tp=Object.freeze({maxTextureDimension1D:8192,maxTextureDimension2D:8192,maxTextureDimension3D:2048,maxTextureArrayLayers:256,maxBindGroups:4,maxBindingsPerBindGroup:1e3,maxUniformBufferBindingSize:65536,maxStorageBufferBindingSize:134217728,maxBufferSize:268435456,maxVertexBuffers:8,maxVertexAttributes:16,maxVertexBufferArrayStride:2048,maxColorAttachments:8,maxComputeWorkgroupStorageSize:16384,maxComputeInvocationsPerWorkgroup:256,maxComputeWorkgroupSizeX:256,maxComputeWorkgroupSizeY:256,maxComputeWorkgroupSizeZ:64,maxComputeWorkgroupsPerDimension:65535});function Ap(t){if(t.primitive.topology!=="triangle-list")return`a "${t.primitive.topology}" topology`;if(t.depthStencil!==void 0)return"a depth or stencil test";if(t.multisample.count!==1)return"multisampling";for(const e of t.fragment?.targets??[]){if(e.blend!==void 0)return"blending";const n=ts[e.format];if(n===void 0||n.channels.length===0)return`a "${e.format}" colour target`}}class Ep{backend="cpu";native=null;caps={compute:"native",shaderLanguage:"cpu",immediate:!1,limits:Tp,hasFeature:()=>!1};#e=[];#t=new WeakMap;#n(e){throw this.#e.length>0&&this.#e[this.#e.length-1]===null&&(this.#e[this.#e.length-1]=e),new TypeError(e)}createBuffer(e){return(!Number.isInteger(e.size)||e.size<0)&&this.#n(`createBuffer: the size ${e.size} is not a whole number of bytes.`),new fa(e.size,e.usage)}writeBuffer(e,n,i){const r=e,s=ArrayBuffer.isView(i)?new Uint8Array(i.buffer,i.byteOffset,i.byteLength):new Uint8Array(i);n+s.length>r.size&&this.#n(`writeBuffer: ${s.length} bytes at ${n} do not fit a buffer of ${r.size}.`),r.bytes.set(s,n)}readBuffer(e){const n=e;return n.destroyed?Promise.reject(new TypeError("readBuffer: the buffer was destroyed.")):Promise.resolve(n.bytes.slice().buffer)}destroyBuffer(e){e.destroyed=!0}createTexture(e){return(e.sampleCount??1)!==1&&this.#n("A multisampled texture is not supported yet on the CPU tier (Rule 11.7)."),new rr(e.size[0],e.size[1],e.size[2],e.format)}writeTexture(e,n,i,r,s){const a=e,o=new Uint8Array(n.buffer,n.byteOffset,n.byteLength),c=r*a.kind.bytes;for(let l=0;l<s;l++)a.bytes.set(o.subarray(l*i,l*i+c),l*a.width*a.kind.bytes)}readTexture(e,n){const i=e;return n!==i.kind.bytes?Promise.reject(new TypeError(`readTexture: a "${i.format}" texel is ${i.kind.bytes} bytes, not ${n}.`)):Promise.resolve(i.bytes.slice(0,i.width*i.height*i.kind.bytes))}destroyTexture(e){e.destroyed=!0}createView(e){return new ua(e)}currentTexture(e){const n=e,{width:i,height:r}=n.context.canvas;return(n.texture===void 0||n.texture.width!==i||n.texture.height!==r)&&(n.texture=new rr(i,r,1,"rgba8unorm",n)),n.texture}createSampler(e){return new pa(e)}createShaderModule(e){return ho(e)||this.#n("The CPU backend runs a module's CPU program (change 0120, O2), not shader text; it got a string."),new sp(e)}createBindGroupLayout(e){for(const n of e)"buffer"in n||this.#n(`The CPU backend binds buffers only; binding ${n.binding}${n.label!==void 0?` ("${n.label}")`:""} is a texture or a sampler, which the CPU tier does not support yet (Rule 8.24, Rule 11.7).`);return new ap(e)}createBindGroup(e,n){for(const i of n)"buffer"in i.resource||this.#n(`The CPU backend binds buffers only; binding ${i.binding} is not a buffer.`);return new op(e,n)}createComputePipeline(e){try{return Promise.resolve(new cp(ar(e.module,e.entryPoint,"compute",e.constants),e.layouts))}catch(n){return Promise.reject(n)}}createRenderPipeline(e){try{const n=Ap(e);if(n!==void 0)throw new TypeError(`The CPU tier does not support ${n} yet in ${e.label??"the render pipeline"} (Rule 11.7).`);const i=ar(e.module,e.vertex.entryPoint,"vertex",e.constants),r=e.fragment===void 0?void 0:ar(e.fragment.module??e.module,e.fragment.entryPoint,"fragment",e.constants);return Promise.resolve(new lp(i,r,e))}catch(n){return Promise.reject(n)}}#i=new Set;createCommandEncoder(){return new ya(this.#i)}submit(e){try{for(const n of e)for(const i of n.commands)i()}catch(n){return this.#i.clear(),this.#e.length>0&&this.#e[this.#e.length-1]===null&&(this.#e[this.#e.length-1]=n instanceof Error?n.message:String(n)),Promise.reject(n)}for(const n of this.#i)rp(n);return this.#i.clear(),Promise.resolve()}pushValidationScope(){this.#e.push(null)}popValidationScope(){return Promise.resolve(this.#e.pop()??null)}fromNative(e,n){if({buffer:r=>r instanceof fa,texture:r=>r instanceof rr,view:r=>r instanceof ua,sampler:r=>r instanceof pa,canvas:r=>r instanceof sr,encoder:r=>r instanceof ya,"compute-pass":r=>r instanceof fc,"render-pass":r=>r instanceof uc}[e](n))return n;if(e==="canvas"&&ip(n)){let r=this.#t.get(n);return r===void 0&&this.#t.set(n,r=new sr(n)),r}}toNative(e){return e instanceof sr?e.context:e}destroy(){}}function Pp(){return new Ep}function Op(t){const{programs:e,console:n,consoleBytes:i,emit:r}=t;if(e!==void 0&&(!Array.isArray(e)||e.some(s=>typeof s!="object"||s===null)))throw new TypeError("createDevice({ programs }): programs takes a list of manifests.");if(n!==void 0&&n!=="print"&&typeof n!="function")throw new TypeError("createDevice({ console }): console takes 'print' or a sink function.");if(i!==void 0&&(!Number.isSafeInteger(i)||i<1))throw new TypeError("createDevice({ consoleBytes }): consoleBytes takes a whole number of bytes, 1 or more.");if(r!==void 0&&typeof r!="function")throw new TypeError("createDevice({ emit }): emit takes the load-time emitter, repack.");return{programs:e,console:n,consoleBytes:i,emit:r}}function Mp(t){return Df(t.programs??[],t.emit!==void 0)}const lr=(t,e)=>()=>new Bo(Xl(t),e,!1),Cp=t=>()=>new Bo(Pp(),t,!0);async function pc(t,e){for(const i of["console","consoleBytes","emit"])if(e[i]!==void 0)throw new TypeError(`createDevice({ ${i} }): recording console calls is not supported yet on the WebGL2 tier of a Device (Rule 11.9); omit ${i}, or prefer a tier that records.`);const{GlRuntimeImpl:n}=await Ga(async()=>{const{GlRuntimeImpl:i}=await import("./gl.js");return{GlRuntimeImpl:i}},[]);return()=>new n(t,!1)}function Vp(t,e){const n=(e.programs??[]).flatMap(i=>i.features);return{...t,features:Object.freeze([...new Set([...t.features,...n])]),derived:Object.freeze(Mp(e))}}function Fp(t){if(t.limits!==void 0){if(typeof t.limits!="object"||t.limits===null||Array.isArray(t.limits))throw new TypeError("createDevice({ limits }): limits takes an object of limit values.");Jc(t.limits,"createDevice({ limits })")}if(t.features!==void 0&&(!Array.isArray(t.features)||t.features.some(e=>typeof e!="string")))throw new TypeError("createDevice({ features }): features takes a list of feature names.");return{limits:Object.freeze({...t.limits}),features:Object.freeze([...new Set(t.features??[])])}}function ga(t,e){const n=Ur(t).limits;for(const[i,r]of Object.entries(e.limits)){const s=n[i];if(s===void 0)throw new TypeError(`createDevice({ limits }): "${i}" is not a limit this device reports.`);if(Fn(i)?r<s:r>s)throw new TypeError(`The device has ${i} ${s}; createDevice({ limits }) asks for ${r}. Enable the limit when requesting this device, or omit device and runtime.`)}for(const i of e.features)if(t.features?.has(i)!==!0)throw new TypeError(`createDevice({ features }): the supplied device has not enabled "${i}". Enable it when requesting this device, or omit device and runtime.`)}const Ip=250,xa=6e4;function Dp(t){if(typeof t!="object"||t===null)throw new TypeError("createDevice(): takes an options object.");const e=["prefer","device","runtime"].filter(o=>t[o]!==void 0);if(e.length>1)throw new TypeError(`createDevice(): ${e.map(o=>`"${o}"`).join(" and ")} are exclusive; pass one of prefer, device and runtime.`);const n=Op(t),i=Fp(t),r=t.poolBytes??Io;if(!Number.isSafeInteger(r)||r<0)throw new TypeError("createDevice(): poolBytes takes a whole number of bytes, 0 or more.");const s=t.timeBudgetMs??Ip;if(typeof s!="number"||!Number.isFinite(s)||s<1||s>xa)throw new RangeError(`createDevice(): timeBudgetMs takes a finite number of milliseconds from 1 to ${xa}.`);const a=t.fp64Flavor===void 0?"auto":Cf("createDevice({ fp64Flavor })",t.fp64Flavor);return{frames:n,request:i,poolBytes:r,timeBudgetMs:s,fp64Flavor:a}}const Bp=["SCISSOR_TEST","DEPTH_TEST","STENCIL_TEST","CULL_FACE","BLEND","DITHER","SAMPLE_COVERAGE","SAMPLE_ALPHA_TO_COVERAGE","POLYGON_OFFSET_FILL"],Rp=["UNPACK_ROW_LENGTH","UNPACK_SKIP_ROWS","UNPACK_SKIP_PIXELS","UNPACK_SKIP_IMAGES","UNPACK_IMAGE_HEIGHT","PACK_ROW_LENGTH","PACK_SKIP_ROWS","PACK_SKIP_PIXELS"],Wp=16,Gp=new WeakSet;function Lp(t,e=4){t.disable(t.RASTERIZER_DISCARD),t.bindBuffer(t.PIXEL_UNPACK_BUFFER,null),t.bindBuffer(t.PIXEL_PACK_BUFFER,null);for(const n of Rp)t.pixelStorei(t[n],0);t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),t.pixelStorei(t.UNPACK_COLORSPACE_CONVERSION_WEBGL,t.BROWSER_DEFAULT_WEBGL),t.pixelStorei(t.UNPACK_ALIGNMENT,e),t.pixelStorei(t.PACK_ALIGNMENT,4)}function jh(t,e,n=!0){if(n)for(let i=0;i<Wp&&t.getError()!==t.NO_ERROR;i++);Lp(t);for(const i of Bp)t.disable(t[i]);t.colorMask(!0,!0,!0,!0);for(let i=0;i<e;i++)t.bindSampler(i,null)}function Up(t){Gp.add(t);const e=t.canvas;let n=!1,i=()=>{};const r=()=>n||=t.isContextLost?.()===!0,s=new Promise(o=>{const c=()=>{n=!0,o(Object.freeze({reason:"unknown",message:"the WebGL2 context was lost"}))};e?.addEventListener?.("webglcontextlost",c),i=()=>e?.removeEventListener?.("webglcontextlost",c),r()&&c()});return{gl:t,lost:s,isLost:r,refuse:o=>{if(r())throw new TypeError(`${o}: the WebGL2 context of this Device was lost, and a lost Device stays lost. Make a new Device with createDevice({ device }) on the restored context.`)},stop:()=>i()}}function Np(t,e){return e!==null?e.lost:t===null?new Promise(()=>{}):t.lost.then(n=>{const i=n??{};return Object.freeze({reason:typeof i.reason=="string"?i.reason:"unknown",message:typeof i.message=="string"?i.message:"the WebGPU device was lost"})})}const jp=Object.freeze(["webgl2","cpu"]);async function qp(t,e,n){if(Object.keys(e.limits).length>0)throw new TypeError("createDevice({ limits }): a WebGL2 context has no limits to request; omit limits, or pass a GPUDevice.");if(e.features.length>0)throw new TypeError("createDevice({ features }): a WebGL2 context has no features to request; omit features, or pass a GPUDevice.");if(t.isContextLost?.()===!0)throw new TypeError("createDevice({ device }): the WebGL2 context is lost; pass a context that is live.");return pc(t,n)}const Hp=/^(r|rg|rgba|bgra)(8|16|32)(unorm|snorm|uint|sint|float)(-srgb)?$/,Sn=(t,e,n)=>({internal:t,format:e,type:n,channels:1,kind:"depth"});function dc(t){switch(t){case"depth16unorm":return Sn("DEPTH_COMPONENT16","DEPTH_COMPONENT","UNSIGNED_SHORT");case"depth24plus":return Sn("DEPTH_COMPONENT24","DEPTH_COMPONENT","UNSIGNED_INT");case"depth32float":return Sn("DEPTH_COMPONENT32F","DEPTH_COMPONENT","FLOAT");case"depth24plus-stencil8":return Sn("DEPTH24_STENCIL8","DEPTH_STENCIL","UNSIGNED_INT_24_8");case"depth32float-stencil8":return Sn("DEPTH32F_STENCIL8","DEPTH_STENCIL","FLOAT_32_UNSIGNED_INT_24_8_REV");case"rgb10a2unorm":return{internal:"RGB10_A2",format:"RGBA",type:"UNSIGNED_INT_2_10_10_10_REV",channels:4,kind:"float"};case"rgb10a2uint":return{internal:"RGB10_A2UI",format:"RGBA_INTEGER",type:"UNSIGNED_INT_2_10_10_10_REV",channels:4,kind:"uint"};case"rg11b10ufloat":return{internal:"R11F_G11F_B10F",format:"RGB",type:"UNSIGNED_INT_10F_11F_11F_REV",channels:3,kind:"float"}}const e=Hp.exec(t);if(e===null)return;const[,n,i,r,s]=e,a=Number(i),o=n==="r"?1:n==="rg"?2:4,c=n==="bgra",l=n==="bgra"?"RGBA":n.toUpperCase(),f=o===1?"RED":o===2?"RG":"RGBA";if(r==="unorm"&&a===8)return s!==void 0?o===4?{internal:"SRGB8_ALPHA8",format:"RGBA",type:"UNSIGNED_BYTE",channels:o,kind:"float",bgra:c}:void 0:{internal:`${l}8`,format:f,type:"UNSIGNED_BYTE",channels:o,kind:"float",bgra:c};if(s===void 0){if(r==="snorm"&&a===8)return{internal:`${l}8_SNORM`,format:f,type:"BYTE",channels:o,kind:"float"};if(r==="float"&&a!==8)return{internal:`${l}${a}F`,format:f,type:a===16?"HALF_FLOAT":"FLOAT",channels:o,kind:"float"};if(r==="uint"||r==="sint"){const u=r==="uint",d=a===8?u?"UNSIGNED_BYTE":"BYTE":a===16?u?"UNSIGNED_SHORT":"SHORT":u?"UNSIGNED_INT":"INT";return{internal:`${l}${a}${u?"UI":"I"}`,format:`${f}_INTEGER`,type:d,channels:o,kind:r}}}}function Yp(t){return dc(t)?.kind}function qh(t,e){const n=dc(e);if(n===void 0)return;const i=t,r=i[n.internal];if(!(r===void 0&&(n.kind==="uint"||n.kind==="sint")))return{internal:r,format:i[n.format],type:i[n.type],channels:n.channels,kind:n.kind,...n.bgra===!0?{bgra:!0}:{}}}function Kp(t,e){if(typeof e!="object"||e===null)throw new TypeError(`${t}: takes an options object, { size: [width, height], format }.`);const n=Object.getPrototypeOf(e);if(n!==Object.prototype&&n!==null)return!1;const{size:i,format:r,storage:s,dimension:a,sampleCount:o}=e;if(!Array.isArray(i)||i.length!==2&&i.length!==3||!i.every(c=>Number.isSafeInteger(c)&&c>=1))throw new TypeError(`${t}: size takes [width, height] or [width, height, layers], whole numbers of 1 or more.`);if(typeof r!="string"||r==="")throw new TypeError(`${t}: format takes a WebGPU texture format, such as "rgba8unorm".`);if(s!==void 0&&typeof s!="boolean")throw new TypeError(`${t}: storage takes true or false.`);if(a!==void 0&&a!=="2d"&&a!=="3d")throw new TypeError(`${t}: dimension takes "2d" or "3d".`);if(o!==void 0&&o!==1&&o!==4)throw new TypeError(`${t}: sampleCount takes 1 or 4.`);return!0}function Xp(t,e){return t==="cpu"?ts[e]!==void 0:t==="webgl2"?Yp(e)!==void 0:!0}function Jp(t,e,n){if(Xp(e,n.format))return;const i=Co(n.format);if(i!==void 0)throw new TypeError(`${t}: ${i}.`);if(n.size.length===3||n.dimension==="3d"||(n.sampleCount??1)!==1)throw new TypeError(`${t}: a layered, 3D or multisampled texture is not supported yet on the ${e} tier.`);return new Jr(n.size[0],n.size[1],n.format)}const Zp=.8,Qp=4,ed=.001;function td(t,e,n,i=1){if(t===void 0)return Math.max(1,Math.min(n,i));const r=Math.floor(e*Zp/t.msPerUnit);return Math.min(n,Math.max(1,i,Math.min(r,t.lastUnits*Qp)))}function nd(t,e,n){const i=Math.max(1,e),r=Math.max(ed,n)/i;return Object.freeze({msPerUnit:t===void 0?r:.5*t.msPerUnit+.5*r,chunks:(t?.chunks??0)+1,longestMs:Math.max(t?.longestMs??0,n),lastUnits:i})}let id=0;class On{info;tier;fp64Flavor;timeBudgetMs;skipped;limits;lost;label;owner;#e;#t;#n;#i=new Map;#r;#s=new WeakMap;#a=0;#o=0;#c=0;#l=0;#u=0;#p=new Map;#_=new Map;#h;#f;constructor(e,n,i,r,s,a,o,c,l,f=null,u=null){this.tier=e,this.#t=u===null?null:Up(u);const d=r??u??(e==="webgl2"?vi():null);this.info=Wr(e,d,f),this.fp64Flavor=o==="auto"?eo(e,d,this.info):o,this.timeBudgetMs=c,this.skipped=Object.freeze(i.map(p=>Object.freeze({...p}))),this.#e=r,this.#n=s,this.#r=new Do(a,p=>this.#g(p)),this.label=`Device #${++id}`,this.#f=new tp(this.label,l,this.#t?.refuse),this.limits=r===null?Object.freeze({}):Ur(r).limits,this.lost=Np(r,this.#t),this.owner=Object.freeze({label:this.label,tiers:()=>n,gl:()=>this.#t===null?void 0:this.#t.isLost()?null:this.#t.gl,device:()=>Promise.resolve(r),fp64Flavor:()=>this.fp64Flavor,subgroupFolds:()=>this.info.subgroups!==null,dispatched:(p,m)=>{this.#_.set(p,m)},assertCall:()=>this.#d("call()"),scratchBuffer:(p,m,x)=>this.#k(p,m,x),releaseScratch:p=>this.#z(p),result:p=>this.#b(p)})}get statistics(){return Object.freeze({live:this.#i.size,liveBytes:this.#a,pooledBytes:this.#r.bytes,allocations:this.#o,variants:Object.freeze(Object.fromEntries(this.#_)),reuses:this.#c,uploadBytes:this.#l,readBytes:this.#u})}array(...e){return this.arrayAs(`${this.label}.array()`,e)}arrayAs(e,n){this.#d("array()");const i=n.length>=2,[r,s]=n,a=i?void 0:ko(r,e),o=i?r:a??r,c=bo(e,i?[o,s]:[o]),l=pt(c),f=i?s:a!==void 0?"f32":ca(o),u=i?o:f!==void 0?o.length:0,d=f===void 0?void 0:`${f}:${u}`,p=f===void 0?0:u*la[f];!i&&f!==void 0&&(this.#l+=p);const m=d===void 0?void 0:this.#r.takeOldest(d,()=>!0);if(m!==void 0)return pi(l),this.#c++,i?np(this.#e,m,f,u):Af(m.state,o),this.#y(m);const x={state:l,key:d,element:f,length:u,bytes:p};return l.ownedBy=this.owner,this.#i.set(l,x),this.#a+=p,this.#o++,this.#y(x)}texture(e){this.#d("texture()");const n=`${this.label}.texture()`,r=Kp(n,e)?Jp(n,this.tier,e):void 0;if(r!==void 0)return $r.set(r,this.owner),r;const s=this.#f.texture(e);return $r.set(s,this.owner),s}sampler(e){return this.#d("sampler()"),this.#f.sampler(e)}load(e,n){return this.#d("load()"),this.#f.load(e,n)}frame(){return this.#d("frame()"),this.#f.frame()}submit(...e){return this.#f.submit(...e)}get native(){return this.#e??this.#t?.gl??(this.tier==="webgl2"?vi():null)}release(e){this.#d("release()");const n=this.#S(e,"release()");this.#m(n)}#m(e){this.#r.has(e)||(e.key===void 0||e.bytes===0?this.#g(e):this.#r.put(e.key,e,e.bytes))}get chunkRates(){return Object.freeze(Object.fromEntries(this.#p))}chunkSize(e,n,i=1){this.#d("chunkSize()"),ic(`${this.label}.chunkSize()`,"key",e);for(const[r,s]of[["max",n],["min",i]])if(!Number.isSafeInteger(s)||s<1)throw new RangeError(`${this.label}.chunkSize(): ${r} takes a whole number of 1 or more.`);return this.tier==="cpu"?n:td(this.#p.get(e),this.timeBudgetMs,n,i)}fuse(e,n){let i;try{this.#d("fuse()"),i=ep(`${this.label}.fuse()`,n)}catch(r){return Promise.reject(r)}return i===void 0?aa(e,this.owner):this.#w(aa,e,i)}#w(e,n,i){let r;try{r=Qe.run(()=>this.#v())}catch(o){return Promise.reject(o)}const s=e(n,this.owner),a=Qe.run(()=>this.#v());return Promise.all([r,s,a]).then(([o,c,l])=>{const f=l-o;return this.#p.set(i.key,nd(this.#p.get(i.key),i.units,f)),{...c,chunk:Object.freeze({key:i.key,units:i.units,elapsedMs:f})}})}async#v(){const e=this.#e?.queue;return typeof e?.onSubmittedWorkDone=="function"&&await e.onSubmittedWorkDone(),performance.now()}async wait(){this.#d("wait()"),await Qe.idle(),await this.#v()}use(){this.#d("use()");const e=Ou(this),n=()=>Mu(e),i={dispose:n},r=Symbol.dispose;return typeof r=="symbol"&&Object.defineProperty(i,r,{value:n}),i}dispose(){return this.#h!==void 0?this.#h:(this.#h=(async()=>{this.#t?.stop(),this.#f.close(),await Qe.idle(),await this.#f.release(),await Hu(this.owner);for(const e of this.#i.values())pi(e.state);if(this.#i.clear(),this.#r.drain(),this.#a=0,this.#n&&this.#e!==null){const e=this.#e;Qe.whenIdle(()=>e.destroy?.())}})(),this.#h)}#y(e){return bi(e.state,{read:n=>{ArrayBuffer.isView(n)&&(this.#u+=n.byteLength)},set:n=>{this.#l+=n.byteLength},dispose:()=>{this.#i.has(e.state)&&this.#x(e)}})}#b(e){const n=e.elem===void 0?ca(e.host):void 0,i=n!==void 0?e.host.length:0,r={state:e,key:n===void 0?void 0:`${n}:${i}`,element:n,length:i,bytes:n===void 0?0:i*la[n]};return e.ownedBy=this.owner,this.#i.set(e,r),this.#a+=r.bytes,this.#o++,this.#y(r)}#k(e,n,i){if(this.#s.has(e)||n!==this.#e)return;const r=`${e.element}:${e.length}`,s=e.length*4;let a=this.#r.takeOldest(r,c=>c.state.gpu===void 0||c.state.gpu.d===n&&c.state.gpu.size===s);if(a===void 0){const c=new ln(e.length,e.element);c.ownedBy=this.owner,a={state:c,key:r,element:e.element,length:e.length,bytes:s},this.#i.set(c,a),this.#a+=s}this.#s.set(e,a);const o=a.state;e.gpu=o.gpu,o.gpu=void 0,o.host=void 0,o.error=void 0,o.clearPending=!1,e.gpu!==void 0&&(e.gpu={...e.gpu,layout:i},Jt.delete(e.gpu.buffer),e.host===void 0&&(e.fresh="device",e.clearPending=!0,Jt.set(e.gpu.buffer,e)))}#z(e){const n=this.#s.get(e);return n===void 0?!1:(this.#s.delete(e),e.gpu!==void 0&&Jt.delete(e.gpu.buffer),e.clearPending=!1,n.state.gpu=e.gpu,n.state.fresh=e.gpu===void 0?"host":"device",this.#m(n),!0)}#g(e){this.#x(e),pi(e.state)}#x(e){this.#r.remove(e),this.#i.delete(e.state),this.#a-=e.bytes}#S(e,n){const i=pt(e);if(i===void 0)throw new TypeError(`${this.label}.${n}: takes a Buffer this device made with array().`);const r=this.#i.get(i);if(r===void 0)throw new TypeError(i.ownedBy===this.owner?`${this.label}.${n}: this Buffer was disposed.`:`${this.label}.${n}: this Buffer belongs to ${i.ownedBy?.label??"the default owner (array())"}, not to ${this.label}.`);return r}#d(e){if(this.#h!==void 0)throw new TypeError(`${this.label}.${e}: this Device was disposed. Make a new one with createDevice().`)}}Lo.of=()=>{const t=Ro();return t instanceof On?t.owner:void 0};async function rd(t={}){const{frames:e,request:n,poolBytes:i,timeBudgetMs:r,fp64Flavor:s}=Dp(t);if(t.subgroups!==void 0&&t.subgroups!=="auto"&&t.subgroups!=="off")throw new TypeError(`createDevice({ subgroups }): ${JSON.stringify(t.subgroups)} is not a setting; the choices are 'auto' and 'off'.`);const a=(f,u,d,p=null)=>new On(f===null?"webgl2":"webgpu",f===null?jp:sn,[],f,!1,i,s,r,u,d,p),o=f=>t.subgroups==="off"?Promise.resolve(null):Za(f);if(t.device!==void 0){if(typeof t.device!="object"||t.device===null)throw new TypeError("createDevice({ device }): device takes a GPUDevice.");return Xs(t.device)?a(null,await qp(t.device,n,e),null,t.device):(ga(t.device,n),a(t.device,lr(t.device,e),await o(t.device)))}if(t.runtime!==void 0){const f=t.runtime;if(typeof f!="object"||f===null||typeof f.device!="object"||f.device===null)throw new TypeError("createDevice({ runtime }): runtime takes a runtime from createRuntime().");if(f.tier==="webgl2"||Xs(f.device))throw new TypeError("createDevice({ runtime }): runtime takes a WebGPU runtime; on WebGL2 the calls use a context of their own.");return ga(f.device,n),a(f.device,lr(f.device,e),await o(f.device))}const c=t.prefer??sn;if(!Array.isArray(c)||c.length===0)throw new TypeError("createDevice(): prefer takes a non-empty list of tiers.");for(const f of c)if(!sn.includes(f))throw new TypeError(`createDevice(): "${String(f)}" is not a tier; the tiers are ${hf()}.`);if(new Set(c).size!==c.length)throw new TypeError("createDevice(): prefer names a tier twice.");const l=[];for(const[f,u]of c.entries()){const d=c.slice(f);if(u==="webgpu"){let p;try{p=await fo(Vp(n,e),"createDevice")}catch(m){l.push({tier:u,reason:m instanceof Error?m.message:String(m)});continue}if(p!==null)return new On(u,d,l,p,!0,i,s,r,lr(p,e),await o(p));l.push({tier:u,reason:"there is no WebGPU device"})}else if(u==="webgl2"){const p=vi();if(p!==null)return new On(u,d,l,null,!1,i,s,r,await pc(p,e));l.push({tier:u,reason:"there is no WebGL2 context"})}else return new On(u,d,l,null,!1,i,s,r,Cp(e))}throw new Error(`createDevice(): no tier of prefer opened (${l.map(f=>`${f.tier}: ${f.reason}`).join("; ")}).`)}const lt=256,Xt=3,sd={wind:10,windAngle:.6,fetch:1e5,depth:200,choppy:1,foamThreshold:.61,foamGain:20},ad=9.81,$i=[397,97,17],jn=[0,1.2,6,44],ii=1024,hc=3.3,od=3.53,cd=.6;function wa(t,e,n){return{time:e,dt:n,wind:t.wind,windAngle:t.windAngle,fetch:t.fetch,depth:t.depth,peakEnhancement:hc,foamThreshold:t.foamThreshold,foamGain:t.foamGain,activeDecay:cd,residualDecay:od,foamSize:$i[0],single:t.single??[0,0,0,0],cascades:$i.map((i,r)=>({length:i,kLow:jn[r],kHigh:jn[r+1],choppy:t.choppy}))}}const ft=512,Wn={cell:4,deanA:.125,foreshoreSlope:.04},ld={sand:[.46,.4,.3],wetFactor:.5,rock:[.2,.18,.16],rockSlope:.78,grass:[.075,.11,.045],grassLine:3.5,soil:[.2,.17,.12]},Vt=9.81;function ns(t){const e=Vt*t.fetch/(t.wind*t.wind),n=3.5*Vt/t.wind*e**-.33,i=.076*e**-.22;return{peakFrequency:n,peakPeriod:1/n,alpha:i}}function fd(t){const{peakPeriod:e}=ns(t),n=_c(t),i=Vt*e*e/(2*Math.PI),r=Wn.foreshoreSlope,s=Math.sqrt(n*i),a=.35*r*s,o=Math.sqrt(n*i*(.563*r*r+.004)),c=n/.78;return{setup:a,swash:o,swashPeriod:Math.max(e,4)*2,surfWidth:(c/Wn.deanA)**1.5,deanA:Wn.deanA,filmRate:o/6,dampRate:o/600}}const Ti=(t,e)=>Math.sqrt(Vt*t*Math.tanh(Math.min(t*e,20)));function Ai(t,e){const n=Math.min(t*e,20),i=Math.tanh(n);return Vt*(i+n*(1-i*i))/(2*Ti(t,e))}function ud(t,e){const n=Math.min(t*e,20),i=Math.tanh(n);return i*i/(1+2*n/Math.sinh(2*n))}function pd(t,e){const n=Ti(e,t.depth),i=t.wind,r=.076*(i*i/(t.fetch*Vt))**.22,s=22*(Vt*Vt/(i*t.fetch))**(1/3),a=n<=s?.07:.09,o=Math.exp(-((n-s)**2)/(2*a*a*s*s));return{density:r*Vt*Vt/n**5*Math.exp(-1.25*(s/n)**4)*hc**o*ud(e,t.depth)*Ai(e,t.depth),omega:n,peak:s}}function is(t,e=2*Math.PI/$i[0],n=jn[3]){let i=0,r=0;const s=4e4,a=Math.log(e),o=Math.log(n);for(let c=0;c<s;c++){const l=Math.exp(a+(c+.5)*(o-a)/s),f=l*((o-a)/s),u=pd(t,l).density;i+=u*f,r+=u*l*l*f}return{m0:i,mss:r}}function _c(t){return 4*Math.sqrt(is(t).m0)}function H(t){return Array.isArray(t)}function gn(t){if(Array.isArray(t))return t.map(gn);if(typeof t=="object"&&t!==null){const e={};for(const[n,i]of Object.entries(t))e[n]=gn(i);return e}return t}const dd={values:[]},$t=t=>H(t)?t.map(()=>0):0;function hd(t){const e=t.B.__f64Hi,n=t.B.__f64FromWords,i=t.B.__f64ToI32,r=t.intDiv,s=t.intRem,a=t.L.floor.lane,o=t.B.__f64Lo,c=-.16666666666666632,l=.00833333333332249,f=-.0001984126982985795,u=27557313707070068e-22,d=-25050760253406863e-24,p=158969099521155e-24,m=.0416666666666666,x=-.001388888888887411,S=2480158728947673e-20,v=-27557314351390663e-23,T=2087572321298175e-24,w=-11359647557788195e-27,F=.3333333333333341,E=.13333333333320124,B=.05396825397622605,me=.021869488294859542,J=.0088632398235993,j=.0035920791075913124,he=.0014562094543252903,ve=.0005880412408202641,Se=.0002464631348184699,Ce=7817944429395571e-20,Ge=7140724913826082e-20,Fe=-18558637485527546e-21,$e=2590730518636337e-20,N=.7853981633974483,Te=3061616997868383e-32,Ie=.6366197723675814,De=6755399441055744,je=1.5707963267341256,at=6077100506303966e-26,kt=20222662487111665e-37,yt=84784276603689e-45,qe=1.5707963267948966,dt=6123233995736766e-32,Be=16777216,et=281474976710656,Xe=4722366482869645e6,tt=2384185791015625e-22,Re=5960464477539063e-23,O=14210854715202004e-30,pe=3552713678800501e-30,k=8470329472543003e-37,Z=2117582368135751e-37,te=5048709793414476e-44,Ae=3009265538105056e-51,Pe=1793662034335766e-58,le=134217729,ne=[0,0,10680707,7228996,1387004,2578385,16069853,12639074,9804092,4427841,16666979,11263675,12935607,2387514,4345298,14681673,3074569,13734428,16653803,1880361,10960616,8533493,3062596,8710556,7349940,6258241,3772886,3769171,3798172,8675211,12450088,3874808,9961438,366607,15675153,9132554,7151469,3571407,2607881,12013382,4155038,6285869,7677882,13102053,15825725,473591,9065106,15363067,6271263,9264392,5636912,4652155];return{ksin:function(C,W,A){let b,V,K,se;return b=C*C,V=b*b,K=l+b*(f+b*u)+b*V*(d+b*p),se=b*C,A===0?C+se*(c+b*K):C-(b*(.5*W-se*K)-W-se*c)},kcos:function(C,W){let A,b,V,K,se;return A=C*C,b=A*A,V=A*(m+A*(x+A*S))+b*b*(v+A*(T+A*w)),K=.5*A,se=1-K,se+(1-se-K+(A*V-C*W))},ktan:function(C,W,A){let b,V,K,se,de,z,P,L,q,ee,ke,xe,fe,ae,we,ze,Ve,h,g,y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge,_e,be,He;return b=C,V=W,K=e(b)>>>0,se=(K&2147483647)>>>0>=1071906816,de=0,se&&(K>=2147483648&&(b=-b,V=-V),de=N-b,z=Te-V,b=de+z,V=de-b+z),P=b*b,L=P*P,q=E+L*(me+L*(j+L*(ve+L*(Ce+L*Fe)))),ee=P*(B+L*(J+L*(he+L*(Se+L*(Ge+L*$e))))),ke=P*b,xe=F*ke,se?(fe=V+P*(ke*(q+ee)+V)+xe,ae=b+fe,we=1,A&&(we=-1),ze=we-2*de-2*(b-de+fe-ae*ae/(ae+we)),K>=2147483648?-ze:ze):(Ve=le*b,h=Ve-(Ve-b),g=b-h,y=h*h-P+2*h*g+g*g,_=le*P,$=_-(_-P),M=P-$,D=$*h-ke+$*g+M*h+M*g+y*b,I=le*ke,G=I-(I-ke),R=ke-G,oe=le*F,Q=oe-(oe-F),ye=F-Q,Y=Q*G-xe+Q*R+ye*G+ye*R+F*D,ce=V+P*(ke*(q+ee)+V)+Y+xe,U=b+ce,A===!1?U:(ue=n(e(U)>>>0,0),ge=ce-(ue-b),_e=-1/U,be=n(e(_e)>>>0,0),He=1+be*ue,be+_e*(He+be*ge)))},quadrant:function(C,W,A,b){let V;return W===2?t.F.ktan(A,b,(C&1)===1):(V=(C+W|0)&3,V===0?t.F.ksin(A,b,1):V===1?t.F.kcos(A,b):V===2?-t.F.ksin(A,b,1):-t.F.kcos(A,b))},reduceMedium:function(C,W){let A,b,V,K,se,de,z,P,L,q,ee;return A=C*Ie+De-De,b=C-A*je,V=A*at,K=b-V,se=b-K-V,de=A*kt,z=K-de,P=K-z-de,L=A*yt-(se+P),q=z-L,ee=z-q-L,t.F.quadrant(i(A)|0,W,q,ee)},reduceLarge:function(C,W,A){let b,V,K,se,de,z,P,L,q,ee,ke,xe,fe,ae,we,ze,Ve,h,g,y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge,_e,be,He,Le,nt,ht,We,it,zt,ot,Je,St,gt,ct,Ue,xt,Ze,Dt,Et,Ut,Nt,Qt,fn,en,Bt,Rt;return b=(C>>>20&2047)>>>0,V=r(b-1005>>>0,24,"u32")-1>>>0,K=s(b-1005>>>0,24,"u32"),se=n(((C&1048575)>>>0|1075+K>>>0<<20>>>0)>>>0,W),de=a(se*Z),z=se-de*Xe,P=a(z*pe),L=z-P*et,q=a(L*Re),ee=L-q*Be,ke=ne[V],xe=ne[V+1>>>0],fe=ne[V+2>>>0],ae=ne[V+3>>>0],we=ne[V+4>>>0],ze=ne[V+5>>>0],Ve=ne[V+6>>>0],h=ne[V+7>>>0],g=ne[V+8>>>0],y=ne[V+9>>>0],_=ee*Ve+q*h+P*g+de*y,$=a(_*Re),M=ee*ze+q*Ve+P*h+de*g+$,D=a(M*Re),I=M-D*Be,G=ee*we+q*ze+P*Ve+de*h+D,R=a(G*Re),oe=G-R*Be,Q=ee*ae+q*we+P*ze+de*Ve+R,ye=a(Q*Re),Y=Q-ye*Be,ce=ee*fe+q*ae+P*we+de*ze+ye,U=a(ce*Re),ue=ce-U*Be,ge=ee*xe+q*fe+P*ae+de*we+U,_e=a(ge*Re),be=ge-_e*Be,He=ee*ke+q*xe+P*fe+de*ae+_e,Le=He-a(He*Re)*Be,nt=a(Le*tt),ht=Le-nt*4194304,We=i(nt)|0,it=ht>=2097152,it&&(We=We+1|0,ht=4194303-ht,be=16777215-be,ue=16777215-ue,Y=16777215-Y,oe=16777215-oe,I=16777216-I),zt=ht*tt+be*O,ot=ue*k+Y*te,Je=oe*Ae+I*Pe,St=zt+ot,gt=zt-St+ot+Je,ct=St+gt,Ue=St-ct+gt,xt=le*ct,Ze=xt-(xt-ct),Dt=ct-Ze,Et=le*qe,Ut=Et-(Et-qe),Nt=qe-Ut,Qt=ct*qe,fn=Ze*Ut-Qt+Ze*Nt+Dt*Ut+Dt*Nt,en=fn+(ct*dt+Ue*qe),Bt=Qt+en,Rt=Qt-Bt+en,it&&(Bt=-Bt,Rt=-Rt),t.F.quadrant(We,A,Bt,Rt)},sinF64:function(C){let W,A,b;return W=e(C)>>>0,A=(W&2147483647)>>>0,A<=1072243195?A<1045430272?C:t.F.ksin(C,0,0):A>=2146435072?C-C:A<1094263291?t.F.reduceMedium(C,0):(b=t.F.reduceLarge(W,o(C)>>>0,0),W>=2147483648?-b:b)},cosF64:function(C){let W,A;return W=e(C)>>>0,A=(W&2147483647)>>>0,A<=1072243195?A<1044816030?1:t.F.kcos(C,0):A>=2146435072?C-C:A<1094263291?t.F.reduceMedium(C,1):t.F.reduceLarge(W,o(C)>>>0,1)},tanF64:function(C){let W,A,b;return W=e(C)>>>0,A=(W&2147483647)>>>0,A<=1072243195?A<1044381696?C:t.F.ktan(C,0,!1):A>=2146435072?C-C:A<1094263291?t.F.reduceMedium(C,2):(b=t.F.reduceLarge(W,o(C)>>>0,2),W>=2147483648?-b:b)}}}function _d(t){const e=t.B.__f64FromWords,n=t.B.u32,i=t.B.__f64Hi,r=t.B.__f64ToI32,s=t.B.f32,a=Math.fround,o=t.B.f64,c=t.B.__f64Lo,l=t.B.i32,f=t.L.sqrt.lane,u=.6931471803691238,d=19082149292705877e-26,p=1.4426950408889634,m=.6931471805599453,x=23190468138462996e-33,S=1.4142135623730951,v=-9667293313452913e-32,T=1.4426950407214463,w=16751713164886512e-26,F=.16666666666666602,E=-.0027777777777015593,B=6613756321437934e-20,me=-16533902205465252e-22,J=41381367970572385e-24,j=.6666666666666735,he=.3999999999940942,ve=.2857142874366239,Se=.22222198432149784,Ce=.1818357216161805,Ge=.15313837699209373,Fe=.14798198605116586,$e=0x40000000000000,N=6755399441055744,Te=134217729,Ie=.16666666666666666,De=.041666666666666664,je=.008333333333333333,at=.001388888888888889,kt=.0001984126984126984,yt=248015873015873e-19,qe=27557319223985893e-22,dt=2755731922398589e-22,Be=2505210838544172e-23,et=208767569878681e-23,Xe=16059043836821613e-26,tt=11470745597729725e-27,Re=7647163731819816e-28,O=4779477332387385e-29,pe=.6666666666666666,k=.4,Z=.2857142857142857,te=.2222222222222222,Ae=.18181818181818182,Pe=.15384615384615385,le=.13333333333333333,ne=.11764705882352941,C=.10526315789473684,W=.09523809523809523,A=.08695652173913043,b=.08,V=1.5,K=.5849624872207642,se=1350039202129749e-23,de=.5999999999999946,z=.4285714285785502,P=.33333332981837743,L=.272728123808534,q=.23066074577556175,ee=.20697501780033842,ke=.6931471824645996,xe=-1904654299957768e-24,fe=8008566259537294e-32,ae=.9617966939259756,we=.9617967009544373,ze=-7028461650952758e-24,Ve=9007199254740992;return{two1023:function(){return e(2145386496,0)},scale:function(h,g){let y,_,$;return y=h,_=g,_>1023?(y=y*t.F.two1023(),_=_-1023|0,_>1023&&(y=y*t.F.two1023(),_=_-1023|0,_>1023&&(_=1023))):_<-1022&&($=e(56623104,0),y=y*$,_=_+969|0,_<-1022&&(y=y*$,_=_+969|0,_<-1022&&(_=-1022))),y*e(n(1023+_|0)>>>0<<20>>>0,0)},kexp:function(h,g){let y,_,$;return y=h-g,_=y*y,$=y-_*(F+_*(E+_*(B+_*(me+_*J)))),1+(y*$/(2-$)-g+h)},expF64:function(h){let g,y,_,$,M;if(g=i(h)>>>0,y=(g&2147483647)>>>0,y>=1082532651){if(h!==h)return h;if(h>709.782712893384)return h*t.F.two1023();if(h<-745.1332191019411)return 0}return y>1071001154?(_=1,y>=1072734898?g>=2147483648?_=r(p*h-.5)|0:_=r(p*h+.5)|0:g>=2147483648&&(_=-1),$=o(a(s(_))),M=t.F.kexp(h-$*u,$*d),t.F.scale(M,_)):y>1043333120?t.F.kexp(h,0):1+h},exp2F64:function(h){let g,y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge;return h!==h?h:h>=1024?h*t.F.two1023():h<=-1075?0:(g=2*h+N-N,y=h-g*.5,_=r(g)|0,$=_>>1,M=(_&1)===1,y===0?M?t.F.scale(S,$):t.F.scale(1,$):(D=Te*y,I=D-(D-y),G=y-I,R=Te*m,oe=R-(R-m),Q=m-oe,ye=y*m,Y=-(I*oe-ye+I*Q+G*oe+G*Q+y*x),ce=ye-Y,U=ce*ce,ue=ce-U*(F+U*(E+U*(B+U*(me+U*J)))),ge=ce*ue/(2-ue)-Y+ye,M?t.F.scale(S+(S*ge+(v+v*ge)),$):t.F.scale(1+ge,$)))},ldexpF64:function(h,g){return t.F.scale(h,g)},logF64:function(h){let g,y,_,$,M,D,I,G,R,oe,Q,ye,Y;if(g=h,y=i(g)>>>0,_=0,y<1048576||y>=2147483648){if(g===0)return-1/(g*g);if(y>=2147483648)return(g-g)/(g-g);_=-54,g=g*$e,y=i(g)>>>0}else{if(y>=2146435072)return g;if(y===1072693248&&!(c(g)>>>0))return 0}return y=y+614242>>>0,_=(_+(l(y>>>20)|0)|0)-1023|0,y=((y&1048575)>>>0)+1072079006>>>0,$=e(y,c(g)>>>0),M=$-1,D=.5*M*M,I=M/(2+M),G=I*I,R=G*G,oe=R*(he+R*(Se+R*Ge)),Q=G*(j+R*(ve+R*(Ce+R*Fe))),ye=Q+oe,Y=o(a(s(_))),I*(D+ye)+Y*d-D+M+Y*u},log2F64:function(h){let g,y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge,_e;if(g=h,y=i(g)>>>0,_=0,y<1048576||y>=2147483648){if(g===0)return-1/(g*g);if(y>=2147483648)return(g-g)/(g-g);_=-54,g=g*$e,y=i(g)>>>0}else{if(y>=2146435072)return g;if(y===1072693248&&!(c(g)>>>0))return 0}return y=y+614242>>>0,_=(_+(l(y>>>20)|0)|0)-1023|0,y=((y&1048575)>>>0)+1072079006>>>0,$=e(y,c(g)>>>0),M=$-1,D=.5*M*M,I=M/(2+M),G=I*I,R=G*G,oe=R*(he+R*(Se+R*Ge)),Q=G*(j+R*(ve+R*(Ce+R*Fe))),ye=Q+oe,Y=e(i(M-D)>>>0,0),ce=M-Y-D+I*(D+ye),U=Y*T,ue=(ce+Y)*w+ce*T,ge=o(a(s(_))),_e=ge+U,ue=ue+(ge-_e+U),U=_e,ue+U},sumErr:function(h,g){let y,_;return y=h+g,_=y-h,h-(y-_)+(g-_)},prodErr:function(h,g){let y,_,$,M,D,I,G;return y=h*g,_=Te*h,$=_-(_-h),M=h-$,D=Te*g,I=D-(D-g),G=g-I,$*I-y+$*G+M*I+M*G},hyperbolic:function(h,g){let y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge,_e,be,He,Le,nt,ht,We,it,zt,ot,Je,St,gt,ct,Ue,xt,Ze,Dt,Et;return y=0,_=h,$=0,h>.34657359027997264&&(y=r(p*h+.5)|0,M=o(a(s(y))),D=h-M*u,I=M*d,_=D-I,$=t.F.sumErr(D,-I)),G=_*_,R=t.F.prodErr(_,_),oe=Ie+_*(De+_*(je+_*(at+_*(kt+_*(yt+_*(qe+_*(dt+_*(Be+_*(et+_*(Xe+_*(tt+_*(Re+_*O)))))))))))),Q=.5*G,ye=_+Q,Y=t.F.sumErr(_,Q)+($+(.5*R+(_*$+G*_*oe))),ce=ye+Y,U=t.F.sumErr(ye,Y),g!==2&&h>=22||g===2&&y>50?(ue=1+ce,ge=ue+(t.F.sumErr(1,ce)+U),g===2?1-2/(t.F.scale(ge,y)+1):t.F.scale(ge,y-1|0)):(_e=e(n(1023+y|0)>>>0<<20>>>0,0),g===1?(be=(1+ce)*_e,He=(t.F.sumErr(1,ce)+U)*_e,Le=1/be,nt=(1-Le*be-t.F.prodErr(Le,be)-Le*He)*Le,ht=be+Le,.5*(ht+(t.F.sumErr(be,Le)+(He+nt)))):(We=ce,it=U,y!==0&&(zt=_e-1,ot=_e*ce,We=zt+ot,it=t.F.sumErr(zt,ot)+_e*U),g===2?(Je=2+We,St=t.F.sumErr(2,We)+it,gt=We/Je,ct=(We-gt*Je-t.F.prodErr(gt,Je)+it-gt*St)/Je,gt+ct):(Ue=1+We,xt=t.F.sumErr(1,We)+it,Ze=We/Ue,Dt=(We-Ze*Ue-t.F.prodErr(Ze,Ue)+it-Ze*xt)/Ue,Et=We+Ze,.5*(Et+(t.F.sumErr(We,Ze)+(it+Dt))))))},lnOnePlus:function(h,g,y){let _,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge,_e,be,He,Le,nt;return _=h,$=g,M=0,h>=.41421356237309503&&(D=1+h,I=t.F.sumErr(1,h)+g,G=D+I,R=t.F.sumErr(D,I),M=(l((i(G)>>>0)+614242>>>0>>>20)|0)-1023|0,oe=t.F.scale(G,-M|0),_=oe-1,$=t.F.scale(R,-M|0)),Q=2+_,ye=t.F.sumErr(2,_)+$,Y=_/Q,ce=(_-Y*Q-t.F.prodErr(Y,Q)+$-Y*ye)/Q,U=Y*Y,ue=Y*(U*(pe+U*(k+U*(Z+U*(te+U*(Ae+U*(Pe+U*(le+U*(ne+U*(C+U*(W+U*(A+U*b)))))))))))),ge=2*Y,_e=2*ce+ue,be=M+y|0,be===0?ge+_e:(He=o(a(s(be))),Le=He*u,nt=Le+ge,nt+(t.F.sumErr(Le,ge)+(He*d+_e)))},sqrtRest:function(h,g,y){return(h-y*y-t.F.prodErr(y,y)+g)/(2*y)},sinhF64:function(h){let g,y,_,$;return g=i(h)>>>0,y=(g&2147483647)>>>0,y>=2146435072?h+h:y<1043333120?h:(_=h,g>=2147483648&&(_=-h),$=0,_>711?$=_*t.F.two1023():$=t.F.hyperbolic(_,0),g>=2147483648?-$:$)},coshF64:function(h){let g,y;return g=(i(h)>>>0&2147483647)>>>0,g>=2146435072?h*h:g<1043333120?1:(y=h,h<0&&(y=-h),y>711?y*t.F.two1023():t.F.hyperbolic(y,1))},tanhF64:function(h){let g,y,_,$,M;return g=i(h)>>>0,y=(g&2147483647)>>>0,_=g>=2147483648,y>=2146435072?h!==h?h:_?-1:1:y<1043333120?h:($=h,_&&($=-h),M=1,$<22&&(M=t.F.hyperbolic(2*$,2)),_?-M:M)},asinhF64:function(h){let g,y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce;return g=i(h)>>>0,y=(g&2147483647)>>>0,y>=2146435072?h+h:y<1043333120?h:(_=h,g>=2147483648&&(_=-h),$=0,y>=1102053376?$=t.F.lnOnePlus(_,-1,1):(M=_*_,D=t.F.prodErr(_,_),I=1+M,G=t.F.sumErr(1,M)+D,R=f(I),oe=t.F.sqrtRest(I,G,R),Q=1+R,ye=t.F.sumErr(1,R)+oe,Y=M/Q,ce=(M-Y*Q-t.F.prodErr(Y,Q)+D-Y*ye)/Q,$=t.F.lnOnePlus(_+Y,t.F.sumErr(_,Y)+ce,0)),g>=2147483648?-$:$)},acoshF64:function(h){let g,y,_,$,M,D,I,G,R;return g=i(h)>>>0,g<1072693248||g>=2147483648?(h-h)/(h-h):g>=2146435072?h+h:g===1072693248&&!(c(h)>>>0)?0:g>=1102053376?t.F.lnOnePlus(h,-1,1):(y=h-1,_=y*y,$=t.F.prodErr(y,y),M=2*y,D=_+M,I=t.F.sumErr(_,M)+$,G=f(D),R=t.F.sqrtRest(D,I,G),t.F.lnOnePlus(y+G,t.F.sumErr(y,G)+R,0))},atanhF64:function(h){let g,y,_,$,M,D,I,G,R;return g=i(h)>>>0,y=(g&2147483647)>>>0,_=h,g>=2147483648&&(_=-h),_>1||h!==h?(h-h)/(h-h):_===1?h/(_-1):y<1043333120?h:($=1-_,M=t.F.sumErr(1,-_),D=2*_,I=D/$,G=(D-I*$-t.F.prodErr(I,$)-I*M)/$,R=.5*t.F.lnOnePlus(I,G,0),g>=2147483648?-R:R)},head:function(h){return e(i(h)>>>0,0)},powF64:function(h,g){let y,_,$,M,D,I,G,R,oe,Q,ye,Y,ce,U,ue,ge,_e,be,He,Le,nt,ht,We,it,zt,ot,Je,St,gt,ct,Ue,xt,Ze,Dt,Et,Ut,Nt,Qt,fn,en,Bt,Rt,os,Ii,un,jt,wn,Wt,Di,Bi,bn,cs,Xn,Ri,ls,Jn,Wi,Gi,qt,Li,pn,Ui,fs;if(y=i(h)>>>0,_=c(h)>>>0,$=i(g)>>>0,M=c(g)>>>0,D=(y&2147483647)>>>0,I=($&2147483647)>>>0,G=y>=2147483648,R=$>=2147483648,!((I|M)>>>0))return 1;if(D>2146435072||D===2146435072&&_!==0||I>2146435072||I===2146435072&&M!==0)return h+g;if(oe=0,G&&(I>=1128267776?oe=2:I>=1072693248&&(Q=(I>>>20)-1023>>>0,Q>20?(ye=M>>>(52-Q>>>0),ye<<(52-Q>>>0)>>>0===M&&(oe=2-(l((ye&1)>>>0)|0)|0)):M===0&&(Y=I>>>(20-Q>>>0),Y<<(20-Q>>>0)>>>0===I&&(oe=2-(l((Y&1)>>>0)|0)|0)))),M===0){if(I===2146435072)return(D-1072693248>>>0|_)>>>0?D>=1072693248?R?0:g:R?-g:0:g-g;if(I===1072693248)return R?1/h:h;if($===1073741824)return h*h;if($===1071644672&&G===!1)return f(h)}if(ce=h,G&&(ce=-h),_===0&&(D===2146435072||D===0||D===1072693248)){if(U=ce,R&&(U=1/U),G){if(D===1072693248&&oe===0)return(U-U)/(U-U);oe===1&&(U=-U)}return U}if(G&&oe===0)return(h-h)/(h-h);if(ue=1,G&&oe===1&&(ue=-1),I>1105199104){if(I>1139802112)return D<=1072693247?R?t.F.two1023()*2:0:R?0:t.F.two1023()*2;if(D<1072693247)return R?ue*t.F.two1023()*2:ue*0;if(D>1072693248)return R?ue*0:ue*t.F.two1023()*2}if(ge=0,_e=D,be=ce,_e<1048576&&(be=be*Ve,ge=-53,_e=i(be)>>>0),ge=(ge+(l(_e>>>20)|0)|0)-1023|0,He=(_e&1048575)>>>0,_e=(He|1072693248)>>>0,Le=0,He>235662&&(He<767610?Le=1:(ge=ge+1|0,_e=_e-1048576>>>0)),be=e(_e,c(be)>>>0),nt=1,ht=0,We=0,Le===1&&(nt=V,ht=K,We=se),it=be-nt,zt=1/(be+nt),ot=it*zt,Je=t.F.head(ot),St=e((((_e>>>1|536870912)>>>0)+524288>>>0)+(Le<<18>>>0)>>>0,0),gt=be-(St-nt),ct=zt*(it-Je*St-Je*gt),Ue=ot*ot,xt=Ue*Ue*(de+Ue*(z+Ue*(P+Ue*(L+Ue*(q+Ue*ee))))),xt=xt+ct*(Je+ot),Ue=Je*Je,Ze=t.F.head(3+Ue+xt),Dt=xt-(Ze-3-Ue),Et=Je*Ze,Ut=ct*Ze+Dt*ot,Nt=t.F.head(Et+Ut),Qt=Ut-(Nt-Et),fn=we*Nt,en=ze*Nt+Qt*ae+We,Bt=o(a(s(ge))),Rt=t.F.head(fn+en+ht+Bt),os=en-(Rt-Bt-ht-fn),Ii=e($,0),un=(g-Ii)*Rt+g*os,jt=Ii*Rt,wn=un+jt,Wt=i(wn)>>>0,Di=c(wn)>>>0,Wt>=1083179008&&Wt<2147483648){if((Wt-1083179008>>>0|Di)>>>0||un+fe>wn-jt)return ue*t.F.two1023()*2}else if((Wt&2147483647)>>>0>=1083231232&&((Wt-3230714880>>>0|Di)>>>0||un<=wn-jt))return ue*0;return Bi=(Wt&2147483647)>>>0,bn=0,Bi>1071644672&&(cs=(l(Bi>>>20)|0)-1023|0,Xn=Wt+(1048576>>>(n(cs+1|0)>>>0))>>>0,Ri=(l((Xn&2147483647)>>>0>>>20)|0)-1023|0,ls=e((Xn&(1048575>>>(n(Ri)>>>0)^4294967295)>>>0)>>>0,0),bn=l(((Xn&1048575)>>>0|1048576)>>>0>>>(n(20-Ri|0)>>>0))|0,Wt>=2147483648&&(bn=-bn|0),jt=jt-ls),Jn=t.F.head(un+jt),Wi=Jn*ke,Gi=(un-(Jn-jt))*m+Jn*xe,qt=Wi+Gi,Li=Gi-(qt-Wi),pn=qt*qt,Ui=qt-pn*(F+pn*(E+pn*(B+pn*(me+pn*J)))),fs=qt*Ui/(Ui-2)-(Li+qt*Li),ue*t.F.scale(1-(fs-qt),bn)}}}function md(t){const e=t.B.__f64Hi,n=t.B.__f64Lo,i=t.L.sqrt.lane,r=t.B.__f64FromWords,s=t.B.i32,a=1.5707963267948966,o=6123233995736766e-32,c=.7853981633974483,l=3.141592653589793,f=12246467991473532e-32,u=2.356194490192345,d=.16666666666666666,p=-.3255658186224009,m=.20121253213486293,x=-.04005553450067941,S=.0007915349942898145,v=3479331075960212e-20,T=-2.403394911734414,w=2.0209457602335057,F=-.6882839716054533,E=.07703815055590194,B=.4636476090008061,me=.7853981633974483,J=.982793723247329,j=1.5707963267948966,he=22698777452961687e-33,ve=3061616997868383e-32,Se=13903311031230998e-33,Ce=6123233995736766e-32,Ge=2.677945044588987,Fe=2.356194490192345,$e=2.1587989303424644,N=1.5707963267948968,Te=17797583114599315e-32,Ie=12246467991473532e-32,De=-21060222747281164e-32,je=-9957992501029599e-32,at=.3333333333333293,kt=-.19999999999876483,yt=.14285714272503466,qe=-.11111110405462356,dt=.09090887133436507,Be=-.0769187620504483,et=.06661073137387531,Xe=-.058335701337905735,tt=.049768779946159324,Re=-.036531572744216916,O=.016285820115365782,pe=134217729;return{asinRatio:function(k){let Z,te;return Z=k*(d+k*(p+k*(m+k*(x+k*(S+k*v))))),te=1+k*(T+k*(w+k*(F+k*E))),Z/te},asinF64:function(k){let Z,te,Ae,Pe,le,ne,C,W,A,b;return Z=e(k)>>>0,te=(Z&2147483647)>>>0,te>=1072693248?te===1072693248&&!(n(k)>>>0)?k*a+k*o:(k-k)/(k-k):te<1071644672?te<1045430272?k:k+k*t.F.asinRatio(k*k):(Ae=k,Z>=2147483648&&(Ae=-k),Pe=(1-Ae)*.5,le=t.F.asinRatio(Pe),ne=i(Pe),C=0,te>=1072640819?C=a-(2*(ne+ne*le)-o):(W=r(e(ne)>>>0,0),A=(Pe-W*W)/(ne+W),b=2*ne*le-(o-2*A),C=a-2*W-b),Z>=2147483648?-C:C)},acosF64:function(k){let Z,te,Ae,Pe,le,ne,C,W,A,b,V,K,se;return Z=e(k)>>>0,te=(Z&2147483647)>>>0,te>=1072693248?te===1072693248&&!(n(k)>>>0)?Z>=2147483648?l+2*o:0:(k-k)/(k-k):te<1071644672?te<=1012924416?a+o:(Ae=t.F.asinRatio(k*k),a-(k-(o-k*Ae))):Z>=2147483648?(Pe=(1+k)*.5,le=i(Pe),ne=r(e(le)>>>0,0),C=(Pe-ne*ne)/(le+ne),W=t.F.asinRatio(Pe)*le+C,l-2*ne-(2*W-f)):(A=(1-k)*.5,b=i(A),V=r(e(b)>>>0,0),K=(A-V*V)/(b+V),se=t.F.asinRatio(A)*b+K,2*(V+se))},katan:function(k,Z,te){let Ae,Pe,le,ne,C,W,A,b,V,K,se,de,z,P,L,q;return Ae=e(k)>>>0,Ae<1071382528?(Pe=k*k,le=Pe*Pe,ne=Pe*(at+le*(yt+le*(dt+le*(et+le*(tt+le*O))))),C=le*(kt+le*(qe+le*(Be+le*(Xe+le*Re)))),W=k*(ne+C)-Z,te?l-(k-W-f):k-W):(A=0,b=j,V=Ce,K=N,se=je,Ae<1072889856?Ae<1072037888?(A=(2*k-1)/(2+k),b=B,V=he,K=Ge,se=Te):(A=(k-1)/(k+1),b=me,V=ve,K=Fe,se=Ie):Ae<1073971200?(A=(k-1.5)/(1+1.5*k),b=J,V=Se,K=$e,se=De):A=-1/k,de=A*A,z=de*de,P=de*(at+z*(yt+z*(dt+z*(et+z*(tt+z*O))))),L=z*(kt+z*(qe+z*(Be+z*(Xe+z*Re)))),q=A*(P+L)-(V+Z)-A,te?K+(q+se):b-q)},atanF64:function(k){let Z,te;return Z=e(k)>>>0,te=(Z&2147483647)>>>0,te>=1141899264?k!==k?k+k:Z>=2147483648?-a:a:te<1044381696?k:Z>=2147483648?-t.F.katan(-k,0,!1):t.F.katan(k,0,!1)},atan2F64:function(k,Z){let te,Ae,Pe,le,ne,C,W,A,b,V,K,se,de,z,P,L,q,ee,ke,xe,fe,ae,we,ze;if(Z!==Z||k!==k)return Z+k;if(te=e(Z)>>>0,Ae=e(k)>>>0,Pe=n(Z)>>>0,le=n(k)>>>0,ne=(te&2147483647)>>>0,C=(Ae&2147483647)>>>0,W=te>=2147483648,A=Ae>=2147483648,b=0,(C|le)>>>0)(ne|Pe)>>>0?ne===2146435072?C===2146435072?(b=c,W&&(b=u)):W&&(b=l):C===2146435072?b=a:(V=r(ne,Pe),K=r(C,le),se=((s(C)|0)-(s(ne)|0)|0)>>20,se>60?b=a:se<-60?W?b=l:b=K/V:(ne>1596981248||C>1596981248?(de=r(443547648,0),V=V*de,K=K*de):ne<653262848&&C<653262848&&(z=r(1701838848,0),V=V*z,K=K*z),P=K/V,L=pe*P,q=L-(L-P),ee=P-q,ke=pe*V,xe=ke-(ke-V),fe=V-xe,ae=P*V,we=q*xe-ae+q*fe+ee*xe+ee*fe,ze=K-ae-we,P<7450580596923828e-24?(b=P,W&&(b=l-(P-f))):b=t.F.katan(P,ze/V/(1+P*P),W))):b=a;else{if(W===!1)return k;b=l}return A?-b:b}}}function vd(t){const e=n=>{const i={...t,F:{}},r=n(i);return i.F=r,r};return{...e(hd),...e(_d),...e(md)}}const mc=new WeakMap;function Ei(t){return mc.get(t)??0}function Cr(t,e){mc.set(t,e>>>0)}const yd=new WeakMap;function vc(t){return yd.get(t)}function ba(t){return t+1>>>0}class ka extends RangeError{length;constructor(e){super(),this.length=e}}function yc(t,e,n,i){if(e>=n-1)throw new ka(e+1);try{t[e]=i}catch(r){throw r instanceof RangeError?new ka(e+1):r}}function gc(t){return Array.isArray(t)?t.map(gc):t}function gd(t,e){const n=gc(e),i=Ei(t),r=vc(t);return r!==void 0?(yc(t,i,r,n),Cr(t,i+1),i+1):(i<t.length&&(t[i]=n),Cr(t,ba(i)),ba(i))}function za(t,e,n,i){const r=Number(e),s=Ei(t);if(r<0||r>=s+i)throw Object.assign(new RangeError,{site:Number(n),index:r,length:s});return r}const xd={pushCount:t=>Ei(t),pushedReadAt:(t,e,n)=>za(t,e,n,0),pushedStoreAt:(t,e,n)=>{const i=za(t,e,n,1),r=t;if(i===Ei(r)){const s=vc(r);s!==void 0&&yc(t,i,s,void 0),Cr(r,i+1)}return i}},ut=(t,e)=>e==="i32"?t|0:e==="u32"?t>>>0:t,rs=(t,e,n)=>e===0?t:ut(Math.trunc(t/e),n),ss=(t,e,n)=>e===0?0:ut(t%e,n);function ri(t,e,n,i="f32"){const r=i!=="f32";switch(t){case"+":return r?ut(e+n,i):e+n;case"-":return r?ut(e-n,i):e-n;case"*":return r?ut(Math.imul(e,n),i):e*n;case"/":return r?rs(e,n,i):e/n;case"%":return r?ss(e,n,i):e%n;case"&":return i==="i32"?e&n:(e&n)>>>0;case"|":return i==="i32"?e|n:(e|n)>>>0;case"^":return i==="i32"?e^n:(e^n)>>>0;case"<<":return i==="i32"?e<<n:e<<n>>>0;case">>":return i==="i32"?e>>n:e>>>n}}const Gn=(t,e)=>t!==t?e:e!==e?t:Math.min(t,e),Ln=(t,e)=>t!==t?e:e!==e?t:Math.max(t,e),xc=t=>{const e=Math.floor(t),n=t-e;return n<.5?e:n>.5?e+1:e%2===0?e:e+1},si={abs:Math.abs,floor:Math.floor,ceil:Math.ceil,trunc:Math.trunc,round:xc,sign:Math.sign,min:Gn,max:Ln,clamp:(t,e,n)=>Gn(Ln(t,e),n),saturate:t=>Gn(Ln(t,0),1),fract:t=>t-Math.floor(t),step:(t,e)=>e<t?0:1};function Sa(t,e,n,i,r){switch(t){case"atomicCompareExchangeWeak":{const s=e===n;return{next:s?ut(r??0,i):e,result:{old_value:e,exchanged:s}}}case"atomicLoad":return{next:e,result:e};case"atomicStore":case"atomicExchange":return{next:ut(n,i),result:e};case"atomicAdd":return{next:ut(e+n,i),result:e};case"atomicSub":return{next:ut(e-n,i),result:e};case"atomicMin":return{next:Math.min(e,n),result:e};case"atomicMax":return{next:Math.max(e,n),result:e};case"atomicAnd":return{next:ut(e&n,i),result:e};case"atomicOr":return{next:ut(e|n,i),result:e};case"atomicXor":return{next:ut(e^n,i),result:e};default:throw new Error(`typeshade/cpu: '${t}' is not an atomic builtin`)}}function wc(t){const e=Math.round(Math.sqrt(t.length));if(e===1)return t[0];if(e===2)return t[0]*t[3]-t[2]*t[1];let n=0;for(let i=0;i<e;i++){const r=[];for(let s=0;s<e;s++)if(s!==i)for(let a=1;a<e;a++)r.push(t[s*e+a]);n+=(i%2===0?1:-1)*t[i*e]*wc(r)}return n}function bc(t,e,n,i){const r=new Array(i).fill(0);for(let s=0;s<n;s++)for(let a=0;a<i;a++)r[a]+=t[s*i+a]*e[s];return r}function wd(t,e,n,i){const r=new Array(n).fill(0);for(let s=0;s<n;s++){let a=0;for(let o=0;o<i;o++)a+=e[s*i+o]*t[o];r[s]=a}return r}function kc(t,e,n,i,r){const s=new Array(r*i).fill(0);for(let a=0;a<r;a++)for(let o=0;o<i;o++){let c=0;for(let l=0;l<n;l++)c+=t[l*i+o]*e[a*n+l];s[a*i+o]=c}return s}function bd(t,e){const n=e.length;return bc(t,e,n,n)}function kd(t,e){const n=Math.round(Math.sqrt(t.length));return kc(t,e,n,n,n)}function zd(t,e,n){return t.slice(e*n,e*n+n)}function Sd(t,e,n,i){for(let r=0;r<n;r++)t[e*n+r]=i[r]}function zc(t,e,n){const i=new Array(e*n).fill(0);for(let r=0;r<e;r++)for(let s=0;s<n;s++)i[s*e+r]=t[r*n+s];return i}function $d(t){const e=Math.round(Math.sqrt(t.length));return zc(t,e,e)}const xn=new DataView(new ArrayBuffer(4)),tn=new DataView(new ArrayBuffer(8)),Mn=t=>(xn.setFloat32(0,Math.fround(t),!0),xn.getUint32(0,!0)),ai=t=>(xn.setUint32(0,t>>>0,!0),xn.getFloat32(0,!0)),Pi=t=>{const e=Mn(t),n=e>>>16&32768,i=e>>>23&255,r=e&8388607;if(i===255)return n|31744|(r!==0?512:0);const s=i-127+15;if(s>=31)return n|31744;if(s<=0){if(s<-10)return n;const c=r|8388608,l=14-s,f=c>>>l,u=c&(1<<l)-1,d=1<<l-1;return u>d||u===d&&(f&1)!==0?n|f+1:n|f}const a=n|s<<10|r>>>13,o=r&8191;return o>4096||o===4096&&(a&1)!==0?a+1:a},Oi=t=>{const e=(t&32768)<<16,n=t>>>10&31,i=t&1023;let r;if(n===0)if(i===0)r=e;else{let s=0,a=i;for(;(a&1024)===0;)a<<=1,s++;r=e|112-s+1<<23|(a&1023)<<13}else n===31?r=e|2139095040|i<<13:r=e|n-15+127<<23|i<<13;return xn.setUint32(0,r>>>0,!0),xn.getFloat32(0,!0)},oi=t=>H(t)?t.map(e=>Oi(Pi(e))):Oi(Pi(t)),$n=(t,e)=>e==="i32"?t|0:t>>>0,$a=(t,e,n,i)=>{const r=n>>>0;switch(t){case"~":return $n(~r,e);case"reverseBits":{let s=0;for(let a=0;a<32;a++)s=(s<<1|r>>>a&1)>>>0;return $n(s,e)}case"firstLeadingBit":{if(e==="i32"){const s=n|0;return s===0||s===-1?-1:31-Math.clz32(s<0?~s:s)}return r===0?4294967295:31-Math.clz32(r)}case"firstTrailingBit":return r===0?e==="i32"?-1:4294967295:31-Math.clz32(r&-r);case"extractBits":{const s=Math.min(i[0]>>>0,32),a=Math.min(i[1]>>>0,32-s);if(a===0)return 0;const o=r>>>s,c=a===32?o:o&2**a-1>>>0;return e==="i32"&&a<32&&c>>>a-1&1?c-2**a|0:$n(c,e)}case"insertBits":{const s=i[0]>>>0,a=Math.min(i[1]>>>0,32),o=Math.min(i[2]>>>0,32-a);if(o===0)return $n(r,e);const c=o===32?4294967295:2**o-1>>>0<<a>>>0,l=s<<a>>>0&c|r&~c;return $n(l>>>0,e)}}throw new Error(`typeshade/cpu: unknown bit builtin ${t}`)};function nn(t,e,n){const i=e[0],r=e.slice(1),s=(a,o)=>H(a)?a[o]:a;return H(i)?i.map((a,o)=>$a(t,n,a,r.map(c=>s(c,o)))):$a(t,n,i,r.map(a=>s(a,0)))}const ie=t=>e=>H(e)?e.map(n=>t(n)):t(e),Sc=t=>(e,n)=>{const i=(r,s)=>H(r)?r[s]:r;return H(e)?e.map((r,s)=>t(r,i(n,s))):t(e,i(n,0))},Ta=(t,e,n)=>t<e?e:t>n?n:t,ci=(t,e)=>H(t)?t.map(n=>n*e):t*e,Tn=(t,e)=>H(t)?t.reduce((n,i,r)=>n+i*e[r],0):t*e,Aa=Sc((t,e)=>t-e),Td={reflect:(t,e)=>Aa(t,ci(e,2*Tn(e,t))),refract:(t,e,n)=>{const i=n,r=Tn(e,t),s=1-i*i*(1-r*r);return s<0?$t(t):Aa(ci(t,i),ci(e,i*r+Math.sqrt(s)))},faceForward:(t,e,n)=>Tn(n,e)<0?t:ci(t,-1),determinant:t=>wc(t),transpose:t=>$d(t),length:t=>H(t)?Math.sqrt(Tn(t,t)):Math.abs(t),dot:(t,e)=>t.reduce((n,i,r)=>n+i*e[r],0),distance:(t,e)=>H(t)?Math.sqrt(t.reduce((n,i,r)=>{const s=i-e[r];return n+s*s},0)):Math.abs(t-e),normalize:t=>{const e=t,n=Math.sqrt(Tn(e,e));return e.map(i=>i/n)},cross:(t,e)=>{const n=t,i=e;return[n[1]*i[2]-n[2]*i[1],n[2]*i[0]-n[0]*i[2],n[0]*i[1]-n[1]*i[0]]},any:t=>t.some(e=>e===!0),all:t=>t.every(e=>e===!0),countOneBits:ie(t=>{let e=t>>>0,n=0;for(;e!==0;)e&=e-1,n++;return n}),countLeadingZeros:ie(t=>Math.clz32(t>>>0)),countTrailingZeros:ie(t=>{const e=t>>>0;return e===0?32:31-Math.clz32(e&-e)}),"~":t=>nn("~",[t],"u32"),reverseBits:t=>nn("reverseBits",[t],"u32"),firstLeadingBit:t=>nn("firstLeadingBit",[t],"u32"),firstTrailingBit:t=>nn("firstTrailingBit",[t],"u32"),extractBits:(t,e,n)=>nn("extractBits",[t,e,n],"u32"),insertBits:(t,e,n,i)=>nn("insertBits",[t,e,n,i],"u32"),absU:t=>t,dotI:(t,e)=>{const n=t,i=e;return n.reduce((r,s,a)=>r+Math.imul(s,i[a])|0,0)},dotU:(t,e)=>{const n=t,i=e;return n.reduce((r,s,a)=>r+Math.imul(s,i[a])>>>0,0)>>>0},dot4U8Packed:(t,e)=>{const n=t>>>0,i=e>>>0;let r=0;for(const s of[0,8,16,24])r=r+(n>>>s&255)*(i>>>s&255)>>>0;return r>>>0},dot4I8Packed:(t,e)=>{const n=t>>>0,i=e>>>0;let r=0;for(const s of[0,8,16,24]){const a=Math.imul((n>>>s&255)<<24>>24,(i>>>s&255)<<24>>24);r=r+a|0}return r|0},f32:t=>Number(t),f64:t=>Number(t),f64Guard:()=>1,f64FromParts:(t,e)=>t+e,f64Parts:t=>{const e=Math.fround(t);return[e,Math.fround(t-e)]},i32:t=>Math.trunc(t)|0,u32:t=>Math.trunc(t)>>>0,bitcastVec2U32:ie(Mn),bitcastVec3U32:ie(Mn),bitcastVec4U32:ie(Mn),bitcastVec2F32:ie(ai),bitcastVec3F32:ie(ai),bitcastVec4F32:ie(ai),bitcastU32:t=>Mn(t),bitcastF32:t=>ai(t),__f64Hi:t=>(tn.setFloat64(0,t,!0),tn.getUint32(4,!0)),__f64Lo:t=>(tn.setFloat64(0,t,!0),tn.getUint32(0,!0)),__f64FromWords:(t,e)=>(tn.setUint32(4,t>>>0,!0),tn.setUint32(0,e>>>0,!0),tn.getFloat64(0,!0)),__f64ToI32:t=>{const e=t;return Number.isNaN(e)?0:Math.min(2147483647,Math.max(-2147483648,Math.trunc(e)))},quantizeToF16:oi,quantizeToF16Vec2:oi,quantizeToF16Vec3:oi,quantizeToF16Vec4:oi,unpack4x8unorm:t=>{const e=t>>>0;return[e&255,e>>>8&255,e>>>16&255,e>>>24&255].map(n=>n/255)},unpack4xU8:t=>{const e=t>>>0;return[e&255,e>>>8&255,e>>>16&255,e>>>24&255]},unpack4xI8:t=>{const e=t>>>0;return[0,8,16,24].map(n=>(e>>>n&255)<<24>>24)},pack4xU8:t=>t.reduce((e,n,i)=>e|(n&255)<<8*i,0)>>>0,pack4xI8:t=>t.reduce((e,n,i)=>e|(n&255)<<8*i,0)>>>0,pack4xU8Clamp:t=>t.reduce((e,n,i)=>e|Ta(n,0,255)<<8*i,0)>>>0,pack4xI8Clamp:t=>t.reduce((e,n,i)=>e|(Ta(n,-128,127)&255)<<8*i,0)>>>0,pack4x8unorm:t=>{const e=t,n=i=>Math.round(Math.fround(Math.max(0,Math.min(1,i))*255))&255;return(n(e[0])|n(e[1])<<8|n(e[2])<<16|n(e[3])<<24)>>>0},pack4x8snorm:t=>{const e=t,n=i=>Math.round(Math.fround(Ln(-1,Gn(1,i))*127))&255;return(n(e[0])|n(e[1])<<8|n(e[2])<<16|n(e[3])<<24)>>>0},unpack4x8snorm:t=>{const e=t>>>0;return[e&255,e>>>8&255,e>>>16&255,e>>>24&255].map(n=>Math.max((n<<24>>24)/127,-1))},pack2x16float:t=>{const e=t;return(Pi(e[0])|Pi(e[1])<<16)>>>0},unpack2x16float:t=>{const e=t>>>0;return[Oi(e&65535),Oi(e>>>16)]},pack2x16unorm:t=>{const e=t,n=i=>Math.round(Math.fround(Math.max(0,Math.min(1,i))*65535))&65535;return(n(e[0])|n(e[1])<<16)>>>0},unpack2x16unorm:t=>{const e=t>>>0;return[(e&65535)/65535,(e>>>16)/65535]},pack2x16snorm:t=>{const e=t,n=i=>Math.round(Math.fround(Math.max(-1,Math.min(1,i))*32767))&65535;return(n(e[0])|n(e[1])<<16)>>>0},unpack2x16snorm:t=>{const e=t>>>0,n=i=>Math.max((i<<16>>16)/32767,-1);return[n(e&65535),n(e>>>16)]},workgroupUniformLoad:t=>t,subgroupAdd:t=>t,subgroupMul:t=>t,subgroupMin:t=>t,subgroupMax:t=>t,subgroupAnd:t=>t,subgroupOr:t=>t,subgroupXor:t=>t,subgroupInclusiveAdd:t=>t,subgroupInclusiveMul:t=>t,subgroupExclusiveAdd:$t,subgroupExclusiveMul:t=>H(t)?t.map(()=>1):1,subgroupAll:t=>t,subgroupAny:t=>t,subgroupBallot:t=>[t?1:0,0,0,0],subgroupElect:()=>!0,subgroupBroadcast:t=>t,subgroupBroadcastFirst:t=>t,subgroupShuffle:t=>t,subgroupShuffleDown:t=>t,subgroupShuffleUp:t=>t,subgroupShuffleXor:t=>t,arrayLength:t=>t.length,push:(t,e)=>gd(t,e),...xd,collectionAdd:(t,e)=>{t.add(e)},collectionSet:(t,e,n)=>{t.set(e,gn(n))},collectionHas:(t,e)=>t.has(e),collectionGet:(t,e)=>gn(t.get(e)),collectionSize:t=>t.size},as={sin:{lane:t=>Ye.sinF64(t),vector:0},cos:{lane:t=>Ye.cosF64(t),vector:0},tan:{lane:t=>Ye.tanF64(t),vector:0},asin:{lane:t=>Ye.asinF64(t),vector:0},acos:{lane:t=>Ye.acosF64(t),vector:0},atan:{lane:t=>Ye.atanF64(t),vector:0},sinh:{lane:t=>Ye.sinhF64(t),vector:0},cosh:{lane:t=>Ye.coshF64(t),vector:0},tanh:{lane:t=>Ye.tanhF64(t),vector:0},asinh:{lane:t=>Ye.asinhF64(t),vector:0},acosh:{lane:t=>Ye.acoshF64(t),vector:0},atanh:{lane:t=>Ye.atanhF64(t),vector:0},exp:{lane:t=>Ye.expF64(t),vector:0},log:{lane:t=>Ye.logF64(t),vector:0},log2:{lane:t=>Ye.log2F64(t),vector:0},sqrt:{lane:Math.sqrt,vector:0},exp2:{lane:t=>Ye.exp2F64(t),vector:0},inverseSqrt:{lane:t=>1/Math.sqrt(t),vector:0},trunc:{lane:Math.trunc,vector:0},round:{lane:xc,vector:0},floor:{lane:Math.floor,vector:0},ceil:{lane:Math.ceil,vector:0},abs:{lane:Math.abs,vector:0},sign:{lane:Math.sign,vector:0},radians:{lane:t=>t*Math.PI/180,vector:0},degrees:{lane:t=>t*180/Math.PI,vector:0},fract:{lane:si.fract,vector:0},saturate:{lane:si.saturate,vector:0},atan2:{lane:(t,e)=>Ye.atan2F64(t,e),vector:0},mod:{lane:(t,e)=>t-e*Math.floor(t/e),vector:0},pow:{lane:(t,e)=>Ye.powF64(t,e),vector:0},ldexp:{lane:(t,e)=>Ye.ldexpF64(t,e),vector:0},fma:{lane:(t,e,n)=>Math.fround(t*e+n),vector:0},min:{lane:Gn,vector:"any"},max:{lane:Ln,vector:"any"},clamp:{lane:si.clamp,vector:0},mix:{lane:(t,e,n)=>t+(e-t)*n,vector:"any"},smoothstep:{lane:(t,e,n)=>{const i=t===e?+(n>t):Math.max(0,Math.min(1,(n-t)/(e-t)));return i*i*(3-2*i)},vector:2},step:{lane:si.step,vector:1}},X=as;function Ea(t,e,n){return H(e)&&H(n)?e.map((i,r)=>t(i,n[r])):H(e)?e.map(i=>t(i,n)):n.map(i=>t(e,i))}function Ad(t,e,n){const i=X.clamp.lane;if(H(t)){const r=H(e)?e:null,s=H(n)?n:null;return t.map((a,o)=>i(a,r?r[o]:e,s?s[o]:n))}return i(t,e,n)}function Ed(t,e,n){const i=X.mix.lane;if(H(t)||H(e)||H(n)){const r=(H(t)?t:H(e)?e:n).length,s=(a,o)=>H(a)?a[o]:a;return Array.from({length:r},(a,o)=>i(s(t,o),s(e,o),s(n,o)))}return i(t,e,n)}const $c={...Td,ldexp:Sc(X.ldexp.lane),__fround:ie(Math.fround),sin:ie(X.sin.lane),cos:ie(X.cos.lane),tan:ie(X.tan.lane),asin:ie(X.asin.lane),acos:ie(X.acos.lane),atan:ie(X.atan.lane),sinh:ie(X.sinh.lane),cosh:ie(X.cosh.lane),tanh:ie(X.tanh.lane),asinh:ie(X.asinh.lane),acosh:ie(X.acosh.lane),atanh:ie(X.atanh.lane),exp:ie(X.exp.lane),log:ie(X.log.lane),log2:ie(X.log2.lane),sqrt:ie(X.sqrt.lane),exp2:ie(X.exp2.lane),inverseSqrt:ie(X.inverseSqrt.lane),trunc:ie(X.trunc.lane),round:ie(X.round.lane),floor:ie(X.floor.lane),ceil:ie(X.ceil.lane),abs:ie(X.abs.lane),sign:ie(X.sign.lane),radians:ie(X.radians.lane),degrees:ie(X.degrees.lane),atan2:(t,e)=>H(t)?t.map((n,i)=>X.atan2.lane(n,H(e)?e[i]:e)):X.atan2.lane(t,e),mod:(t,e)=>{const n=X.mod.lane;return H(t)?t.map((i,r)=>n(i,H(e)?e[r]:e)):n(t,e)},min:(t,e)=>H(t)||H(e)?Ea(X.min.lane,t,e):X.min.lane(t,e),max:(t,e)=>H(t)||H(e)?Ea(X.max.lane,t,e):X.max.lane(t,e),clamp:(t,e,n)=>Ad(t,e,n),saturate:ie(X.saturate.lane),mix:(t,e,n)=>Ed(t,e,n),smoothstep:(t,e,n)=>{const i=X.smoothstep.lane;return H(n)?n.map((r,s)=>i(H(t)?t[s]:t,H(e)?e[s]:e,r)):i(t,e,n)},step:(t,e)=>{const n=X.step.lane;return H(e)?e.map((i,r)=>n(H(t)?t[r]:t,i)):n(t,e)},pow:(t,e)=>H(t)?t.map((n,i)=>X.pow.lane(n,H(e)?e[i]:e)):X.pow.lane(t,e),fract:ie(X.fract.lane),fma:(t,e,n)=>{const i=X.fma.lane,r=(s,a)=>H(s)?s[a]:s;return H(t)?t.map((s,a)=>i(s,r(e,a),r(n,a))):i(t,e,n)}},Ye=vd({B:$c,L:as,intDiv:rs,intRem:ss}),Pd=(t,e)=>e==="f32"?t:H(t)?t.map(n=>ut(n,e)):ut(t,e),Tc=t=>Number.isNaN(t)?0:Math.min(4294967040,Math.max(0,Math.trunc(t))),Ac=t=>Number.isNaN(t)?0:Math.min(2147483520,Math.max(-2147483648,Math.trunc(t))),Ec=(t,e,n)=>e===n?t:n==="u32"?e==="f32"||e==="f64"?Tc(t):t>>>0:n==="i32"?e==="f32"||e==="f64"?Ac(t):t|0:Number(t),Od=(t,e,n)=>e===n?t:t.map(i=>Ec(i,e,n)),Md={textureSample:()=>[0,0,0,1],textureSampleLevel:()=>[0,0,0,1],fwidth:$t,dpdx:$t,dpdy:$t,fwidthCoarse:$t,fwidthFine:$t,dpdxCoarse:$t,dpdxFine:$t,dpdyCoarse:$t,dpdyFine:$t,textureLoad:()=>[0,0,0,1],textureLoadU:()=>[0,0,0,1],textureLoad3dU:()=>[0,0,0,1],textureLoadArrayU:()=>[0,0,0,1],textureNumLayersStorage:()=>1,textureSampleArray:()=>[0,0,0,1],textureSampleLevelArray:()=>[0,0,0,1],textureLoadArray:()=>[0,0,0,1],textureSampleBias:()=>[0,0,0,1],textureSampleBiasArray:()=>[0,0,0,1],textureSampleGrad:()=>[0,0,0,1],textureSampleGradArray:()=>[0,0,0,1],textureSampleCubeArray:()=>[0,0,0,1],textureSampleLevelCubeArray:()=>[0,0,0,1],textureSampleBiasCubeArray:()=>[0,0,0,1],textureSampleGradCubeArray:()=>[0,0,0,1],textureGather:()=>[0,0,0,1],textureGatherArray:()=>[0,0,0,1],textureGatherDepth:()=>[1,1,1,1],textureGatherDepthArray:()=>[1,1,1,1],textureSampleCompare:()=>1,textureSampleCompareArray:()=>1,textureSampleCompareLevel:()=>1,textureSampleCompareLevelArray:()=>1,textureSampleCompareCube:()=>1,textureSampleCompareLevelCube:()=>1,textureSampleCompareCubeArray:()=>1,textureSampleCompareLevelCubeArray:()=>1,textureGatherCompare:()=>[1,1,1,1],textureGatherCompareArray:()=>[1,1,1,1],textureDimensions:()=>[1,1],textureDimensions3d:()=>[1,1,1],textureDimensions1d:()=>1,textureLoadMs:()=>[0,0,0,1],textureLoadDepthMs:()=>1,textureDimensionsMs:()=>[1,1],textureNumSamples:()=>1,textureNumLayers:()=>1,textureStore:()=>0};function Cd(t,e,n,i="f32"){return H(e)&&H(n)?e.map((r,s)=>ri(t,r,n[s],i)):H(e)?e.map(r=>ri(t,r,n,i)):H(n)?n.map(r=>ri(t,e,r,i)):ri(t,e,n,i)}function Pa(t,e,n,i){switch(t){case"<":return e<n;case">":return e>n;case"<=":return e<=n;case">=":return e>=n;case"==":return i?Math.fround(e)===Math.fround(n):e===n;case"!=":return i?Math.fround(e)!==Math.fround(n):e!==n}}function Vd(t,e,n,i){return H(e)&&H(n)?e.map((r,s)=>Pa(t,r,n[s],i)):Pa(t,e,n,i)}function Fd(t,e,n){const i=e,r=n;return t.map((s,a)=>s?i[a]:r[a])}const Id=t=>new Error(`typeshade/cpu: ${t}() waits for the other invocations of the workgroup, which a direct call has none of; run the entry with dispatch(name, workgroups)`),Ft=256,Hh=64;function Dd(t,e,n){if(t.length===0)return;let i=Oa(t,e,n);for(;i.length>1;)i=Oa(i,e,n);return i[0]}function Oa(t,e,n){const i=[],r=new Array(Ft);for(let s=0;s<t.length;s+=Ft){for(let a=0;a<Ft;a++)r[a]=s+a<t.length?t[s+a]:n();for(let a=Ft>>1;a>0;a>>=1)for(let o=0;o<a;o++)r[o]=e(r[o],r[o+a]);i.push(r[0])}return i}function Yh(t,e){if(e==="bool")return t==="&";if(e==="f32"&&(t==="min"||t==="max"))return t==="min"?Dn:-Dn;const n=e==="f32"||e==="f64"||e==="f16";switch(t){case"+":return n?-0:0;case"*":return 1;case"|":case"^":return 0;case"&":return e==="u32"?4294967295:-1;case"min":return n?1/0:e==="u32"?4294967295:2147483647;case"max":return n?-1/0:e==="u32"?0:-2147483648}}const Ma=/^(0|[1-9]\d*)$/;class Bd{constructor(e,n){this.arrays=e,this.f32=n,this.part=e.map(()=>new Map),this.bags=e.map(()=>new Map),this.views=e.map((i,r)=>this.viewOf(i,r))}arrays;f32;part;bags;views;iter=0;get contributions(){let e=0;for(const n of this.bags)for(const i of n.values())e+=i.pos.length;return e}view(e){return this.views[e]}real(e){return this.arrays[e]}viewOf(e,n){return new Proxy(e,{get:(i,r)=>typeof r=="string"&&Ma.test(r)?this.get(n,Number(r)):Reflect.get(i,r),set:(i,r,s)=>(typeof r=="string"&&Ma.test(r)?this.put(n,Number(r),s):Reflect.set(i,r,s),!0)})}get(e,n){return this.part[e].get(n)??-0}put(e,n,i){this.part[e].set(n,i)}end(){this.arrays.forEach((e,n)=>{for(const[i,r]of this.part[n]){let s=this.bags[n].get(i);s===void 0&&this.bags[n].set(i,s={pos:[],val:[]}),s.pos.push(this.iter),s.val.push(r)}this.part[n].clear()}),this.iter++}finish(){this.arrays.forEach((e,n)=>{for(const[i,r]of this.bags[n]){const s=Rd(r,this.iter,this.f32);e[i]=this.f32?Math.fround(e[i]+s):e[i]+s}this.bags[n].clear()})}}const dn=new Array(Ft);function Rd(t,e,n){let i=t.pos,r=t.val,s=e;do{const a=[],o=[];for(let c=0;c<i.length;){const l=Math.floor(i[c]/Ft);for(dn.fill(void 0);c<i.length&&Math.floor(i[c]/Ft)===l;c++)dn[i[c]-l*Ft]=r[c];for(let u=Ft>>1;u>0;u>>=1)for(let d=0;d<u;d++){const p=dn[d+u];if(p===void 0)continue;const m=dn[d];dn[d]=m===void 0?p:n?Math.fround(m+p):m+p}const f=dn[0];f!==void 0&&(a.push(l),o.push(f))}i=a,r=o,s=Math.ceil(s/Ft)}while(s>1);return r[0]}function Wd(t){return new Proxy([],{get:(e,n,i)=>typeof n=="string"&&/^\d+$/.test(n)?gn(t):Reflect.get(e,n,i)})}function Gd(t){return{applyBin:Cd,matVec:bd,matMul:kd,matVecShaped:bc,matMulShaped:kc,vecMatShaped:wd,matColumn:zd,matTransposeShaped:zc,setMatColumn:Sd,B:$c,L:as,bindings:{},overrides:t?.overrides??{},vars:{},F:{},splat:(e,n)=>new Array(e).fill(n),swiz:(e,n)=>n.map(i=>e[i]),negVec:e=>e.map(n=>-n),wrap:Pd,cmpVec:Vd,bit:(e,n,i)=>nn(e,i,n),selVec:Fd,u32Sat:Tc,i32Sat:Ac,atomicAt:(e,n,i,r,s,a)=>{const o=n,c=Sa(e,o[i],r,s,a);return e!=="atomicLoad"&&(o[i]=c.next),c.result},atomicRef:(e,n,i,r,s,a)=>{const o=Sa(e,n(),r,s,a);return e!=="atomicLoad"&&i(o.next),o.result},barrier:e=>{throw Id(e)},clone:gn,absent:Wd,inout:dd,cvt:Ec,cvtVec:Od,tree:Dd,scatter:(e,n)=>new Bd(e,n),intDiv:rs,intRem:ss,gpuStub:(e,...n)=>{const i=$u(e,n);if(i!==void 0)return i;if(!(t?.gpuStubs??!1))throw new Error(`typeshade/cpu: '${e}' is not supported yet on the CPU tier (Rule 8.24); pass compileModule(m, { gpuStubs: true }) to accept placeholder values (X-GIS #763 O3)`);return Md[e](...n)},invocation:void 0,console(e,n,i,r,s){t?.consoleSink?.({method:e,args:Rc(n,r,s),span:typeof i=="string"?JSON.parse(i):i,...this.invocation!==void 0?{invocation:[...this.invocation]}:{}})}}}const Pc={i32:[-2147483648,2147483647],u32:[0,4294967295]};function Oc(t,e){if(typeof e!="number")return`got ${It(e)}`;if(t==="f32"||t==="f64")return;const[n,i]=Pc[t];if(!Number.isInteger(e)||e<n||e>i)return`got ${e}, which is not a whole number in the ${t} range`}function It(t){return t===null?"null":Array.isArray(t)?`an array of length ${t.length}`:ArrayBuffer.isView(t)?`a ${t.constructor.name}`:typeof t=="object"?"an object":typeof t=="string"?`the string ${JSON.stringify(t)}`:`${typeof t} ${String(t)}`}function Ca(t,e){if(typeof t!="object"||t===null||typeof t.length!="number")return`got ${It(t)}`;const n=t;return n.length!==e?Array.isArray(t)?`got ${It(t)}`:`got ${It(t)} of length ${n.length}`:n}class rt{constructor(e,n){this.path=e,this.problem=n}path;problem}function Ld(t,e,n,i){const r=new Array(e);if(n==="f32")for(let s=0;s<e;s++){const a=t[s];if(typeof a!="number")throw new rt(`${i}[${s}]`,`got ${It(a)}`);r[s]=Math.fround(a)}else if(n==="bool")for(let s=0;s<e;s++){const a=t[s];if(typeof a!="boolean")throw new rt(`${i}[${s}]`,`got ${It(a)}`);r[s]=a}else for(let s=0;s<e;s++){const a=t[s],o=Oc(n,a);if(o!==void 0)throw new rt(`${i}[${s}]`,o);r[s]=a}return r}function _i(t,e,n){switch(t.k){case"num":{const i=Oc(t.t,e);if(i!==void 0)throw new rt(n,i);return t.t==="f32"?Math.fround(e):e}case"bool":if(typeof e!="boolean")throw new rt(n,`got ${It(e)}`);return e;case"key":{const i=typeof e=="string"?t.m.indexOf(e):-1;if(i<0)throw new rt(n,`got ${It(e)}, which is not one of ${t.s}`);return i}case"void":throw new rt(n,"void takes no value");case"vec":case"mat":{const i=t.k==="vec"?t.n:t.c*t.r,r=Ca(e,i);if(typeof r=="string")throw new rt(n,r);return Ld(r,i,t.e,n)}case"arr":{const i=Ca(e,t.n);if(typeof i=="string")throw new rt(n,i);const r=[];for(let s=0;s<t.n;s++)r.push(_i(t.e,i[s],`${n}[${s}]`));return r}case"rec":{if(typeof e!="object"||e===null||Array.isArray(e))throw new rt(n,`got ${It(e)}`);const i=e,r=Object.keys(i).find(a=>!t.m.includes(a));if(r!==void 0)throw new rt(`${n}.${r}`,`the key is none of ${t.m.map(a=>JSON.stringify(a)).join(" | ")}`);const s=[];for(const a of t.m){if(!(a in i))throw new rt(`${n}.${a}`,"the key is missing");s.push(_i(t.e,i[a],`${n}.${a}`))}return s}case"struct":{if(typeof e!="object"||e===null||Array.isArray(e))throw new rt(n,`got ${It(e)}`);const i=e,r={};for(const[s,a]of t.f){if(!(s in i))throw new rt(`${n}.${s}`,no(s));r[cn(s)]=_i(a,i[s],`${n}.${s}`)}return r}}}function Ud(t,e){if(t==="bool")return typeof e=="boolean";if(typeof e!="number")return!1;if(t==="f32"||t==="f64")return!0;const[n,i]=Pc[t];return Number.isInteger(e)&&e>=n&&e<=i}function Nd(t,e){switch(t.k){case"num":return t.t==="f32"?typeof e=="number"?Math.fround(e):void 0:Ud(t.t,e)?e:void 0;case"bool":return typeof e=="boolean"?e:void 0;default:return}}function jd(t){if(!(typeof t!="object"||t===null))for(const e of jr){const n=e(t);if(n!==void 0)return n}}function qd(t,e,n,i){const r=`${t}(): parameter "${e}" (${n.s}) takes no ${i} here; pass plain data`;return n.k==="mat"&&n.e==="f64"?`${r}: a matrix of f64 takes plain data only (change 0138, Amendment A13, Q12).`:`${r} (change 0138, R2; Amendment A10, Q-C).`}function Va(t,e,n,i){const r=Nd(n,i);if(r!==void 0)return r;try{return _i(n,i,"")}catch(s){if(!(s instanceof rt))throw s;const a=jd(i);if(a!==void 0)throw new TypeError(qd(t,e,n,a));const o=s.path===""?"":`at ${s.path}, `;throw new TypeError(`${t}(): parameter "${e}" (${n.s}): ${o}${s.problem}.`)}}function mi(t,e){switch(t.k){case"num":case"bool":return e;case"key":return t.m[e];case"void":return;case"vec":case"mat":{if(!Array.isArray(e))return Array.from(e);const n=new Array(e.length);for(let i=0;i<e.length;i++)n[i]=e[i];return n}case"arr":return Array.from(e,n=>mi(t.e,n));case"rec":{const n=e,i={};return t.m.forEach((r,s)=>i[r]=mi(t.e,n[s])),i}case"struct":{const n=e,i={};for(const[r,s]of t.f)i[r]=mi(s,n[cn(r)]);return i}}}function Vr(t,e,n){switch(t.k){case"arr":return Array.from(e,i=>Vr(t.e,i,n));case"rec":{const i=e,r={};return t.m.forEach((s,a)=>r[s]=Vr(t.e,i[a],n)),r}case"struct":{const i=n.get(t.s),r=i===void 0?{}:Object.create(i);return Mc(r,t,e,n),r}default:return mi(t,e)}}function Mc(t,e,n,i){if(e.k!=="struct")return;const r=n,s=t;for(const[a,o]of e.f)s[a]=Vr(o,r[cn(a)],i)}function Hd(t,e,n,i,r){Yd(n.n,n.p.length,r.length);const s=[];n.o!==void 0&&n.c===void 0&&s.push(Va(n.n,"this",n.o,i));for(let o=0;o<n.p.length;o++){const[c,l]=n.p[o];s.push(Va(n.n,c,l,r[o]))}t.F.$initPrivates?.();const a=n.fn===void 0?n.z:t.F[n.fn](...s);{Mc(i,n.o,a,e);return}}function Yd(t,e,n){if(n!==e)throw new TypeError(`${t}() takes ${e} argument${e===1?"":"s"}; got ${n}.`)}function Kd(t){Dr(t,"CPU")}const Xd=(function(t){const e=Math.fround,n=t.L.exp.lane,i=t.L.max.lane,r=t.L.abs.lane,s=t.L.sqrt.lane,a=t.B.f32;return t.bindings.A={rayleigh:new Array(3).fill(0),rayleighHeight:0,ozone:new Array(3).fill(0),mieHeight:0,solar:new Array(3).fill(0),mieScattering:0,sunDir:new Array(3).fill(0),mieExtinction:0,mieG:0,bottom:0,top:0,sunCosRadius:0,sunSolidAngle:0,observer:0,tile:new Array(2).fill(0)},t.bindings.sunOut=t.absent(new Array(4).fill(0)),t.F={density:function(o){let c,l,f,u;return c=e(o[0]),l=e(o[1]),f=e(o[2]),u=e(e(Math.sqrt(0+c*c+l*l+f*f))-t.bindings.A.bottom),[e(n(e(e(-u)/t.bindings.A.rayleighHeight))),e(n(e(e(-u)/t.bindings.A.mieHeight))),e(i(e(1-e(e(r(e(u-25e3)))/15e3)),0))]},sphereExit:function(o,c,l){let f,u,d,p,m,x,S,v,T;return f=e(o[0]),u=e(o[1]),d=e(o[2]),p=e(c[0]),m=e(c[1]),x=e(c[2]),S=e(l),v=e(0+f*p+u*m+d*x),T=e(e(0+f*f+u*u+d*d)-e(S*S)),e(e(-v)+e(s(e(i(e(e(v*v)-T),0)))))},hitsGround:function(o,c){let l,f,u,d,p,m,x,S;return l=e(o[0]),f=e(o[1]),u=e(o[2]),d=e(c[0]),p=e(c[1]),m=e(c[2]),x=e(0+l*d+f*p+u*m),S=e(e(0+l*l+f*f+u*u)-e(t.bindings.A.bottom*t.bindings.A.bottom)),x<0&&e(e(x*x)-S)>0},opticalDepth:function(o,c,l){let f,u,d,p,m,x,S,v,T,w,F,E,B,me,J;for(f=e(o[0]),u=e(o[1]),d=e(o[2]),p=e(c[0]),m=e(c[1]),x=e(c[2]),S=e(t.F.sphereExit([f,u,d],[p,m,x],t.bindings.A.top)),v=e(S/e(a(l))),T=[0,0,0],w=0;w<l;w=w+1|0)T=(J=(F=T,me=(B=t.F.density((E=e(e(e(a(w))+.5)*v),[e(f+e(p*E)),e(u+e(m*E)),e(d+e(x*E))])),[e(B[0]),e(B[1]),e(B[2])]),[F[0]+me[0],F[1]+me[1],F[2]+me[2]]),[e(J[0]),e(J[1]),e(J[2])]);return[e(T[0]*v),e(T[1]*v),e(T[2]*v)]},extinction:function(o){let c,l,f;return c=e(o[0]),l=e(o[1]),f=e(o[2]),[e(n(e(-e(e(e(t.bindings.A.rayleigh[0]*c)+e(e(t.bindings.A.mieExtinction)*l))+e(t.bindings.A.ozone[0]*f))))),e(n(e(-e(e(e(t.bindings.A.rayleigh[1]*c)+e(e(t.bindings.A.mieExtinction)*l))+e(t.bindings.A.ozone[1]*f))))),e(n(e(-e(e(e(t.bindings.A.rayleigh[2]*c)+e(e(t.bindings.A.mieExtinction)*l))+e(t.bindings.A.ozone[2]*f)))))]},sunTransmittance:function(){let o,c,l,f,u,d;return o=[0,e(t.bindings.A.bottom+t.bindings.A.observer),0],d=(f=(l=t.F.extinction((c=t.F.opticalDepth(o,t.bindings.A.sunDir,48),[e(c[0]),e(c[1]),e(c[2])])),[e(l[0]),e(l[1]),e(l[2])]),u=t.F.hitsGround(o,t.bindings.A.sunDir)?0:1,[f[0]*u,f[1]*u,f[2]*u]),[e(d[0]),e(d[1]),e(d[2])]},sunProbe:function(){let o,c,l;t.bindings.sunOut[0]=(l=(c=(o=t.F.sunTransmittance(),[e(o[0]),e(o[1]),e(o[2])]),[c[0],c[1],c[2],1]),[e(l[0]),e(l[1]),e(l[2]),e(l[3])])}},{F:t.F,C:{},$:t}})(Gd({consoleSink:Kd})),Jd={schema:4,compiler:"0.1.0",wgsl:`const PI: f32 = 3.14159265358979;

struct Atmosphere {
  rayleigh: vec3<f32>,
  rayleighHeight: f32,
  ozone: vec3<f32>,
  mieHeight: f32,
  solar: vec3<f32>,
  mieScattering: f32,
  sunDir: vec3<f32>,
  mieExtinction: f32,
  mieG: f32,
  bottom: f32,
  top: f32,
  sunCosRadius: f32,
  sunSolidAngle: f32,
  observer: f32,
  tile: vec2<f32>,
}

@group(0) @binding(0) var<uniform> A: Atmosphere;
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var skySmp: sampler;
@group(0) @binding(3) var skyOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<storage, read_write> sunOut: array<vec4<f32>>;

fn _smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32 {
  return select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi));
}

fn density(p: vec3<f32>) -> vec3<f32> {
  let h = (length(p) - A.bottom);
  let _lc0 = (-h);
  return vec3<f32>(exp((_lc0 / A.rayleighHeight)), exp((_lc0 / A.mieHeight)), max((1.0 - (abs((h - 25000.0)) / 15000.0)), 0.0));
}

fn sphereExit(p: vec3<f32>, d: vec3<f32>, radius: f32) -> f32 {
  let b = dot(p, d);
  let c = (dot(p, p) - (radius * radius));
  return ((-b) + sqrt(max(((b * b) - c), 0.0)));
}

fn hitsGround(p: vec3<f32>, d: vec3<f32>) -> bool {
  let b = dot(p, d);
  let c = (dot(p, p) - (A.bottom * A.bottom));
  return ((b < 0.0) && (((b * b) - c) > 0.0));
}

fn opticalDepth(p: vec3<f32>, d: vec3<f32>, steps: i32) -> vec3<f32> {
  let reach = sphereExit(p, d, A.top);
  let step_ = (reach / f32(steps));
  var sum: vec3<f32> = vec3<f32>(0.0, 0.0, 0.0);
  for (var i: i32 = 0; (i < steps); i = (i + 1)) {
    sum += density((p + (d * ((f32(i) + 0.5) * step_))));
  }
  return (sum * step_);
}

fn extinction(depth: vec3<f32>) -> vec3<f32> {
  return exp((-(((A.rayleigh * depth.x) + (vec3<f32>(A.mieExtinction) * depth.y)) + (A.ozone * depth.z))));
}

fn scattered(dir: vec3<f32>) -> vec3<f32> {
  let _licm0 = A.sunDir;
  let eye = vec3<f32>(0.0, (A.bottom + A.observer), 0.0);
  let reach = sphereExit(eye, dir, A.top);
  let mu = dot(dir, _licm0);
  let _cse0 = vec3<f32>(0.0, 0.0, 0.0);
  var depth: vec3<f32> = _cse0;
  var sumR: vec3<f32> = _cse0;
  var sumM: vec3<f32> = _cse0;
  let _cse1 = f32(24.0);
  for (var i: i32 = 0; (i < 24); i = (i + 1)) {
    let a = (reach * pow((f32(i) / _cse1), 2.0));
    let b = (reach * pow((f32((i + 1)) / _cse1), 2.0));
    let step_ = (b - a);
    let p = (eye + (dir * (0.5 * (a + b))));
    let here = density(p);
    let _gv1 = (here * (0.5 * step_));
    depth += _gv1;
    let lit = select(1.0, 0.0, hitsGround(p, _licm0));
    let through = (extinction((depth + opticalDepth(p, _licm0, 8))) * lit);
    sumR += (through * (here.x * step_));
    sumM += (through * (here.y * step_));
    depth += _gv1;
  }
  let _i0_g = A.mieG;
  let _lc0 = (_i0_g * _i0_g);
  let _gv0 = (1.0 + (mu * mu));
  let _i0ret = ((((3.0 / (8.0 * PI)) * (1.0 - _lc0)) * _gv0) / ((2.0 + _lc0) * pow(((1.0 + _lc0) - ((2.0 * _i0_g) * mu)), 1.5)));
  return (A.solar * (((A.rayleigh * sumR) * ((3.0 / (16.0 * PI)) * _gv0)) + ((vec3<f32>(A.mieScattering) * sumM) * _i0ret)));
}

fn directionOf(uv: vec2<f32>) -> vec3<f32> {
  let azimuth = ((uv.x * 2.0) * PI);
  let elevation = (((uv.y * uv.y) * 0.5) * PI);
  let _lc0 = cos(elevation);
  return vec3<f32>((_lc0 * cos(azimuth)), sin(elevation), (_lc0 * sin(azimuth)));
}

@compute @workgroup_size(8, 8)
fn skyBake(@builtin(global_invocation_id) gid: vec3<u32>) {
  let size = vec2<f32>(textureDimensions(skyOut));
  let at = (gid.xy + vec2<u32>(A.tile));
  let uv = vec2<f32>((f32(at.x) / size.x), (f32(at.y) / (size.y - 1.0)));
  textureStore(skyOut, at, vec4<f32>(scattered(directionOf(uv)), 1.0));
}

@compute @workgroup_size(1)
fn sunProbe() {
  let _i1_eye = vec3<f32>(0.0, (A.bottom + A.observer), 0.0);
  let _i1ret = (extinction(opticalDepth(_i1_eye, A.sunDir, 48)) * select(1.0, 0.0, hitsGround(_i1_eye, A.sunDir)));
  sunOut[0] = vec4<f32>(_i1ret, 1.0);
}

fn sunDisc(dir: vec3<f32>, sunIrradiance: vec3<f32>) -> vec3<f32> {
  return ((sunIrradiance / A.sunSolidAngle) * _smoothstep_f32((A.sunCosRadius - 0.000002), (A.sunCosRadius + 0.000002), dot(dir, A.sunDir)));
}

fn aerial(radiance: vec3<f32>, viewDirection: vec3<f32>, range: f32) -> vec3<f32> {
  let through = exp(((-(A.rayleigh + vec3<f32>(A.mieExtinction))) * range));
  let flat = normalize(vec3<f32>(viewDirection.x, 0.015, viewDirection.z));
  let _i2_size = vec2<f32>(textureDimensions(skyTex));
  let _i2_elevation = asin(clamp(flat.y, 0.0, 1.0));
  let _i2_u = (atan2(flat.z, flat.x) / (2.0 * PI));
  let _i2_v = sqrt((_i2_elevation / (0.5 * PI)));
  let _i2ret = textureSampleLevel(skyTex, skySmp, vec2<f32>(_i2_u, (((_i2_v * (_i2_size.y - 1.0)) + 0.5) / _i2_size.y)), 0.0).rgb;
  return ((radiance * through) + (_i2ret * (vec3<f32>(1.0, 1.0, 1.0) - through)));
}
`,bindings:[{name:"A",emitted:"A",emittedGlsl:"A",space:"uniform",group:0,binding:0,type:"struct:Atmosphere",resource:{resourceKind:"uniform-buffer",structName:"Atmosphere",structEmitted:"Atmosphere"},stages:["compute"],rule:"std140",layout:{kind:"struct",size:96,fields:[{name:"rayleigh",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"rayleighHeight",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"ozone",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieHeight",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"solar",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieScattering",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieExtinction",offset:60,layout:{kind:"scalar",type:"f32"}},{name:"mieG",offset:64,layout:{kind:"scalar",type:"f32"}},{name:"bottom",offset:68,layout:{kind:"scalar",type:"f32"}},{name:"top",offset:72,layout:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",offset:76,layout:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",offset:80,layout:{kind:"scalar",type:"f32"}},{name:"observer",offset:84,layout:{kind:"scalar",type:"f32"}},{name:"tile",offset:88,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"skyTex",emitted:"skyTex",emittedGlsl:"skyTex",space:"uniform",group:0,binding:1,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"unfilterable-float"},stages:[]},{name:"skySmp",emitted:"skySmp",space:"uniform",group:0,binding:2,type:"sampler",resource:{resourceKind:"sampler"},stages:[]},{name:"skyOut",emitted:"skyOut",emittedGlsl:"skyOut",space:"uniform",group:0,binding:3,type:"texture_storage_2d<rgba16float, write>",resource:{resourceKind:"storage-texture",textureDim:"2d",storageFormat:"rgba16float",storageAccess:"write-only"},stages:["compute"]},{name:"sunOut",emitted:"sunOut",emittedGlsl:"sunOut",space:"storage",group:0,binding:4,access:"read_write",type:"array<vec4<f32>>",resource:{resourceKind:"storage-buffer",glslDataTexture:"r32f"},stages:["compute"],rule:"std430",layout:{kind:"array",length:null,stride:16,element:{kind:"vector",size:4,type:"f32"}}}],entries:[{name:"skyBake",emitted:"skyBake",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"A",writes:!1},{name:"skyOut",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sky.shade.ts",line:101}},{name:"sunProbe",emitted:"sunProbe",stage:"compute",workgroupSize:[1,1,1],inputs:[],outputs:[],bindings:[{name:"A",writes:!1},{name:"sunOut",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sky.shade.ts",line:114}}],structs:[{name:"Atmosphere",emitted:"Atmosphere",fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>"},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32"},{name:"ozone",emitted:"ozone",type:"vec3<f32>"},{name:"mieHeight",emitted:"mieHeight",type:"f32"},{name:"solar",emitted:"solar",type:"vec3<f32>"},{name:"mieScattering",emitted:"mieScattering",type:"f32"},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>"},{name:"mieExtinction",emitted:"mieExtinction",type:"f32"},{name:"mieG",emitted:"mieG",type:"f32"},{name:"bottom",emitted:"bottom",type:"f32"},{name:"top",emitted:"top",type:"f32"},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32"},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32"},{name:"observer",emitted:"observer",type:"f32"},{name:"tile",emitted:"tile",type:"vec2<f32>"}],uniform:{name:"Atmosphere",emitted:"Atmosphere",size:96,align:16,fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"ozone",emitted:"ozone",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieHeight",emitted:"mieHeight",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"solar",emitted:"solar",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieScattering",emitted:"mieScattering",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieExtinction",emitted:"mieExtinction",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"mieG",emitted:"mieG",type:"f32",offset:64,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"bottom",emitted:"bottom",type:"f32",offset:68,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"top",emitted:"top",type:"f32",offset:72,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"observer",emitted:"observer",type:"f32",offset:84,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:88,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"Atmosphere",emitted:"Atmosphere",size:96,align:16,fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"ozone",emitted:"ozone",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieHeight",emitted:"mieHeight",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"solar",emitted:"solar",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieScattering",emitted:"mieScattering",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieExtinction",emitted:"mieExtinction",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"mieG",emitted:"mieG",type:"f32",offset:64,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"bottom",emitted:"bottom",type:"f32",offset:68,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"top",emitted:"top",type:"f32",offset:72,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"observer",emitted:"observer",type:"f32",offset:84,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:88,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}}],overrides:[],features:[],gl:{computes:{skyBake:{entry:"skyBake",layout:{width:2048,layerRows:2048},vertex:`#version 300 es
precision highp float;
precision highp int;
precision highp usampler2DArray;

const float PI = 3.14159265358979;
uint _phx_pc = 0u;
vec2 _phv0_size = vec2(0.0);
uvec2 _phv1_at = uvec2(0u);
vec2 _phv2_uv = vec2(0.0);
ivec2 _phv3_c = ivec2(0);
vec4 _phv4_v = vec4(0.0);
uint _phx_t0 = 0u;
uint[16] _phx_la = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint[16] _phx_lv = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint _phx_ln = 0u;
uint _phx_wg = 0u;
layout(std140) uniform Atmosphere {
  vec3 rayleigh;
  float rayleighHeight;
  vec3 ozone;
  float mieHeight;
  vec3 solar;
  float mieScattering;
  vec3 sunDir;
  float mieExtinction;
  float mieG;
  float bottom;
  float top;
  float sunCosRadius;
  float sunSolidAngle;
  float observer;
  vec2 tile;
} A;

layout(std140) uniform _PhSize0 {
  uvec4 s;
} _phx_size0;

layout(std140) uniform _PhCtl {
  uvec4 nwg;
  uvec4 misc;
  uvec4[4] lens;
} _phx_ctl;

uniform usampler2DArray _phx_rec;

uniform usampler2DArray _phx_inv;
uint _udiv(uint a, uint b) {
  return a / max(b, 1u);
}

uint _urem(uint a, uint b) {
  return a % max(b, 1u);
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}

uvec2 _f2u(vec2 x) {
  return uvec2(_f2u(x.x), _f2u(x.y));
}
vec3 density(vec3 p) {
  float h = (length(p) - A.bottom);
  float _lc0 = (-h);
  return vec3(exp((_lc0 / A.rayleighHeight)), exp((_lc0 / A.mieHeight)), max((1.0 - (abs((h - 25000.0)) / 15000.0)), 0.0));
}

float sphereExit(vec3 p, vec3 d, float radius) {
  float b = dot(p, d);
  float c = (dot(p, p) - (radius * radius));
  return ((-b) + sqrt(max(((b * b) - c), 0.0)));
}

vec3 opticalDepth(vec3 p, vec3 d, int steps) {
  float reach = sphereExit(p, d, A.top);
  float step_ = (reach / float(steps));
  vec3 sum = vec3(0.0, 0.0, 0.0);
  for (int i = 0; (i < steps); i = (i + 1)) {
    sum += density((p + (d * ((float(i) + 0.5) * step_))));
  }
  return (sum * step_);
}

vec3 scattered(vec3 dir) {
  vec3 _licm0 = A.sunDir;
  float _licm1 = (A.bottom * A.bottom);
  vec3 _licm2 = A.rayleigh;
  vec3 _licm3 = vec3(A.mieExtinction);
  vec3 _licm4 = A.ozone;
  vec3 eye = vec3(0.0, (A.bottom + A.observer), 0.0);
  float reach = sphereExit(eye, dir, A.top);
  float mu = dot(dir, _licm0);
  vec3 _cse0 = vec3(0.0, 0.0, 0.0);
  vec3 depth = _cse0;
  vec3 sumR = _cse0;
  vec3 sumM = _cse0;
  float _cse1 = float(24.0);
  for (int i = 0; (i < 24); i = (i + 1)) {
    float a = (reach * pow((float(i) / _cse1), 2.0));
    float b = (reach * pow((float((i + 1)) / _cse1), 2.0));
    float step_ = (b - a);
    vec3 p = (eye + (dir * (0.5 * (a + b))));
    vec3 here = density(p);
    vec3 _gv1 = (here * (0.5 * step_));
    depth += _gv1;
    float _i0_b = dot(p, _licm0);
    float _i0_c = (dot(p, p) - _licm1);
    bool _i0ret = ((_i0_b < 0.0) && (((_i0_b * _i0_b) - _i0_c) > 0.0));
    float lit = mix(1.0, 0.0, _i0ret);
    vec3 _i1a0 = (depth + opticalDepth(p, _licm0, 8));
    vec3 through = (exp((-(((_licm2 * _i1a0.x) + (_licm3 * _i1a0.y)) + (_licm4 * _i1a0.z)))) * lit);
    sumR += (through * (here.x * step_));
    sumM += (through * (here.y * step_));
    depth += _gv1;
  }
  float _i2_g = A.mieG;
  float _lc0 = (_i2_g * _i2_g);
  float _gv0 = (1.0 + (mu * mu));
  float _i2ret = ((((3.0 / (8.0 * PI)) * (1.0 - _lc0)) * _gv0) / ((2.0 + _lc0) * pow(((1.0 + _lc0) - ((2.0 * _i2_g) * mu)), 1.5)));
  return (A.solar * (((_licm2 * sumR) * ((3.0 / (16.0 * PI)) * _gv0)) + ((vec3(A.mieScattering) * sumM) * _i2ret)));
}

void _phStore(uint root, uint word, uint bits) {
  switch (root) {
    case 0u: {
      if ((word < (_phx_ctl.lens[0u].x * 4u))) {
        _phx_la[_phx_ln] = word;
        _phx_lv[_phx_ln] = bits;
        _phx_ln = (_phx_ln + 1u);
      }
      break;
    }
    default: {

    }
  }
}

void _phx_run(uvec3 gid) {
  for (int _phx_loop = 0; true; _phx_loop = (_phx_loop + 1)) {
    switch (_phx_pc) {
      case 0u: {
        _phv0_size = vec2(uvec2(_phx_size0.s.x, _phx_size0.s.y));
        _phv1_at = (gid.xy + _f2u(A.tile));
        _phv2_uv = vec2((float(_phv1_at.x) / _phv0_size.x), (float(_phv1_at.y) / (_phv0_size.y - 1.0)));
        _phv3_c = ivec2(_phv1_at);
        float _i3_azimuth = ((_phv2_uv.x * 2.0) * PI);
        float _i3_elevation = (((_phv2_uv.y * _phv2_uv.y) * 0.5) * PI);
        float _lc0 = cos(_i3_elevation);
        vec3 _i3ret = vec3((_lc0 * cos(_i3_azimuth)), sin(_i3_elevation), (_lc0 * sin(_i3_azimuth)));
        _phv4_v = vec4(scattered(_i3ret), 1.0);
        if ((((_phv3_c.x >= 0) && (_phv3_c.x < int(_phx_size0.s.x))) && ((_phv3_c.y >= 0) && (_phv3_c.y < int(_phx_size0.s.y))))) {
          _phx_pc = 3u;
        } else {
          _phx_pc = 4u;
        }
        break;
      }
      case 1u: {
        _phx_pc = 6u;
        return;
      }
      case 2u: {
        _phx_pc = 1u;
        break;
      }
      case 3u: {
        _phx_t0 = ((uint(_phv3_c.y) * _phx_size0.s.x) + uint(_phv3_c.x));
        _phStore(0u, (_phx_t0 * 4u), floatBitsToUint(_phv4_v.x));
        _phStore(0u, ((_phx_t0 * 4u) + 1u), floatBitsToUint(_phv4_v.y));
        _phStore(0u, ((_phx_t0 * 4u) + 2u), floatBitsToUint(_phv4_v.z));
        _phStore(0u, ((_phx_t0 * 4u) + 3u), floatBitsToUint(_phv4_v.w));
        _phx_pc = 2u;
        break;
      }
      case 4u: {
        _phx_pc = 2u;
        break;
      }
      case 5u: {
        _phx_pc = 6u;
        return;
      }
      default: {
        return;
      }
    }
  }
}
flat out uvec4 _phx_o0;
flat out uvec4 _phx_o1;
flat out uvec4 _phx_o2;
flat out uvec4 _phx_o3;
flat out uvec4 _phx_o4;
flat out uvec4 _phx_o5;
flat out uvec4 _phx_o6;
flat out uvec4 _phx_o7;
flat out uvec4 _phx_o8;
flat out uvec4 _phx_o9;
flat out uvec4 _phx_o10;
flat out uvec4 _phx_o11;
flat out uvec4 _phx_o12;

void main() {
  uint vi = uint(gl_VertexID);
  uint[52] o = uint[52](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
  uint local = (vi - _phx_ctl.misc.z);
  if ((vi < _phx_ctl.misc.y)) {
    uint lidx = (vi % 64u);
    uint wl = (vi / 64u);
    uvec3 wid = uvec3(_urem(wl, _phx_ctl.nwg.x), _urem(_udiv(wl, _phx_ctl.nwg.x), _phx_ctl.nwg.y), _udiv(wl, (_phx_ctl.nwg.x * _phx_ctl.nwg.y)));
    uvec3 lid = uvec3((lidx % 8u), ((lidx / 8u) % 8u), (lidx / 64u));
    _phx_wg = wl;
    _phx_ln = 0u;
    if (((_phx_ctl.misc.w & 1u) != 0u)) {
      _phx_pc = 0u;
      _phv0_size = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv1_at = uvec2(0u, 0u);
      _phv2_uv = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv3_c = ivec2(0, 0);
      _phv4_v = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phx_t0 = 0u;
    } else {
      uvec4 _phx_rt0 = texelFetch(_phx_rec, ivec3(ivec2(0, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt5 = texelFetch(_phx_rec, ivec3(ivec2(5, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt6 = texelFetch(_phx_rec, ivec3(ivec2(6, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt7 = texelFetch(_phx_rec, ivec3(ivec2(7, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt8 = texelFetch(_phx_rec, ivec3(ivec2(8, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      _phx_pc = _phx_rt0.x;
      _phv0_size = vec2(uintBitsToFloat(_phx_rt5.y), uintBitsToFloat(_phx_rt5.z));
      _phv1_at = uvec2(_phx_rt5.w, _phx_rt6.x);
      _phv2_uv = vec2(uintBitsToFloat(_phx_rt6.y), uintBitsToFloat(_phx_rt6.z));
      _phv3_c = ivec2(int(_phx_rt6.w), int(_phx_rt7.x));
      _phv4_v = vec4(uintBitsToFloat(_phx_rt7.y), uintBitsToFloat(_phx_rt7.z), uintBitsToFloat(_phx_rt7.w), uintBitsToFloat(_phx_rt8.x));
      _phx_t0 = _phx_rt8.y;
    }
    uvec4 _phx_iv = uvec4(1u, 0u, 0u, 0u);
    if (((_phx_ctl.misc.w & 2u) == 0u)) {
      _phx_iv = texelFetch(_phx_inv, ivec3(ivec2(int((vi % 2048u)), int(((vi / 2048u) % 2048u))), int(int(((vi / 2048u) / 2048u)))), int(0));
    }
    if ((_phx_iv.x != 0u)) {
      switch (_phx_pc) {
        default: {

        }
      }
      _phx_run(((wid * uvec3(8u, 8u, 1u)) + lid));
    }
    o[0u] = _phx_pc;
    o[21u] = floatBitsToUint(_phv0_size.x);
    o[22u] = floatBitsToUint(_phv0_size.y);
    o[23u] = _phv1_at.x;
    o[24u] = _phv1_at.y;
    o[25u] = floatBitsToUint(_phv2_uv.x);
    o[26u] = floatBitsToUint(_phv2_uv.y);
    o[27u] = uint(_phv3_c.x);
    o[28u] = uint(_phv3_c.y);
    o[29u] = floatBitsToUint(_phv4_v.x);
    o[30u] = floatBitsToUint(_phv4_v.y);
    o[31u] = floatBitsToUint(_phv4_v.z);
    o[32u] = floatBitsToUint(_phv4_v.w);
    o[33u] = _phx_t0;
    o[1u] = _phx_ln;
    o[5u] = _phx_la[0u];
    o[34u] = _phx_lv[0u];
    o[6u] = _phx_la[1u];
    o[35u] = _phx_lv[1u];
    o[7u] = _phx_la[2u];
    o[36u] = _phx_lv[2u];
    o[8u] = _phx_la[3u];
    o[37u] = _phx_lv[3u];
    o[9u] = _phx_la[4u];
    o[38u] = _phx_lv[4u];
    o[10u] = _phx_la[5u];
    o[39u] = _phx_lv[5u];
    o[11u] = _phx_la[6u];
    o[40u] = _phx_lv[6u];
    o[12u] = _phx_la[7u];
    o[41u] = _phx_lv[7u];
    o[13u] = _phx_la[8u];
    o[42u] = _phx_lv[8u];
    o[14u] = _phx_la[9u];
    o[43u] = _phx_lv[9u];
    o[15u] = _phx_la[10u];
    o[44u] = _phx_lv[10u];
    o[16u] = _phx_la[11u];
    o[45u] = _phx_lv[11u];
    o[17u] = _phx_la[12u];
    o[46u] = _phx_lv[12u];
    o[18u] = _phx_la[13u];
    o[47u] = _phx_lv[13u];
    o[19u] = _phx_la[14u];
    o[48u] = _phx_lv[14u];
    o[20u] = _phx_la[15u];
    o[49u] = _phx_lv[15u];
    switch (_phx_pc) {
      default: {

      }
    }
  }
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
  _phx_o0 = uvec4(o[(_phx_ctl.misc.x * 52u)], o[((_phx_ctl.misc.x * 52u) + 1u)], o[((_phx_ctl.misc.x * 52u) + 2u)], o[((_phx_ctl.misc.x * 52u) + 3u)]);
  _phx_o1 = uvec4(o[((_phx_ctl.misc.x * 52u) + 4u)], o[((_phx_ctl.misc.x * 52u) + 5u)], o[((_phx_ctl.misc.x * 52u) + 6u)], o[((_phx_ctl.misc.x * 52u) + 7u)]);
  _phx_o2 = uvec4(o[((_phx_ctl.misc.x * 52u) + 8u)], o[((_phx_ctl.misc.x * 52u) + 9u)], o[((_phx_ctl.misc.x * 52u) + 10u)], o[((_phx_ctl.misc.x * 52u) + 11u)]);
  _phx_o3 = uvec4(o[((_phx_ctl.misc.x * 52u) + 12u)], o[((_phx_ctl.misc.x * 52u) + 13u)], o[((_phx_ctl.misc.x * 52u) + 14u)], o[((_phx_ctl.misc.x * 52u) + 15u)]);
  _phx_o4 = uvec4(o[((_phx_ctl.misc.x * 52u) + 16u)], o[((_phx_ctl.misc.x * 52u) + 17u)], o[((_phx_ctl.misc.x * 52u) + 18u)], o[((_phx_ctl.misc.x * 52u) + 19u)]);
  _phx_o5 = uvec4(o[((_phx_ctl.misc.x * 52u) + 20u)], o[((_phx_ctl.misc.x * 52u) + 21u)], o[((_phx_ctl.misc.x * 52u) + 22u)], o[((_phx_ctl.misc.x * 52u) + 23u)]);
  _phx_o6 = uvec4(o[((_phx_ctl.misc.x * 52u) + 24u)], o[((_phx_ctl.misc.x * 52u) + 25u)], o[((_phx_ctl.misc.x * 52u) + 26u)], o[((_phx_ctl.misc.x * 52u) + 27u)]);
  _phx_o7 = uvec4(o[((_phx_ctl.misc.x * 52u) + 28u)], o[((_phx_ctl.misc.x * 52u) + 29u)], o[((_phx_ctl.misc.x * 52u) + 30u)], o[((_phx_ctl.misc.x * 52u) + 31u)]);
  _phx_o8 = uvec4(o[((_phx_ctl.misc.x * 52u) + 32u)], o[((_phx_ctl.misc.x * 52u) + 33u)], o[((_phx_ctl.misc.x * 52u) + 34u)], o[((_phx_ctl.misc.x * 52u) + 35u)]);
  _phx_o9 = uvec4(o[((_phx_ctl.misc.x * 52u) + 36u)], o[((_phx_ctl.misc.x * 52u) + 37u)], o[((_phx_ctl.misc.x * 52u) + 38u)], o[((_phx_ctl.misc.x * 52u) + 39u)]);
  _phx_o10 = uvec4(o[((_phx_ctl.misc.x * 52u) + 40u)], o[((_phx_ctl.misc.x * 52u) + 41u)], o[((_phx_ctl.misc.x * 52u) + 42u)], o[((_phx_ctl.misc.x * 52u) + 43u)]);
  _phx_o11 = uvec4(o[((_phx_ctl.misc.x * 52u) + 44u)], o[((_phx_ctl.misc.x * 52u) + 45u)], o[((_phx_ctl.misc.x * 52u) + 46u)], o[((_phx_ctl.misc.x * 52u) + 47u)]);
  _phx_o12 = uvec4(o[((_phx_ctl.misc.x * 52u) + 48u)], o[((_phx_ctl.misc.x * 52u) + 49u)], o[((_phx_ctl.misc.x * 52u) + 50u)], o[((_phx_ctl.misc.x * 52u) + 51u)]);
}
`,varyings:["_phx_o0","_phx_o1","_phx_o2","_phx_o3","_phx_o4","_phx_o5","_phx_o6","_phx_o7","_phx_o8","_phx_o9","_phx_o10","_phx_o11","_phx_o12"],workgroupSize:[8,8,1],roots:[{name:"skyOut",space:"storage",fixed:0,stride:4}],recordTexels:13,sliceTexels:13,slices:1,pcWord:0,countWord:1,requestAt:2,keysAt:5,valuesAt:34,init:[[0,[0]],[21,[0,0]],[23,[0,0]],[25,[0,0]],[27,[0,0]],[29,[0,0,0,0]],[33,[0]]],lengthWords:{},done:6,cuts:{},barriers:{},requests:{},uniforms:[{name:"A",block:"Atmosphere",layout:{kind:"struct",size:96,fields:[{name:"rayleigh",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"rayleighHeight",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"ozone",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieHeight",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"solar",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieScattering",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieExtinction",offset:60,layout:{kind:"scalar",type:"f32"}},{name:"mieG",offset:64,layout:{kind:"scalar",type:"f32"}},{name:"bottom",offset:68,layout:{kind:"scalar",type:"f32"}},{name:"top",offset:72,layout:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",offset:76,layout:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",offset:80,layout:{kind:"scalar",type:"f32"}},{name:"observer",offset:84,layout:{kind:"scalar",type:"f32"}},{name:"tile",offset:88,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"_phx_size0",block:"_PhSize0",layout:{kind:"struct",size:16,fields:[{name:"s",offset:0,layout:{kind:"vector",size:4,type:"u32"}}]}}],storageTextures:[{name:"skyOut",format:"rgba16float",access:"write",texel:"float",size:"_phx_size0"}]},sunProbe:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"}}}},Zd={k:"struct",f:[["rayleigh",{k:"vec",n:3,e:"f32",s:"vec3"}],["rayleighHeight",{k:"num",t:"f32",s:"f32"}],["ozone",{k:"vec",n:3,e:"f32",s:"vec3"}],["mieHeight",{k:"num",t:"f32",s:"f32"}],["solar",{k:"vec",n:3,e:"f32",s:"vec3"}],["mieScattering",{k:"num",t:"f32",s:"f32"}],["sunDir",{k:"vec",n:3,e:"f32",s:"vec3"}],["mieExtinction",{k:"num",t:"f32",s:"f32"}],["mieG",{k:"num",t:"f32",s:"f32"}],["bottom",{k:"num",t:"f32",s:"f32"}],["top",{k:"num",t:"f32",s:"f32"}],["sunCosRadius",{k:"num",t:"f32",s:"f32"}],["sunSolidAngle",{k:"num",t:"f32",s:"f32"}],["observer",{k:"num",t:"f32",s:"f32"}],["tile",{k:"vec",n:2,e:"f32",s:"vec2"}]],s:"Atmosphere"},Qd={n:"new Atmosphere",p:[],o:Zd,c:1,z:{rayleigh:[0,0,0],rayleighHeight:0,ozone:[0,0,0],mieHeight:0,solar:[0,0,0],mieScattering:0,sunDir:[0,0,0],mieExtinction:0,mieG:0,bottom:0,top:0,sunCosRadius:0,sunSolidAngle:0,observer:0,tile:[0,0]}},Cc={Atmosphere:class{constructor(){Hd(Xd,eh,Qd,this,arguments)}static[Symbol.for("typeshade.layout")]={u:{k:"o",f:[["rayleigh",0,{k:"v",n:3,t:"f32"}],["rayleighHeight",12,{k:"s",t:"f32"}],["ozone",16,{k:"v",n:3,t:"f32"}],["mieHeight",28,{k:"s",t:"f32"}],["solar",32,{k:"v",n:3,t:"f32"}],["mieScattering",44,{k:"s",t:"f32"}],["sunDir",48,{k:"v",n:3,t:"f32"}],["mieExtinction",60,{k:"s",t:"f32"}],["mieG",64,{k:"s",t:"f32"}],["bottom",68,{k:"s",t:"f32"}],["top",72,{k:"s",t:"f32"}],["sunCosRadius",76,{k:"s",t:"f32"}],["sunSolidAngle",80,{k:"s",t:"f32"}],["observer",84,{k:"s",t:"f32"}],["tile",88,{k:"v",n:2,t:"f32"}]],sz:96},s:{k:"a",n:null,st:96,e:{k:"o",f:[["rayleigh",0,{k:"v",n:3,t:"f32"}],["rayleighHeight",12,{k:"s",t:"f32"}],["ozone",16,{k:"v",n:3,t:"f32"}],["mieHeight",28,{k:"s",t:"f32"}],["solar",32,{k:"v",n:3,t:"f32"}],["mieScattering",44,{k:"s",t:"f32"}],["sunDir",48,{k:"v",n:3,t:"f32"}],["mieExtinction",60,{k:"s",t:"f32"}],["mieG",64,{k:"s",t:"f32"}],["bottom",68,{k:"s",t:"f32"}],["top",72,{k:"s",t:"f32"}],["sunCosRadius",76,{k:"s",t:"f32"}],["sunSolidAngle",80,{k:"s",t:"f32"}],["observer",84,{k:"s",t:"f32"}],["tile",88,{k:"v",n:2,t:"f32"}]],sz:96}}}}}.Atmosphere,eh=new Map([["Atmosphere",Cc.prototype]]);ju("A","sky.shade.ts",Cc);const th={schema:4,compiler:"0.1.0",wgsl:`const PI: f32 = 3.14159265358979;
const TAU: f32 = 6.28318530717959;
const shore_TAU: f32 = 6.28318530717959;
const GRAVITY: f32 = 9.81;
const bed_PI: f32 = 3.14159265358979;

struct _Pad16_f32 {
  @size(16) v: f32,
}

struct Cascade {
  length: f32,
  shortWave: f32,
  longWave: f32,
  variance: f32,
}

struct View {
  viewProj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  camera: vec3<f32>,
  time: f32,
  sunDir: vec3<f32>,
  horizon: f32,
  sunIrradiance: vec3<f32>,
  exposure: f32,
  skyIrradiance: vec3<f32>,
  debug: f32,
  grid: vec2<f32>,
  screen: vec2<f32>,
  terrainGrid: vec2<f32>,
  terrainMesh: vec2<f32>,
  terrainSize: f32,
  dt: f32,
  setup: f32,
  swash: f32,
  swashPeriod: f32,
  surfWidth: f32,
  deanA: f32,
  filmRate: f32,
  dampRate: f32,
  waterOff: f32,
  shoalDepth: f32,
  hs: f32,
  fadeOff: f32,
  windAngle: f32,
  @align(16) cascades: array<Cascade, 3>,
  @align(16) shoal: array<_Pad16_f32, 32>,
  @align(16) breaking: array<_Pad16_f32, 32>,
  tile: vec2<f32>,
}

struct Atmosphere {
  rayleigh: vec3<f32>,
  rayleighHeight: f32,
  ozone: vec3<f32>,
  mieHeight: f32,
  solar: vec3<f32>,
  mieScattering: f32,
  sunDir: vec3<f32>,
  mieExtinction: f32,
  mieG: f32,
  bottom: f32,
  top: f32,
  sunCosRadius: f32,
  sunSolidAngle: f32,
  observer: f32,
  tile: vec2<f32>,
}

struct Optics {
  attenuation: vec3<f32>,
  index: f32,
  scattering: vec3<f32>,
  particleG: f32,
  backscatter: vec3<f32>,
  subgridSlope: f32,
  particleScattering: vec3<f32>,
  foamAlbedo: f32,
  white: vec3<f32>,
  reflectanceFactor: f32,
  upwindShare: f32,
}

struct Materials {
  sand: vec3<f32>,
  wetFactor: f32,
  rock: vec3<f32>,
  rockSlope: f32,
  grass: vec3<f32>,
  grassLine: f32,
  soil: vec3<f32>,
  cell: f32,
}

struct Ground {
  radiance: vec3<f32>,
  sandW: f32,
  grassW: f32,
  rockW: f32,
  damp: f32,
  film: f32,
  under: f32,
}

struct SceneOut {
  @location(0) color: vec4<f32>,
  @location(1) depth: f32,
}

struct TerrainVarying {
  @builtin(position) pos: vec4<f32>,
  @location(0) world: vec3<f32>,
}

@group(0) @binding(0) var<uniform> V: View;
@group(0) @binding(1) var terrainTex: texture_2d<f32>;
@group(0) @binding(2) var clampSmp: sampler;
@group(0) @binding(3) var<uniform> A: Atmosphere;
@group(0) @binding(4) var skyTex: texture_2d<f32>;
@group(0) @binding(5) var skySmp: sampler;
@group(0) @binding(6) var<uniform> M: Materials;
@group(0) @binding(7) var wetTex: texture_2d<f32>;
@group(0) @binding(8) var slope: texture_2d_array<f32>;
@group(0) @binding(9) var smp: sampler;
@group(0) @binding(10) var<uniform> O: Optics;

fn _smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32 {
  return select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi));
}

fn terrainSample(p: vec2<f32>) -> vec4<f32> {
  return textureSampleLevel(terrainTex, clampSmp, ((p / V.terrainSize) + 0.5), 0.0);
}

fn skyRadiance(dir: vec3<f32>) -> vec3<f32> {
  let size = vec2<f32>(textureDimensions(skyTex));
  let elevation = asin(clamp(dir.y, 0.0, 1.0));
  let u = (atan2(dir.z, dir.x) / (2.0 * PI));
  let v = sqrt((elevation / (0.5 * PI)));
  return textureSampleLevel(skyTex, skySmp, vec2<f32>(u, (((v * (size.y - 1.0)) + 0.5) / size.y)), 0.0).rgb;
}

fn fresnel(cosI: f32, n: f32) -> f32 {
  let c = clamp(cosI, 0.0, 1.0);
  let sinT2 = ((1.0 - (c * c)) / (n * n));
  let cosT = sqrt(max((1.0 - sinT2), 0.0));
  let _lc0 = (n * cosT);
  let rs = ((c - _lc0) / (c + _lc0));
  let _lc1 = (n * c);
  let rp = ((_lc1 - cosT) / (_lc1 + cosT));
  return (0.5 * ((rs * rs) + (rp * rp)));
}

fn hash32(x: u32) -> u32 {
  let a = ((x ^ (x >> 16u)) * 2246822519u);
  let b = ((a ^ (a >> 13u)) * 3266489917u);
  return (b ^ (b >> 16u));
}

fn gradient(p: vec2<i32>) -> vec2<f32> {
  let a = (((f32((hash32(((u32(p.x) * 2654435761u) + hash32(u32(p.y)))) >> 8u)) + 0.5) * 5.960464477539063e-8) * TAU);
  return vec2<f32>(cos(a), sin(a));
}

fn gnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = (p - i);
  let u = (((f * f) * f) * ((f * ((f * 6.0) - 15.0)) + 10.0));
  let c = vec2<i32>(i);
  let a = dot(gradient(c), f);
  let b = dot(gradient((c + vec2<i32>(1, 0))), (f - vec2<f32>(1.0, 0.0)));
  let d = dot(gradient((c + vec2<i32>(0, 1))), (f - vec2<f32>(0.0, 1.0)));
  let e = dot(gradient((c + vec2<i32>(1, 1))), (f - vec2<f32>(1.0, 1.0)));
  return (mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356);
}

fn fbm(p: vec2<f32>, octaves: i32) -> f32 {
  let _licm0 = vec2<f32>(17.3, 9.1);
  var sum: f32 = 0.0;
  var amp: f32 = 0.5;
  var q: vec2<f32> = p;
  for (var o: i32 = 0; (o < octaves); o = (o + 1)) {
    sum += (amp * gnoise(q));
    q = ((q * 2.0) + _licm0);
    amp *= 0.5;
  }
  return sum;
}

fn sunShadow(world: vec3<f32>) -> f32 {
  let _licm0 = world.xz;
  let _licm1 = world.y;
  let sun = V.sunDir;
  let flat = length(sun.xz);
  let _gv0 = max(flat, 0.0001);
  let dir = (sun.xz / _gv0);
  let rise = (sun.y / _gv0);
  var lit: f32 = 1.0;
  var reach: f32 = (M.cell * 1.5);
  for (var i: i32 = 0; (i < 28); i = (i + 1)) {
    let h = terrainSample((_licm0 + (dir * reach))).x;
    let ray = (_licm1 + (rise * reach));
    lit = min(lit, clamp(((((ray - h) / reach) * 12.0) + 0.5), 0.0, 1.0));
    reach *= 1.22;
  }
  return lit;
}

fn slopeAt(p: vec2<f32>, amplitude: f32, depth: f32) -> vec2<f32> {
  let _licm1 = (-depth);
  var sum: vec2<f32> = vec2<f32>(0.0, 0.0);
  for (var c: u32 = 0u; (c < 3u); c = (c + 1u)) {
    let _gv0 = V.cascades[c].length;
    let sharp = exp((_licm1 / (0.15 * _gv0)));
    sum += (textureSampleLevel(slope, smp, (p / _gv0), c, 0.0).xy * sharp);
  }
  return (sum * amplitude);
}

fn bedOffset(surface: vec2<f32>, depth: f32, amplitude: f32) -> vec2<f32> {
  let s = slopeAt(surface, amplitude, depth);
  let r = refract((-V.sunDir), normalize(vec3<f32>((-s.x), 1.0, (-s.y))), (1.0 / O.index));
  return (surface + ((r.xz / max((-r.y), 0.05)) * depth));
}

@vertex
fn skyVs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
  let x = ((f32((vi & 1u)) * 4.0) - 1.0);
  let y = ((f32((vi >> 1u)) * 4.0) - 1.0);
  return vec4<f32>(x, y, 1.0, 1.0);
}

@fragment
fn skyFs(@builtin(position) p: vec4<f32>) -> SceneOut {
  let _i0a0 = p.xy;
  let _gv0 = (((_i0a0.x / V.screen.x) * 2.0) - 1.0);
  let _gv1 = (1.0 - ((_i0a0.y / V.screen.y) * 2.0));
  let _i0_near = (V.invViewProj * vec4<f32>(_gv0, _gv1, 0.0, 1.0));
  let _i0_far = (V.invViewProj * vec4<f32>(_gv0, _gv1, 1.0, 1.0));
  let _i0ret = normalize(((_i0_far.xyz / _i0_far.w) - (_i0_near.xyz / _i0_near.w)));
  return SceneOut(vec4<f32>((skyRadiance(_i0ret) + ((V.sunIrradiance / A.sunSolidAngle) * _smoothstep_f32((A.sunCosRadius - 0.000002), (A.sunCosRadius + 0.000002), dot(_i0ret, A.sunDir)))), 1.0), 1.0);
}

@vertex
fn terrainVs(@builtin(vertex_index) vi: u32) -> TerrainVarying {
  let _i1a1 = u32(V.terrainMesh.x);
  let _i1_quad = (vi / 6u);
  let _i1_corner = (vi % 6u);
  let _i1_cx = f32(((_i1_quad % _i1a1) + u32((((_i1_corner == 1u) || (_i1_corner == 3u)) || (_i1_corner == 4u)))));
  let _i1_cy = f32(((_i1_quad / _i1a1) + u32((((_i1_corner == 2u) || (_i1_corner == 4u)) || (_i1_corner == 5u)))));
  let _i1ret = vec2<f32>(_i1_cx, _i1_cy);
  let c = (_i1ret / V.terrainMesh);
  let p = ((c - 0.5) * V.terrainSize);
  let world = vec3<f32>(p.x, terrainSample(p).x, p.y);
  return TerrainVarying((V.viewProj * vec4<f32>(world, 1.0)), world);
}

@fragment
fn terrainFs(t: TerrainVarying) -> SceneOut {
  let _i8a0 = t.world;
  let _i8_p = _i8a0.xz;
  let _i8_s = terrainSample(_i8_p);
  let _i8_h = _i8a0.y;
  let _i8_a1 = M.cell;
  let _lc0 = vec2<f32>(_i8_a1, 0.0);
  let _i8_hx = (terrainSample((_i8_p + _lc0)).x - terrainSample((_i8_p - _lc0)).x);
  let _lc1 = vec2<f32>(0.0, _i8_a1);
  let _i8_hz = (terrainSample((_i8_p + _lc1)).x - terrainSample((_i8_p - _lc1)).x);
  let _i8_ret = normalize(vec3<f32>((-_i8_hx), (2.0 * _i8_a1), (-_i8_hz)));
  let _i8_tangent = (sqrt(max((1.0 - (_i8_ret.y * _i8_ret.y)), 0.0)) / max(_i8_ret.y, 0.05));
  let _i8_patch = fbm((_i8_p / 23.0), 4);
  let _gv9 = distance(V.camera, _i8a0);
  let _gv0 = (1.0 - smoothstep(60.0, 300.0, _gv9));
  let _i8_grain = (fbm((_i8_p / 1.7), 3) * _gv0);
  let _i8_rockW = _smoothstep_f32((M.rockSlope * 0.72), M.rockSlope, (_i8_tangent + (0.25 * _i8_patch)));
  let _i8_coastal = (1.0 - smoothstep(4.0, 9.0, (_i8_h + (2.0 * _i8_patch))));
  let _gv1 = (1.0 - _i8_rockW);
  let _i8_sandW = clamp((max((_i8_s.y * _i8_coastal), (1.0 - smoothstep(0.2, 0.8, _i8_h))) * _gv1), 0.0, 1.0);
  let _gv2 = (1.0 - _i8_sandW);
  let _i8_grassW = ((_gv2 * _gv1) * _smoothstep_f32(M.grassLine, (M.grassLine + 3.0), (_i8_h + (3.0 * _i8_patch))));
  let _i8_soilW = max(((_gv2 - _i8_rockW) - _i8_grassW), 0.0);
  let _i8_near = (1.0 - smoothstep(150.0, 600.0, _gv9));
  let _i8_strata = (0.9 + ((0.25 * _i8_near) * gnoise(vec2<f32>(((_i8_h * 0.11) + (_i8_patch * 1.5)), 0.5))));
  let _lc2 = (1.0 + (0.3 * _i8_grain));
  var _i8_albedo: vec3<f32> = (((((M.sand * (1.0 + (0.12 * _i8_grain))) * _i8_sandW) + (((M.rock * _i8_strata) * _lc2) * _i8_rockW)) + ((M.grass * ((1.0 + (0.5 * _i8_patch)) + (0.2 * _i8_grain))) * _i8_grassW)) + ((M.soil * _lc2) * _i8_soilW));
  let _i8_bumpiness = (((((_gv0 * 0.5) * _i8_rockW) + (0.08 * _i8_sandW)) + (0.25 * _i8_grassW)) + (0.2 * _i8_soilW));
  let _cse0 = vec2<f32>(0.35, 0.0);
  let _cse1 = vec2<f32>(0.0, 0.35);
  let _i8_bump = vec2<f32>((fbm(((_i8_p + _cse0) / 1.3), 3) - fbm(((_i8_p - _cse0) / 1.3), 3)), (fbm(((_i8_p + _cse1) / 1.3), 3) - fbm(((_i8_p - _cse1) / 1.3), 3)));
  let _i8_n = normalize((_i8_ret + ((vec3<f32>((-_i8_bump.x), 0.0, (-_i8_bump.y)) * (_i8_bumpiness / 0.7)) * 1.3)));
  let _i8_wet = textureSampleLevel(wetTex, clampSmp, ((_i8_p / V.terrainSize) + 0.5), 0.0);
  let _i8_a1_ = max((-_i8_s.z), 0.0);
  let _i8_travel = ((1.5 * pow(_i8_a1_, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
  let _i8_theta = (((shore_TAU * (V.time + _i8_travel)) / V.swashPeriod) + ((1.7 * sin(((_i8_p.x / 47.0) + (1.3 * sin((_i8_p.y / 61.0)))))) + (1.1 * sin(((_i8_p.y / 38.0) + 0.6)))));
  let _i8_shape = ((sin(_i8_theta) + (0.25 * sin(((2.0 * _i8_theta) + 1.2)))) / 1.12);
  let _i8_ret_ = ((V.setup + ((0.5 * V.swash) * _i8_shape)) * clamp((1.0 - (_i8_a1_ / V.surfWidth)), 0.0, 1.0));
  let _i8_under = (false || ((_i8_h < _i8_ret_) && (V.waterOff == 0.0)));
  let _gv3 = f32(_i8_under);
  let _i8_damp = max(smoothstep(-0.02, 0.1, (_i8_wet.x - _i8_h)), _gv3);
  let _i8_film = (((max(smoothstep(0.0, 0.05, (_i8_wet.y - _i8_h)), 0.0) * (1.0 - smoothstep(0.02, 0.3, (_i8_h - _i8_ret_)))) * f32((_i8_under == false))) * _i8_sandW);
  _i8_albedo *= mix(1.0, M.wetFactor, (_i8_damp * (1.0 - _i8_grassW)));
  let _i8_sun = V.sunDir;
  let _i8_shadow = sunShadow(_i8a0);
  let _i8_skyVis = (0.5 + (0.5 * _i8_n.y));
  let _i8_depth = max((_i8_ret_ - _i8_h), 0.0);
  var _i8_sunLight: vec3<f32> = ((V.sunIrradiance * clamp(dot(_i8_n, _i8_sun), 0.0, 1.0)) * _i8_shadow);
  let _gv4 = max(_i8_sun.y, 0.0);
  let _i8_ground = ((((V.sunIrradiance * _gv4) + V.skyIrradiance) * 0.2) * (1.0 - _i8_skyVis));
  let _gv5 = (V.skyIrradiance * _i8_skyVis);
  var _i8_skyLight: vec3<f32> = (_gv5 + _i8_ground);
  if (_i8_under) {
    let _cse2 = vec3<f32>(0.0, 1.0, 0.0);
    let _cse3 = (1.0 / O.index);
    let _i8_inWater = refract((-_i8_sun), _cse2, _cse3);
    let _i8_down = max((-_i8_inWater.y), 0.05);
    let _i8_enter = (((1.0 - fresnel(_i8_sun.y, O.index)) * _gv4) / _i8_down);
    let _i8_a0 = (-_i8_s.x);
    let _i8_x = (sqrt(clamp((_i8_a0 / V.shoalDepth), 0.0, 1.0)) * 31.0);
    let _i8_i = u32(min(floor(_i8_x), 30.0));
    let _i8_f = (_i8_x - f32(_i8_i));
    let _lc3 = (_i8_i + 1u);
    let _i8_ret__ = vec2<f32>(mix(V.shoal[_i8_i].v, V.shoal[_lc3].v, _i8_f), 0.0);
    let _i8_ret___ = _i8_ret__.x;
    let _i8_flat = refract((-V.sunDir), _cse2, _cse3);
    let _i8_surface = (_i8_p - ((_i8_flat.xz / max((-_i8_flat.y), 0.05)) * _i8_depth));
    let _i8_e = max(0.1, (0.04 * _i8_depth));
    let _gv6 = vec2<f32>(_i8_e, 0.0);
    let _i8_px = bedOffset((_i8_surface + _gv6), _i8_depth, _i8_ret___);
    let _i8_mx = bedOffset((_i8_surface - _gv6), _i8_depth, _i8_ret___);
    let _gv7 = vec2<f32>(0.0, _i8_e);
    let _i8_pz = bedOffset((_i8_surface + _gv7), _i8_depth, _i8_ret___);
    let _i8_mz = bedOffset((_i8_surface - _gv7), _i8_depth, _i8_ret___);
    let _gv8 = (2.0 * _i8_e);
    let _i8_dx = ((_i8_px - _i8_mx) / _gv8);
    let _i8_dz = ((_i8_pz - _i8_mz) / _gv8);
    let _i8_area = abs(((_i8_dx.x * _i8_dz.y) - (_i8_dx.y * _i8_dz.x)));
    let _i8_ret____ = min((1.0 / max(_i8_area, 0.15)), 5.0);
    let _i8_focus = mix(1.0, _i8_ret____, exp(((-_gv9) / 180.0)));
    let _cse4 = (-O.attenuation);
    _i8_sunLight = (((((V.sunIrradiance * _i8_enter) * clamp(dot(_i8_n, (-_i8_inWater)), 0.0, 1.0)) * _i8_shadow) * _i8_focus) * exp((_cse4 * (_i8_depth / _i8_down))));
    _i8_skyLight = ((_gv5 * (1.0 - fresnel(0.5, O.index))) * exp((_cse4 * _i8_depth)));
  }
  var _i8_radiance: vec3<f32> = ((_i8_albedo / bed_PI) * (_i8_sunLight + _i8_skyLight));
  let _i8_toEye = normalize((V.camera - _i8a0));
  let _i8_mirror = reflect((-_i8_toEye), _i8_ret);
  let _i8_shine = fresnel(clamp(dot(_i8_ret, _i8_toEye), 0.0, 1.0), O.index);
  let _i8_reflected = skyRadiance(vec3<f32>(_i8_mirror.x, abs(_i8_mirror.y), _i8_mirror.z));
  _i8_radiance = mix(_i8_radiance, ((_i8_radiance * (1.0 - _i8_shine)) + (_i8_reflected * _i8_shine)), _i8_film);
  var _i8ret: Ground = Ground(_i8_radiance, _i8_sandW, _i8_grassW, _i8_rockW, _i8_damp, _i8_film, _gv3);
  let toEye = normalize((V.camera - t.world));
  var radiance: vec3<f32> = _i8ret.radiance;
  if ((_i8ret.under < 0.5)) {
    let _i3a1 = (-toEye);
    let _i3a2 = distance(V.camera, t.world);
    let _i3_through = exp(((-(A.rayleigh + vec3<f32>(A.mieExtinction))) * _i3a2));
    let _i3_flat = normalize(vec3<f32>(_i3a1.x, 0.015, _i3a1.z));
    let _i3ret = ((radiance * _i3_through) + (skyRadiance(_i3_flat) * (vec3<f32>(1.0, 1.0, 1.0) - _i3_through)));
    radiance = _i3ret;
  }
  radiance = select(radiance, vec3<f32>(_i8ret.sandW, _i8ret.grassW, _i8ret.rockW), (V.debug == 1.0));
  radiance = select(radiance, vec3<f32>(_i8ret.damp, _i8ret.film, _i8ret.under), (V.debug == 2.0));
  return SceneOut(vec4<f32>(radiance, 1.0), t.pos.z);
}
`,bindings:[{name:"V",emitted:"V",emittedGlsl:"V",space:"uniform",group:0,binding:0,type:"struct:View",resource:{resourceKind:"uniform-buffer",structName:"View",structEmitted:"View"},stages:["vertex","fragment"],rule:"std140",layout:{kind:"struct",size:1376,fields:[{name:"viewProj",offset:0,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",offset:64,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",offset:128,layout:{kind:"vector",size:3,type:"f32"}},{name:"time",offset:140,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:144,layout:{kind:"vector",size:3,type:"f32"}},{name:"horizon",offset:156,layout:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",offset:160,layout:{kind:"vector",size:3,type:"f32"}},{name:"exposure",offset:172,layout:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",offset:176,layout:{kind:"vector",size:3,type:"f32"}},{name:"debug",offset:188,layout:{kind:"scalar",type:"f32"}},{name:"grid",offset:192,layout:{kind:"vector",size:2,type:"f32"}},{name:"screen",offset:200,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainGrid",offset:208,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainMesh",offset:216,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainSize",offset:224,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:228,layout:{kind:"scalar",type:"f32"}},{name:"setup",offset:232,layout:{kind:"scalar",type:"f32"}},{name:"swash",offset:236,layout:{kind:"scalar",type:"f32"}},{name:"swashPeriod",offset:240,layout:{kind:"scalar",type:"f32"}},{name:"surfWidth",offset:244,layout:{kind:"scalar",type:"f32"}},{name:"deanA",offset:248,layout:{kind:"scalar",type:"f32"}},{name:"filmRate",offset:252,layout:{kind:"scalar",type:"f32"}},{name:"dampRate",offset:256,layout:{kind:"scalar",type:"f32"}},{name:"waterOff",offset:260,layout:{kind:"scalar",type:"f32"}},{name:"shoalDepth",offset:264,layout:{kind:"scalar",type:"f32"}},{name:"hs",offset:268,layout:{kind:"scalar",type:"f32"}},{name:"fadeOff",offset:272,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:276,layout:{kind:"scalar",type:"f32"}},{name:"cascades",offset:288,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"shortWave",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"longWave",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"variance",offset:12,layout:{kind:"scalar",type:"f32"}}]}}},{name:"shoal",offset:336,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"breaking",offset:848,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"tile",offset:1360,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"terrainTex",emitted:"terrainTex",emittedGlsl:"terrainTex",space:"uniform",group:0,binding:1,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["vertex","fragment"]},{name:"clampSmp",emitted:"clampSmp",space:"uniform",group:0,binding:2,type:"sampler",resource:{resourceKind:"sampler"},stages:["vertex","fragment"]},{name:"A",emitted:"A",emittedGlsl:"A",space:"uniform",group:0,binding:3,type:"struct:Atmosphere",resource:{resourceKind:"uniform-buffer",structName:"Atmosphere",structEmitted:"Atmosphere"},stages:["fragment"],rule:"std140",layout:{kind:"struct",size:96,fields:[{name:"rayleigh",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"rayleighHeight",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"ozone",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieHeight",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"solar",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieScattering",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieExtinction",offset:60,layout:{kind:"scalar",type:"f32"}},{name:"mieG",offset:64,layout:{kind:"scalar",type:"f32"}},{name:"bottom",offset:68,layout:{kind:"scalar",type:"f32"}},{name:"top",offset:72,layout:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",offset:76,layout:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",offset:80,layout:{kind:"scalar",type:"f32"}},{name:"observer",offset:84,layout:{kind:"scalar",type:"f32"}},{name:"tile",offset:88,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"skyTex",emitted:"skyTex",emittedGlsl:"skyTex",space:"uniform",group:0,binding:4,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"skySmp",emitted:"skySmp",space:"uniform",group:0,binding:5,type:"sampler",resource:{resourceKind:"sampler"},stages:["fragment"]},{name:"M",emitted:"M",emittedGlsl:"M",space:"uniform",group:0,binding:6,type:"struct:Materials",resource:{resourceKind:"uniform-buffer",structName:"Materials",structEmitted:"Materials"},stages:["fragment"],rule:"std140",layout:{kind:"struct",size:64,fields:[{name:"sand",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"wetFactor",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"rock",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"rockSlope",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"grass",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"grassLine",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"soil",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"cell",offset:60,layout:{kind:"scalar",type:"f32"}}]}},{name:"wetTex",emitted:"wetTex",emittedGlsl:"wetTex",space:"uniform",group:0,binding:7,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"slope",emitted:"slope",emittedGlsl:"slope",space:"uniform",group:0,binding:8,type:"texture_2d_array<f32>",resource:{resourceKind:"texture",textureDim:"2d-array",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"smp",emitted:"smp",space:"uniform",group:0,binding:9,type:"sampler",resource:{resourceKind:"sampler"},stages:["fragment"]},{name:"O",emitted:"O",emittedGlsl:"O",space:"uniform",group:0,binding:10,type:"struct:Optics",resource:{resourceKind:"uniform-buffer",structName:"Optics",structEmitted:"Optics"},stages:["fragment"],rule:"std140",layout:{kind:"struct",size:96,fields:[{name:"attenuation",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"index",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"scattering",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"particleG",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"backscatter",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"subgridSlope",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"particleScattering",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"foamAlbedo",offset:60,layout:{kind:"scalar",type:"f32"}},{name:"white",offset:64,layout:{kind:"vector",size:3,type:"f32"}},{name:"reflectanceFactor",offset:76,layout:{kind:"scalar",type:"f32"}},{name:"upwindShare",offset:80,layout:{kind:"scalar",type:"f32"}}]}}],entries:[{name:"skyVs",emitted:"skyVs",stage:"vertex",inputs:[{name:"vi",emitted:"vi",type:"u32",builtin:"vertex_index"}],outputs:[{name:"_ret",emitted:"_ret",type:"vec4<f32>",builtin:"position"}],bindings:[],line:{file:"/home/user/typeshade/scratch/ocean/src/scene.shade.ts",line:18}},{name:"skyFs",emitted:"skyFs",stage:"fragment",inputs:[{name:"p",emitted:"p",type:"vec4<f32>",builtin:"position"}],outputs:[{name:"color",emitted:"color",type:"vec4<f32>",location:0},{name:"depth",emitted:"depth",type:"f32",location:1}],bindings:[{name:"V",writes:!1},{name:"A",writes:!1},{name:"skyTex",writes:!1},{name:"skySmp",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/scene.shade.ts",line:25}},{name:"terrainVs",emitted:"terrainVs",stage:"vertex",inputs:[{name:"vi",emitted:"vi",type:"u32",builtin:"vertex_index"}],outputs:[{name:"pos",emitted:"pos",type:"vec4<f32>",builtin:"position"},{name:"world",emitted:"world",type:"vec3<f32>",location:0,interpolate:["perspective","center"],emittedGlsl:"world"}],bindings:[{name:"V",writes:!1},{name:"terrainTex",writes:!1},{name:"clampSmp",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/scene.shade.ts",line:31}},{name:"terrainFs",emitted:"terrainFs",stage:"fragment",inputs:[{name:"pos",emitted:"pos",type:"vec4<f32>",builtin:"position"},{name:"world",emitted:"world",type:"vec3<f32>",location:0,interpolate:["perspective","center"],emittedGlsl:"world"}],outputs:[{name:"color",emitted:"color",type:"vec4<f32>",location:0},{name:"depth",emitted:"depth",type:"f32",location:1}],bindings:[{name:"V",writes:!1},{name:"terrainTex",writes:!1},{name:"clampSmp",writes:!1},{name:"A",writes:!1},{name:"skyTex",writes:!1},{name:"skySmp",writes:!1},{name:"M",writes:!1},{name:"wetTex",writes:!1},{name:"slope",writes:!1},{name:"smp",writes:!1},{name:"O",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/scene.shade.ts",line:39}}],structs:[{name:"Cascade",emitted:"Cascade",fields:[{name:"length",emitted:"length",type:"f32"},{name:"shortWave",emitted:"shortWave",type:"f32"},{name:"longWave",emitted:"longWave",type:"f32"},{name:"variance",emitted:"variance",type:"f32"}],uniform:{name:"Cascade",emitted:"Cascade",size:16,align:16,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shortWave",emitted:"shortWave",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"longWave",emitted:"longWave",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"variance",emitted:"variance",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Cascade",emitted:"Cascade",size:16,align:4,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shortWave",emitted:"shortWave",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"longWave",emitted:"longWave",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"variance",emitted:"variance",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"View",emitted:"View",fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>"},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>"},{name:"camera",emitted:"camera",type:"vec3<f32>"},{name:"time",emitted:"time",type:"f32"},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>"},{name:"horizon",emitted:"horizon",type:"f32"},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>"},{name:"exposure",emitted:"exposure",type:"f32"},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>"},{name:"debug",emitted:"debug",type:"f32"},{name:"grid",emitted:"grid",type:"vec2<f32>"},{name:"screen",emitted:"screen",type:"vec2<f32>"},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>"},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>"},{name:"terrainSize",emitted:"terrainSize",type:"f32"},{name:"dt",emitted:"dt",type:"f32"},{name:"setup",emitted:"setup",type:"f32"},{name:"swash",emitted:"swash",type:"f32"},{name:"swashPeriod",emitted:"swashPeriod",type:"f32"},{name:"surfWidth",emitted:"surfWidth",type:"f32"},{name:"deanA",emitted:"deanA",type:"f32"},{name:"filmRate",emitted:"filmRate",type:"f32"},{name:"dampRate",emitted:"dampRate",type:"f32"},{name:"waterOff",emitted:"waterOff",type:"f32"},{name:"shoalDepth",emitted:"shoalDepth",type:"f32"},{name:"hs",emitted:"hs",type:"f32"},{name:"fadeOff",emitted:"fadeOff",type:"f32"},{name:"windAngle",emitted:"windAngle",type:"f32"},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>"},{name:"shoal",emitted:"shoal",type:"array<f32,32>"},{name:"breaking",emitted:"breaking",type:"array<f32,32>"},{name:"tile",emitted:"tile",type:"vec2<f32>"}],uniform:{name:"View",emitted:"View",size:1376,align:16,fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>",offset:0,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>",offset:64,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",emitted:"camera",type:"vec3<f32>",offset:128,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"time",emitted:"time",type:"f32",offset:140,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:144,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"horizon",emitted:"horizon",type:"f32",offset:156,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>",offset:160,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"exposure",emitted:"exposure",type:"f32",offset:172,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>",offset:176,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"debug",emitted:"debug",type:"f32",offset:188,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grid",emitted:"grid",type:"vec2<f32>",offset:192,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"screen",emitted:"screen",type:"vec2<f32>",offset:200,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>",offset:208,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>",offset:216,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainSize",emitted:"terrainSize",type:"f32",offset:224,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:228,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"setup",emitted:"setup",type:"f32",offset:232,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swash",emitted:"swash",type:"f32",offset:236,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swashPeriod",emitted:"swashPeriod",type:"f32",offset:240,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"surfWidth",emitted:"surfWidth",type:"f32",offset:244,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"deanA",emitted:"deanA",type:"f32",offset:248,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"filmRate",emitted:"filmRate",type:"f32",offset:252,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dampRate",emitted:"dampRate",type:"f32",offset:256,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"waterOff",emitted:"waterOff",type:"f32",offset:260,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shoalDepth",emitted:"shoalDepth",type:"f32",offset:264,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"hs",emitted:"hs",type:"f32",offset:268,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fadeOff",emitted:"fadeOff",type:"f32",offset:272,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:276,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:288,align:16,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}},{name:"shoal",emitted:"shoal",type:"array<f32,32>",offset:336,align:16,size:512,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:16}},{name:"breaking",emitted:"breaking",type:"array<f32,32>",offset:848,align:16,size:512,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:16}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:1360,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"View",emitted:"View",size:592,align:16,fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>",offset:0,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>",offset:64,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",emitted:"camera",type:"vec3<f32>",offset:128,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"time",emitted:"time",type:"f32",offset:140,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:144,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"horizon",emitted:"horizon",type:"f32",offset:156,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>",offset:160,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"exposure",emitted:"exposure",type:"f32",offset:172,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>",offset:176,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"debug",emitted:"debug",type:"f32",offset:188,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grid",emitted:"grid",type:"vec2<f32>",offset:192,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"screen",emitted:"screen",type:"vec2<f32>",offset:200,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>",offset:208,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>",offset:216,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainSize",emitted:"terrainSize",type:"f32",offset:224,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:228,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"setup",emitted:"setup",type:"f32",offset:232,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swash",emitted:"swash",type:"f32",offset:236,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swashPeriod",emitted:"swashPeriod",type:"f32",offset:240,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"surfWidth",emitted:"surfWidth",type:"f32",offset:244,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"deanA",emitted:"deanA",type:"f32",offset:248,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"filmRate",emitted:"filmRate",type:"f32",offset:252,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dampRate",emitted:"dampRate",type:"f32",offset:256,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"waterOff",emitted:"waterOff",type:"f32",offset:260,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shoalDepth",emitted:"shoalDepth",type:"f32",offset:264,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"hs",emitted:"hs",type:"f32",offset:268,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fadeOff",emitted:"fadeOff",type:"f32",offset:272,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:276,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:280,align:4,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}},{name:"shoal",emitted:"shoal",type:"array<f32,32>",offset:328,align:4,size:128,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:4}},{name:"breaking",emitted:"breaking",type:"array<f32,32>",offset:456,align:4,size:128,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:4}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:584,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}},{name:"Atmosphere",emitted:"Atmosphere",fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>"},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32"},{name:"ozone",emitted:"ozone",type:"vec3<f32>"},{name:"mieHeight",emitted:"mieHeight",type:"f32"},{name:"solar",emitted:"solar",type:"vec3<f32>"},{name:"mieScattering",emitted:"mieScattering",type:"f32"},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>"},{name:"mieExtinction",emitted:"mieExtinction",type:"f32"},{name:"mieG",emitted:"mieG",type:"f32"},{name:"bottom",emitted:"bottom",type:"f32"},{name:"top",emitted:"top",type:"f32"},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32"},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32"},{name:"observer",emitted:"observer",type:"f32"},{name:"tile",emitted:"tile",type:"vec2<f32>"}],uniform:{name:"Atmosphere",emitted:"Atmosphere",size:96,align:16,fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"ozone",emitted:"ozone",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieHeight",emitted:"mieHeight",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"solar",emitted:"solar",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieScattering",emitted:"mieScattering",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieExtinction",emitted:"mieExtinction",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"mieG",emitted:"mieG",type:"f32",offset:64,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"bottom",emitted:"bottom",type:"f32",offset:68,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"top",emitted:"top",type:"f32",offset:72,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"observer",emitted:"observer",type:"f32",offset:84,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:88,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"Atmosphere",emitted:"Atmosphere",size:96,align:16,fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"ozone",emitted:"ozone",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieHeight",emitted:"mieHeight",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"solar",emitted:"solar",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieScattering",emitted:"mieScattering",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieExtinction",emitted:"mieExtinction",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"mieG",emitted:"mieG",type:"f32",offset:64,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"bottom",emitted:"bottom",type:"f32",offset:68,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"top",emitted:"top",type:"f32",offset:72,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"observer",emitted:"observer",type:"f32",offset:84,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:88,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}},{name:"Optics",emitted:"Optics",fields:[{name:"attenuation",emitted:"attenuation",type:"vec3<f32>"},{name:"index",emitted:"index",type:"f32"},{name:"scattering",emitted:"scattering",type:"vec3<f32>"},{name:"particleG",emitted:"particleG",type:"f32"},{name:"backscatter",emitted:"backscatter",type:"vec3<f32>"},{name:"subgridSlope",emitted:"subgridSlope",type:"f32"},{name:"particleScattering",emitted:"particleScattering",type:"vec3<f32>"},{name:"foamAlbedo",emitted:"foamAlbedo",type:"f32"},{name:"white",emitted:"white",type:"vec3<f32>"},{name:"reflectanceFactor",emitted:"reflectanceFactor",type:"f32"},{name:"upwindShare",emitted:"upwindShare",type:"f32"}],uniform:{name:"Optics",emitted:"Optics",size:96,align:16,fields:[{name:"attenuation",emitted:"attenuation",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"index",emitted:"index",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"scattering",emitted:"scattering",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"particleG",emitted:"particleG",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"backscatter",emitted:"backscatter",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"subgridSlope",emitted:"subgridSlope",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"particleScattering",emitted:"particleScattering",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"foamAlbedo",emitted:"foamAlbedo",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"white",emitted:"white",type:"vec3<f32>",offset:64,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"reflectanceFactor",emitted:"reflectanceFactor",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"upwindShare",emitted:"upwindShare",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Optics",emitted:"Optics",size:96,align:16,fields:[{name:"attenuation",emitted:"attenuation",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"index",emitted:"index",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"scattering",emitted:"scattering",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"particleG",emitted:"particleG",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"backscatter",emitted:"backscatter",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"subgridSlope",emitted:"subgridSlope",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"particleScattering",emitted:"particleScattering",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"foamAlbedo",emitted:"foamAlbedo",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"white",emitted:"white",type:"vec3<f32>",offset:64,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"reflectanceFactor",emitted:"reflectanceFactor",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"upwindShare",emitted:"upwindShare",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"Materials",emitted:"Materials",fields:[{name:"sand",emitted:"sand",type:"vec3<f32>"},{name:"wetFactor",emitted:"wetFactor",type:"f32"},{name:"rock",emitted:"rock",type:"vec3<f32>"},{name:"rockSlope",emitted:"rockSlope",type:"f32"},{name:"grass",emitted:"grass",type:"vec3<f32>"},{name:"grassLine",emitted:"grassLine",type:"f32"},{name:"soil",emitted:"soil",type:"vec3<f32>"},{name:"cell",emitted:"cell",type:"f32"}],uniform:{name:"Materials",emitted:"Materials",size:64,align:16,fields:[{name:"sand",emitted:"sand",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"wetFactor",emitted:"wetFactor",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rock",emitted:"rock",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rockSlope",emitted:"rockSlope",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grass",emitted:"grass",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"grassLine",emitted:"grassLine",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"soil",emitted:"soil",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"cell",emitted:"cell",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Materials",emitted:"Materials",size:64,align:16,fields:[{name:"sand",emitted:"sand",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"wetFactor",emitted:"wetFactor",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rock",emitted:"rock",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rockSlope",emitted:"rockSlope",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grass",emitted:"grass",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"grassLine",emitted:"grassLine",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"soil",emitted:"soil",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"cell",emitted:"cell",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"Ground",emitted:"Ground",fields:[{name:"radiance",emitted:"radiance",type:"vec3<f32>"},{name:"sandW",emitted:"sandW",type:"f32"},{name:"grassW",emitted:"grassW",type:"f32"},{name:"rockW",emitted:"rockW",type:"f32"},{name:"damp",emitted:"damp",type:"f32"},{name:"film",emitted:"film",type:"f32"},{name:"under",emitted:"under",type:"f32"}],uniform:{name:"Ground",emitted:"Ground",size:48,align:16,fields:[{name:"radiance",emitted:"radiance",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"sandW",emitted:"sandW",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grassW",emitted:"grassW",type:"f32",offset:16,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rockW",emitted:"rockW",type:"f32",offset:20,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"damp",emitted:"damp",type:"f32",offset:24,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"film",emitted:"film",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"under",emitted:"under",type:"f32",offset:32,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Ground",emitted:"Ground",size:48,align:16,fields:[{name:"radiance",emitted:"radiance",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"sandW",emitted:"sandW",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grassW",emitted:"grassW",type:"f32",offset:16,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rockW",emitted:"rockW",type:"f32",offset:20,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"damp",emitted:"damp",type:"f32",offset:24,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"film",emitted:"film",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"under",emitted:"under",type:"f32",offset:32,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"SceneOut",emitted:"SceneOut",fields:[{name:"color",emitted:"color",type:"vec4<f32>"},{name:"depth",emitted:"depth",type:"f32"}]},{name:"TerrainVarying",emitted:"TerrainVarying",fields:[{name:"pos",emitted:"pos",type:"vec4<f32>"},{name:"world",emitted:"world",type:"vec3<f32>"}]}],overrides:[],features:[],gl:{vertices:{skyVs:{vertex:`#version 300 es
precision highp float;
precision highp int;

const float PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;

void main() {
  uint vi = uint(gl_VertexID);
  float x = ((float((vi & 1u)) * 4.0) - 1.0);
  float y = ((float((vi >> 1u)) * 4.0) - 1.0);
  gl_Position = vec4(x, y, 1.0, 1.0);
}
`,blocks:{},samplers:{}},terrainVs:{vertex:`#version 300 es
precision highp float;
precision highp int;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};

struct TerrainVarying {
  vec4 pos;
  vec3 world;
};
const float PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

uniform sampler2D terrainTex;
uint _udiv(uint a, uint b) {
  return a / max(b, 1u);
}

uint _urem(uint a, uint b) {
  return a % max(b, 1u);
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
vec4 terrainSample(vec2 p) {
  return textureLod(terrainTex, ((p / V.terrainSize) + 0.5), 0.0);
}
out vec3 world;

TerrainVarying terrainVs_impl(uint vi) {
  uint _i1a1 = _f2u(V.terrainMesh.x);
  uint _i1_quad = (vi / 6u);
  uint _i1_corner = (vi % 6u);
  float _i1_cx = float((_urem(_i1_quad, _i1a1) + uint((((_i1_corner == 1u) || (_i1_corner == 3u)) || (_i1_corner == 4u)))));
  float _i1_cy = float((_udiv(_i1_quad, _i1a1) + uint((((_i1_corner == 2u) || (_i1_corner == 4u)) || (_i1_corner == 5u)))));
  vec2 _i1ret = vec2(_i1_cx, _i1_cy);
  vec2 c = (_i1ret / V.terrainMesh);
  vec2 p = ((c - 0.5) * V.terrainSize);
  vec3 world = vec3(p.x, terrainSample(p).x, p.y);
  return TerrainVarying((V.viewProj * vec4(world, 1.0)), world);
}

void main() {
  TerrainVarying _out = terrainVs_impl(uint(gl_VertexID));
  gl_Position = _out.pos;
  world = _out.world;
}
`,blocks:{V:"View"},samplers:{terrainTex:"clampSmp"}}},draws:{skyFs:{fragment:`#version 300 es
precision highp float;
precision highp int;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};
const float PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

layout(std140) uniform Atmosphere {
  vec3 rayleigh;
  float rayleighHeight;
  vec3 ozone;
  float mieHeight;
  vec3 solar;
  float mieScattering;
  vec3 sunDir;
  float mieExtinction;
  float mieG;
  float bottom;
  float top;
  float sunCosRadius;
  float sunSolidAngle;
  float observer;
  vec2 tile;
} A;

uniform sampler2D skyTex;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

vec3 skyRadiance(vec3 dir) {
  vec2 size = vec2(uvec2(textureSize(skyTex, 0)));
  float elevation = asin(clamp(dir.y, 0.0, 1.0));
  float u = (atan(dir.z, dir.x) / (2.0 * PI));
  float v = sqrt((elevation / (0.5 * PI)));
  return textureLod(skyTex, vec2(u, (((v * (size.y - 1.0)) + 0.5) / size.y)), 0.0).rgb;
}
layout(location = 0) out vec4 color;
layout(location = 1) out float depth;

void main() {
  vec4 p = gl_FragCoord;
  vec2 _i0a0 = p.xy;
  float _gv0 = (((_i0a0.x / V.screen.x) * 2.0) - 1.0);
  float _gv1 = (1.0 - ((_i0a0.y / V.screen.y) * 2.0));
  vec4 _i0_near = (V.invViewProj * vec4(_gv0, _gv1, 0.0, 1.0));
  vec4 _i0_far = (V.invViewProj * vec4(_gv0, _gv1, 1.0, 1.0));
  vec3 _i0ret = normalize(((_i0_far.xyz / _i0_far.w) - (_i0_near.xyz / _i0_near.w)));
  color = vec4((skyRadiance(_i0ret) + ((V.sunIrradiance / A.sunSolidAngle) * _smoothstep_f32((A.sunCosRadius - 0.000002), (A.sunCosRadius + 0.000002), dot(_i0ret, A.sunDir)))), 1.0);
  depth = 1.0;
}
`,blocks:{V:"View",A:"Atmosphere"},samplers:{skyTex:"skySmp"}},terrainFs:{fragment:`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};

struct Ground {
  vec3 radiance;
  float sandW;
  float grassW;
  float rockW;
  float damp;
  float film;
  float under;
};
const float PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

uniform sampler2D terrainTex;

layout(std140) uniform Atmosphere {
  vec3 rayleigh;
  float rayleighHeight;
  vec3 ozone;
  float mieHeight;
  vec3 solar;
  float mieScattering;
  vec3 sunDir;
  float mieExtinction;
  float mieG;
  float bottom;
  float top;
  float sunCosRadius;
  float sunSolidAngle;
  float observer;
  vec2 tile;
} A;

uniform sampler2D skyTex;

layout(std140) uniform Materials {
  vec3 sand;
  float wetFactor;
  vec3 rock;
  float rockSlope;
  vec3 grass;
  float grassLine;
  vec3 soil;
  float cell;
} M;

uniform sampler2D wetTex;

uniform sampler2DArray slope;

layout(std140) uniform Optics {
  vec3 attenuation;
  float index;
  vec3 scattering;
  float particleG;
  vec3 backscatter;
  float subgridSlope;
  vec3 particleScattering;
  float foamAlbedo;
  vec3 white;
  float reflectanceFactor;
  float upwindShare;
} O;
int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}

ivec2 _f2i(vec2 x) {
  return ivec2(_f2i(x.x), _f2i(x.y));
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

vec4 terrainSample(vec2 p) {
  return textureLod(terrainTex, ((p / V.terrainSize) + 0.5), 0.0);
}

vec3 skyRadiance(vec3 dir) {
  vec2 size = vec2(uvec2(textureSize(skyTex, 0)));
  float elevation = asin(clamp(dir.y, 0.0, 1.0));
  float u = (atan(dir.z, dir.x) / (2.0 * PI));
  float v = sqrt((elevation / (0.5 * PI)));
  return textureLod(skyTex, vec2(u, (((v * (size.y - 1.0)) + 0.5) / size.y)), 0.0).rgb;
}

float fresnel(float cosI, float n) {
  float c = clamp(cosI, 0.0, 1.0);
  float sinT2 = ((1.0 - (c * c)) / (n * n));
  float cosT = sqrt(max((1.0 - sinT2), 0.0));
  float _lc0 = (n * cosT);
  float rs = ((c - _lc0) / (c + _lc0));
  float _lc1 = (n * c);
  float rp = ((_lc1 - cosT) / (_lc1 + cosT));
  return (0.5 * ((rs * rs) + (rp * rp)));
}

uint hash32(uint x) {
  uint a = ((x ^ (x >> 16u)) * 2246822519u);
  uint b = ((a ^ (a >> 13u)) * 3266489917u);
  return (b ^ (b >> 16u));
}

vec2 gradient(ivec2 p) {
  float a = (((float((hash32(((uint(p.x) * 2654435761u) + hash32(uint(p.y)))) >> 8u)) + 0.5) * 5.960464477539063e-8) * TAU);
  return vec2(cos(a), sin(a));
}

float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = (p - i);
  vec2 u = (((f * f) * f) * ((f * ((f * 6.0) - 15.0)) + 10.0));
  ivec2 c = _f2i(i);
  float a = dot(gradient(c), f);
  float b = dot(gradient((c + ivec2(1, 0))), (f - vec2(1.0, 0.0)));
  float d = dot(gradient((c + ivec2(0, 1))), (f - vec2(0.0, 1.0)));
  float e = dot(gradient((c + ivec2(1, 1))), (f - vec2(1.0, 1.0)));
  return (mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356);
}

float fbm(vec2 p, int octaves) {
  vec2 _licm0 = vec2(17.3, 9.1);
  float sum = 0.0;
  float amp = 0.5;
  vec2 q = p;
  for (int o = 0; (o < octaves); o = (o + 1)) {
    sum += (amp * gnoise(q));
    q = ((q * 2.0) + _licm0);
    amp *= 0.5;
  }
  return sum;
}

float sunShadow(vec3 world) {
  vec2 _licm0 = world.xz;
  float _licm1 = world.y;
  vec3 sun = V.sunDir;
  float flat_ = length(sun.xz);
  float _gv0 = max(flat_, 0.0001);
  vec2 dir = (sun.xz / _gv0);
  float rise = (sun.y / _gv0);
  float lit = 1.0;
  float reach = (M.cell * 1.5);
  for (int i = 0; (i < 28); i = (i + 1)) {
    float h = terrainSample((_licm0 + (dir * reach))).x;
    float ray = (_licm1 + (rise * reach));
    lit = min(lit, clamp(((((ray - h) / reach) * 12.0) + 0.5), 0.0, 1.0));
    reach *= 1.22;
  }
  return lit;
}

vec2 slopeAt(vec2 p, float amplitude, float depth) {
  Cascade[3] _licm0 = V.cascades;
  float _licm1 = (-depth);
  vec2 sum = vec2(0.0, 0.0);
  for (uint c = 0u; (c < 3u); c = (c + 1u)) {
    float _gv0 = _licm0[c].length;
    float sharp = exp((_licm1 / (0.15 * _gv0)));
    sum += (textureLod(slope, vec3((p / _gv0), float(c)), 0.0).xy * sharp);
  }
  return (sum * amplitude);
}

vec2 bedOffset(vec2 surface, float depth, float amplitude) {
  vec2 s = slopeAt(surface, amplitude, depth);
  vec3 r = refract((-V.sunDir), normalize(vec3((-s.x), 1.0, (-s.y))), (1.0 / O.index));
  return (surface + ((r.xz / max((-r.y), 0.05)) * depth));
}
in vec3 world;
layout(location = 0) out vec4 color;
layout(location = 1) out float depth;

void main() {
  vec3 _i8a0 = world;
  vec2 _i8_p = _i8a0.xz;
  vec4 _i8_s = terrainSample(_i8_p);
  float _i8_h = _i8a0.y;
  float _i8_a1 = M.cell;
  vec2 _lc0 = vec2(_i8_a1, 0.0);
  float _i8_hx = (terrainSample((_i8_p + _lc0)).x - terrainSample((_i8_p - _lc0)).x);
  vec2 _lc1 = vec2(0.0, _i8_a1);
  float _i8_hz = (terrainSample((_i8_p + _lc1)).x - terrainSample((_i8_p - _lc1)).x);
  vec3 _i8_ret = normalize(vec3((-_i8_hx), (2.0 * _i8_a1), (-_i8_hz)));
  float _i8_tangent = (sqrt(max((1.0 - (_i8_ret.y * _i8_ret.y)), 0.0)) / max(_i8_ret.y, 0.05));
  float _i8_patch = fbm((_i8_p / 23.0), 4);
  float _gv9 = distance(V.camera, _i8a0);
  float _gv0 = (1.0 - smoothstep(60.0, 300.0, _gv9));
  float _i8_grain = (fbm((_i8_p / 1.7), 3) * _gv0);
  float _i8_rockW = _smoothstep_f32((M.rockSlope * 0.72), M.rockSlope, (_i8_tangent + (0.25 * _i8_patch)));
  float _i8_coastal = (1.0 - smoothstep(4.0, 9.0, (_i8_h + (2.0 * _i8_patch))));
  float _gv1 = (1.0 - _i8_rockW);
  float _i8_sandW = clamp((max((_i8_s.y * _i8_coastal), (1.0 - smoothstep(0.2, 0.8, _i8_h))) * _gv1), 0.0, 1.0);
  float _gv2 = (1.0 - _i8_sandW);
  float _i8_grassW = ((_gv2 * _gv1) * _smoothstep_f32(M.grassLine, (M.grassLine + 3.0), (_i8_h + (3.0 * _i8_patch))));
  float _i8_soilW = max(((_gv2 - _i8_rockW) - _i8_grassW), 0.0);
  float _i8_near = (1.0 - smoothstep(150.0, 600.0, _gv9));
  float _i8_strata = (0.9 + ((0.25 * _i8_near) * gnoise(vec2(((_i8_h * 0.11) + (_i8_patch * 1.5)), 0.5))));
  float _lc2 = (1.0 + (0.3 * _i8_grain));
  vec3 _i8_albedo = (((((M.sand * (1.0 + (0.12 * _i8_grain))) * _i8_sandW) + (((M.rock * _i8_strata) * _lc2) * _i8_rockW)) + ((M.grass * ((1.0 + (0.5 * _i8_patch)) + (0.2 * _i8_grain))) * _i8_grassW)) + ((M.soil * _lc2) * _i8_soilW));
  float _i8_bumpiness = (((((_gv0 * 0.5) * _i8_rockW) + (0.08 * _i8_sandW)) + (0.25 * _i8_grassW)) + (0.2 * _i8_soilW));
  vec2 _cse0 = vec2(0.35, 0.0);
  vec2 _cse1 = vec2(0.0, 0.35);
  vec2 _i8_bump = vec2((fbm(((_i8_p + _cse0) / 1.3), 3) - fbm(((_i8_p - _cse0) / 1.3), 3)), (fbm(((_i8_p + _cse1) / 1.3), 3) - fbm(((_i8_p - _cse1) / 1.3), 3)));
  vec3 _i8_n = normalize((_i8_ret + ((vec3((-_i8_bump.x), 0.0, (-_i8_bump.y)) * (_i8_bumpiness / 0.7)) * 1.3)));
  vec4 _i8_wet = textureLod(wetTex, ((_i8_p / V.terrainSize) + 0.5), 0.0);
  float _i8_a1_ = max((-_i8_s.z), 0.0);
  float _i8_travel = ((1.5 * pow(_i8_a1_, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
  float _i8_theta = (((shore_TAU * (V.time + _i8_travel)) / V.swashPeriod) + ((1.7 * sin(((_i8_p.x / 47.0) + (1.3 * sin((_i8_p.y / 61.0)))))) + (1.1 * sin(((_i8_p.y / 38.0) + 0.6)))));
  float _i8_shape = ((sin(_i8_theta) + (0.25 * sin(((2.0 * _i8_theta) + 1.2)))) / 1.12);
  float _i8_ret_ = ((V.setup + ((0.5 * V.swash) * _i8_shape)) * clamp((1.0 - (_i8_a1_ / V.surfWidth)), 0.0, 1.0));
  bool _i8_under = (false || ((_i8_h < _i8_ret_) && (V.waterOff == 0.0)));
  float _gv3 = float(_i8_under);
  float _i8_damp = max(smoothstep(-0.02, 0.1, (_i8_wet.x - _i8_h)), _gv3);
  float _i8_film = (((max(smoothstep(0.0, 0.05, (_i8_wet.y - _i8_h)), 0.0) * (1.0 - smoothstep(0.02, 0.3, (_i8_h - _i8_ret_)))) * float((_i8_under == false))) * _i8_sandW);
  _i8_albedo *= mix(1.0, M.wetFactor, (_i8_damp * (1.0 - _i8_grassW)));
  vec3 _i8_sun = V.sunDir;
  float _i8_shadow = sunShadow(_i8a0);
  float _i8_skyVis = (0.5 + (0.5 * _i8_n.y));
  float _i8_depth = max((_i8_ret_ - _i8_h), 0.0);
  vec3 _i8_sunLight = ((V.sunIrradiance * clamp(dot(_i8_n, _i8_sun), 0.0, 1.0)) * _i8_shadow);
  float _gv4 = max(_i8_sun.y, 0.0);
  vec3 _i8_ground = ((((V.sunIrradiance * _gv4) + V.skyIrradiance) * 0.2) * (1.0 - _i8_skyVis));
  vec3 _gv5 = (V.skyIrradiance * _i8_skyVis);
  vec3 _i8_skyLight = (_gv5 + _i8_ground);
  if (_i8_under) {
    vec3 _cse2 = vec3(0.0, 1.0, 0.0);
    float _cse3 = (1.0 / O.index);
    vec3 _i8_inWater = refract((-_i8_sun), _cse2, _cse3);
    float _i8_down = max((-_i8_inWater.y), 0.05);
    float _i8_enter = (((1.0 - fresnel(_i8_sun.y, O.index)) * _gv4) / _i8_down);
    float _i8_a0 = (-_i8_s.x);
    float _i8_x = (sqrt(clamp((_i8_a0 / V.shoalDepth), 0.0, 1.0)) * 31.0);
    uint _i8_i = _f2u(min(floor(_i8_x), 30.0));
    float _i8_f = (_i8_x - float(_i8_i));
    uint _lc3 = (_i8_i + 1u);
    vec2 _i8_ret_1 = vec2(mix(V.shoal[_i8_i], V.shoal[_lc3], _i8_f), 0.0);
    float _i8_ret_2 = _i8_ret_1.x;
    vec3 _i8_flat = refract((-V.sunDir), _cse2, _cse3);
    vec2 _i8_surface = (_i8_p - ((_i8_flat.xz / max((-_i8_flat.y), 0.05)) * _i8_depth));
    float _i8_e = max(0.1, (0.04 * _i8_depth));
    vec2 _gv6 = vec2(_i8_e, 0.0);
    vec2 _i8_px = bedOffset((_i8_surface + _gv6), _i8_depth, _i8_ret_2);
    vec2 _i8_mx = bedOffset((_i8_surface - _gv6), _i8_depth, _i8_ret_2);
    vec2 _gv7 = vec2(0.0, _i8_e);
    vec2 _i8_pz = bedOffset((_i8_surface + _gv7), _i8_depth, _i8_ret_2);
    vec2 _i8_mz = bedOffset((_i8_surface - _gv7), _i8_depth, _i8_ret_2);
    float _gv8 = (2.0 * _i8_e);
    vec2 _i8_dx = ((_i8_px - _i8_mx) / _gv8);
    vec2 _i8_dz = ((_i8_pz - _i8_mz) / _gv8);
    float _i8_area = abs(((_i8_dx.x * _i8_dz.y) - (_i8_dx.y * _i8_dz.x)));
    float _i8_ret_3 = min((1.0 / max(_i8_area, 0.15)), 5.0);
    float _i8_focus = mix(1.0, _i8_ret_3, exp(((-_gv9) / 180.0)));
    vec3 _cse4 = (-O.attenuation);
    _i8_sunLight = (((((V.sunIrradiance * _i8_enter) * clamp(dot(_i8_n, (-_i8_inWater)), 0.0, 1.0)) * _i8_shadow) * _i8_focus) * exp((_cse4 * (_i8_depth / _i8_down))));
    _i8_skyLight = ((_gv5 * (1.0 - fresnel(0.5, O.index))) * exp((_cse4 * _i8_depth)));
  }
  vec3 _i8_radiance = ((_i8_albedo / bed_PI) * (_i8_sunLight + _i8_skyLight));
  vec3 _i8_toEye = normalize((V.camera - _i8a0));
  vec3 _i8_mirror = reflect((-_i8_toEye), _i8_ret);
  float _i8_shine = fresnel(clamp(dot(_i8_ret, _i8_toEye), 0.0, 1.0), O.index);
  vec3 _i8_reflected = skyRadiance(vec3(_i8_mirror.x, abs(_i8_mirror.y), _i8_mirror.z));
  _i8_radiance = mix(_i8_radiance, ((_i8_radiance * (1.0 - _i8_shine)) + (_i8_reflected * _i8_shine)), _i8_film);
  Ground _i8ret = Ground(_i8_radiance, _i8_sandW, _i8_grassW, _i8_rockW, _i8_damp, _i8_film, _gv3);
  vec3 toEye = normalize((V.camera - world));
  vec3 radiance = _i8ret.radiance;
  if ((_i8ret.under < 0.5)) {
    vec3 _i3a1 = (-toEye);
    float _i3a2 = distance(V.camera, world);
    vec3 _i3_through = exp(((-(A.rayleigh + vec3(A.mieExtinction))) * _i3a2));
    vec3 _i3_flat = normalize(vec3(_i3a1.x, 0.015, _i3a1.z));
    vec3 _i3ret = ((radiance * _i3_through) + (skyRadiance(_i3_flat) * (vec3(1.0, 1.0, 1.0) - _i3_through)));
    radiance = _i3ret;
  }
  radiance = mix(radiance, vec3(_i8ret.sandW, _i8ret.grassW, _i8ret.rockW), bvec3((V.debug == 1.0)));
  radiance = mix(radiance, vec3(_i8ret.damp, _i8ret.film, _i8ret.under), bvec3((V.debug == 2.0)));
  color = vec4(radiance, 1.0);
  depth = gl_FragCoord.z;
}
`,blocks:{V:"View",A:"Atmosphere",M:"Materials",O:"Optics"},samplers:{terrainTex:"clampSmp",skyTex:"skySmp",wetTex:"clampSmp",slope:"smp"}}}}},nh={schema:4,compiler:"0.1.0",wgsl:`const sky_PI: f32 = 3.14159265358979;
const optics_PI: f32 = 3.14159265358979;
const TAU: f32 = 6.28318530717959;
const shore_TAU: f32 = 6.28318530717959;
const GRAVITY: f32 = 9.81;
const bed_PI: f32 = 3.14159265358979;
const glitter_PI: f32 = 3.14159265358979;
const PI: f32 = 3.14159265358979;
const SURF_ACTIVE_DECAY: f32 = 0.6;
const SURF_RESIDUAL_DECAY: f32 = 3.53;
const SURF_DRIFT: f32 = 0.2;

struct _Pad16_f32 {
  @size(16) v: f32,
}

struct Cascade {
  length: f32,
  shortWave: f32,
  longWave: f32,
  variance: f32,
}

struct View {
  viewProj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  camera: vec3<f32>,
  time: f32,
  sunDir: vec3<f32>,
  horizon: f32,
  sunIrradiance: vec3<f32>,
  exposure: f32,
  skyIrradiance: vec3<f32>,
  debug: f32,
  grid: vec2<f32>,
  screen: vec2<f32>,
  terrainGrid: vec2<f32>,
  terrainMesh: vec2<f32>,
  terrainSize: f32,
  dt: f32,
  setup: f32,
  swash: f32,
  swashPeriod: f32,
  surfWidth: f32,
  deanA: f32,
  filmRate: f32,
  dampRate: f32,
  waterOff: f32,
  shoalDepth: f32,
  hs: f32,
  fadeOff: f32,
  windAngle: f32,
  @align(16) cascades: array<Cascade, 3>,
  @align(16) shoal: array<_Pad16_f32, 32>,
  @align(16) breaking: array<_Pad16_f32, 32>,
  tile: vec2<f32>,
}

struct Atmosphere {
  rayleigh: vec3<f32>,
  rayleighHeight: f32,
  ozone: vec3<f32>,
  mieHeight: f32,
  solar: vec3<f32>,
  mieScattering: f32,
  sunDir: vec3<f32>,
  mieExtinction: f32,
  mieG: f32,
  bottom: f32,
  top: f32,
  sunCosRadius: f32,
  sunSolidAngle: f32,
  observer: f32,
  tile: vec2<f32>,
}

struct Optics {
  attenuation: vec3<f32>,
  index: f32,
  scattering: vec3<f32>,
  particleG: f32,
  backscatter: vec3<f32>,
  subgridSlope: f32,
  particleScattering: vec3<f32>,
  foamAlbedo: f32,
  white: vec3<f32>,
  reflectanceFactor: f32,
  upwindShare: f32,
}

struct Materials {
  sand: vec3<f32>,
  wetFactor: f32,
  rock: vec3<f32>,
  rockSlope: f32,
  grass: vec3<f32>,
  grassLine: f32,
  soil: vec3<f32>,
  cell: f32,
}

struct Ground {
  radiance: vec3<f32>,
  sandW: f32,
  grassW: f32,
  rockW: f32,
  damp: f32,
  film: f32,
  under: f32,
}

struct SlopeFrame {
  normal: vec3<f32>,
  along: vec3<f32>,
  across: vec3<f32>,
  variance: vec2<f32>,
}

struct WaterVarying {
  @builtin(position) pos: vec4<f32>,
  @location(0) ground: vec2<f32>,
  @location(1) world: vec3<f32>,
  @location(2) amplitude: f32,
}

@group(0) @binding(0) var disp: texture_2d_array<f32>;
@group(0) @binding(1) var foam: texture_2d<f32>;
@group(0) @binding(2) var surfHist: texture_2d<f32>;
@group(0) @binding(3) var surfPrev: texture_2d<f32>;
@group(0) @binding(4) var surfNext: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var sceneColor: texture_2d<f32>;
@group(0) @binding(6) var sceneDepth: texture_2d<f32>;
@group(0) @binding(7) var<uniform> V: View;
@group(0) @binding(8) var terrainTex: texture_2d<f32>;
@group(0) @binding(9) var clampSmp: sampler;
@group(0) @binding(10) var<uniform> M: Materials;
@group(0) @binding(11) var wetTex: texture_2d<f32>;
@group(0) @binding(12) var slope: texture_2d_array<f32>;
@group(0) @binding(13) var smp: sampler;
@group(0) @binding(14) var<uniform> A: Atmosphere;
@group(0) @binding(15) var skyTex: texture_2d<f32>;
@group(0) @binding(16) var skySmp: sampler;
@group(0) @binding(17) var<uniform> O: Optics;

fn _smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32 {
  return select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi));
}

fn terrainSample(p: vec2<f32>) -> vec4<f32> {
  return textureSampleLevel(terrainTex, clampSmp, ((p / V.terrainSize) + 0.5), 0.0);
}

fn skyRadiance(dir: vec3<f32>) -> vec3<f32> {
  let size = vec2<f32>(textureDimensions(skyTex));
  let elevation = asin(clamp(dir.y, 0.0, 1.0));
  let u = (atan2(dir.z, dir.x) / (2.0 * sky_PI));
  let v = sqrt((elevation / (0.5 * sky_PI)));
  return textureSampleLevel(skyTex, skySmp, vec2<f32>(u, (((v * (size.y - 1.0)) + 0.5) / size.y)), 0.0).rgb;
}

fn fresnel(cosI: f32, n: f32) -> f32 {
  let c = clamp(cosI, 0.0, 1.0);
  let sinT2 = ((1.0 - (c * c)) / (n * n));
  let cosT = sqrt(max((1.0 - sinT2), 0.0));
  let _lc0 = (n * cosT);
  let rs = ((c - _lc0) / (c + _lc0));
  let _lc1 = (n * c);
  let rp = ((_lc1 - cosT) / (_lc1 + cosT));
  return (0.5 * ((rs * rs) + (rp * rp)));
}

fn display(radiance: vec3<f32>, exposure: f32) -> vec3<f32> {
  let _i8a0 = ((radiance / O.white) * exposure);
  let _i8_a = (_i8a0 * ((_i8a0 * 2.51) + 0.03));
  let _i8_b = ((_i8a0 * ((_i8a0 * 2.43) + 0.59)) + 0.14);
  let _i8_a0 = clamp((_i8_a / _i8_b), vec3<f32>(0.0), vec3<f32>(1.0));
  let _i8_low = (_i8_a0 * 12.92);
  let _i8_high = ((1.055 * pow(_i8_a0, vec3<f32>(0.4166666666666667))) - 0.055);
  let _i8_ret = select(_i8_high, _i8_low, (_i8_a0 <= vec3<f32>(0.0031308)));
  return _i8_ret;
}

fn hash32(x: u32) -> u32 {
  let a = ((x ^ (x >> 16u)) * 2246822519u);
  let b = ((a ^ (a >> 13u)) * 3266489917u);
  return (b ^ (b >> 16u));
}

fn unitOf(h: u32) -> f32 {
  return ((f32((h >> 8u)) + 0.5) * 5.960464477539063e-8);
}

fn cellHash(p: vec2<i32>) -> u32 {
  return hash32(((u32(p.x) * 2654435761u) + hash32(u32(p.y))));
}

fn gradient(p: vec2<i32>) -> vec2<f32> {
  let a = (unitOf(cellHash(p)) * TAU);
  return vec2<f32>(cos(a), sin(a));
}

fn gnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = (p - i);
  let u = (((f * f) * f) * ((f * ((f * 6.0) - 15.0)) + 10.0));
  let c = vec2<i32>(i);
  let a = dot(gradient(c), f);
  let b = dot(gradient((c + vec2<i32>(1, 0))), (f - vec2<f32>(1.0, 0.0)));
  let d = dot(gradient((c + vec2<i32>(0, 1))), (f - vec2<f32>(0.0, 1.0)));
  let e = dot(gradient((c + vec2<i32>(1, 1))), (f - vec2<f32>(1.0, 1.0)));
  return (mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356);
}

fn fbm(p: vec2<f32>, octaves: i32) -> f32 {
  let _licm0 = vec2<f32>(17.3, 9.1);
  var sum: f32 = 0.0;
  var amp: f32 = 0.5;
  var q: vec2<f32> = p;
  for (var o: i32 = 0; (o < octaves); o = (o + 1)) {
    sum += (amp * gnoise(q));
    q = ((q * 2.0) + _licm0);
    amp *= 0.5;
  }
  return sum;
}

fn table(depth: f32) -> vec2<f32> {
  let x = (sqrt(clamp((depth / V.shoalDepth), 0.0, 1.0)) * 31.0);
  let i = u32(min(floor(x), 30.0));
  let f = (x - f32(i));
  let _lc0 = (i + 1u);
  return vec2<f32>(mix(V.shoal[i].v, V.shoal[_lc0].v, f), mix(V.breaking[i].v, V.breaking[_lc0].v, f));
}

fn shoreLevel(p: vec2<f32>, offshore: f32) -> f32 {
  let travel = ((1.5 * pow(offshore, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
  let theta = (((shore_TAU * (V.time + travel)) / V.swashPeriod) + ((1.7 * sin(((p.x / 47.0) + (1.3 * sin((p.y / 61.0)))))) + (1.1 * sin(((p.y / 38.0) + 0.6)))));
  let shape = ((sin(theta) + (0.25 * sin(((2.0 * theta) + 1.2)))) / 1.12);
  return ((V.setup + ((0.5 * V.swash) * shape)) * clamp((1.0 - (offshore / V.surfWidth)), 0.0, 1.0));
}

fn sunShadow(world: vec3<f32>) -> f32 {
  let _licm0 = world.xz;
  let _licm1 = world.y;
  let sun = V.sunDir;
  let flat = length(sun.xz);
  let _gv0 = max(flat, 0.0001);
  let dir = (sun.xz / _gv0);
  let rise = (sun.y / _gv0);
  var lit: f32 = 1.0;
  var reach: f32 = (M.cell * 1.5);
  for (var i: i32 = 0; (i < 28); i = (i + 1)) {
    let h = terrainSample((_licm0 + (dir * reach))).x;
    let ray = (_licm1 + (rise * reach));
    lit = min(lit, clamp(((((ray - h) / reach) * 12.0) + 0.5), 0.0, 1.0));
    reach *= 1.22;
  }
  return lit;
}

fn slopeAt(p: vec2<f32>, amplitude: f32, depth: f32) -> vec2<f32> {
  let _licm1 = (-depth);
  var sum: vec2<f32> = vec2<f32>(0.0, 0.0);
  for (var c: u32 = 0u; (c < 3u); c = (c + 1u)) {
    let _gv0 = V.cascades[c].length;
    let sharp = exp((_licm1 / (0.15 * _gv0)));
    sum += (textureSampleLevel(slope, smp, (p / _gv0), c, 0.0).xy * sharp);
  }
  return (sum * amplitude);
}

fn bedOffset(surface: vec2<f32>, depth: f32, amplitude: f32) -> vec2<f32> {
  let s = slopeAt(surface, amplitude, depth);
  let r = refract((-V.sunDir), normalize(vec3<f32>((-s.x), 1.0, (-s.y))), (1.0 / O.index));
  return (surface + ((r.xz / max((-r.y), 0.05)) * depth));
}

fn directionVariance(f: ptr<function, SlopeFrame>, d: vec3<f32>) -> f32 {
  let x = dot(d, (*f).along);
  let y = dot(d, (*f).across);
  let _lc0 = (x * x);
  let _lc1 = (y * y);
  return ((((_lc0 * (*f).variance.x) + (_lc1 * (*f).variance.y)) + (1e-9 * (*f).variance.x)) / ((_lc0 + _lc1) + 1e-9));
}

fn smithLambda(cosine: f32, variance: f32) -> f32 {
  let c = clamp(cosine, 0.001, 0.9999);
  let a = (c / sqrt((((1.0 - (c * c)) * 2.0) * variance)));
  let _cse0 = sqrt(glitter_PI);
  let _lc0 = exp(((-a) * a));
  return max(((_lc0 - ((a * _cse0) * ((2.0 * _lc0) / ((2.319 * a) + sqrt((4.0 + ((1.52 * a) * a))))))) / ((2.0 * a) * _cse0)), 0.0);
}

fn meanSky(f: ptr<function, SlopeFrame>, toEye: vec3<f32>) -> vec3<f32> {
  let _licm0 = (*f).normal;
  let _licm1 = (*f).along;
  let _licm2 = (*f).across;
  let deviation = sqrt((*f).variance);
  let _cse0 = (-toEye);
  let mirror = reflect(_cse0, _licm0);
  var sum: vec3<f32> = vec3<f32>(0.0, 0.0, 0.0);
  var total: f32 = 0.0;
  for (var j: i32 = 0; (j < 3); j = (j + 1)) {
    let _licm3 = f32((j - 1));
    let _licm4 = select(0.16666666666666666, 0.6666666666666666, (j == 1));
    for (var i: i32 = 0; (i < 3); i = (i + 1)) {
      let glitter_slope = ((vec2<f32>(f32((i - 1)), _licm3) * 1.7320508) * deviation);
      let facet = normalize(((_licm0 + (_licm1 * glitter_slope.x)) + (_licm2 * glitter_slope.y)));
      let seen = (max(dot(facet, toEye), 0.0) / max(dot(facet, _licm0), 0.05));
      let weight = ((select(0.16666666666666666, 0.6666666666666666, (i == 1)) * _licm4) * seen);
      let r = reflect(_cse0, facet);
      sum += (skyRadiance(vec3<f32>(r.x, abs(r.y), r.z)) * weight);
      total += weight;
    }
  }
  let fallback = skyRadiance(vec3<f32>(mirror.x, abs(mirror.y), mirror.z));
  return select(fallback, (sum / max(total, 0.000001)), (total > 0.000001));
}

fn groundPoint(ndc: vec2<f32>) -> vec3<f32> {
  let near = (V.invViewProj * vec4<f32>(ndc.x, ndc.y, 0.0, 1.0));
  let far = (V.invViewProj * vec4<f32>(ndc.x, ndc.y, 1.0, 1.0));
  let a = (near.xyz / near.w);
  let b = (far.xyz / far.w);
  let dir = (b - a);
  let t = ((-a.y) / min(dir.y, -0.0001));
  return (a + (dir * t));
}

fn gridNdc(cell: vec2<f32>) -> vec2<f32> {
  let uv = (cell / V.grid);
  return vec2<f32>(((uv.x * 2.6) - 1.3), mix(-2.2, V.horizon, uv.y));
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> WaterVarying {
  let _licm1 = V.fadeOff;
  let _i1a1 = u32(V.grid.x);
  let _i1_quad = (vi / 6u);
  let _i1_corner = (vi % 6u);
  let _i1_cx = f32(((_i1_quad % _i1a1) + u32((((_i1_corner == 1u) || (_i1_corner == 3u)) || (_i1_corner == 4u)))));
  let _i1_cy = f32(((_i1_quad / _i1a1) + u32((((_i1_corner == 2u) || (_i1_corner == 4u)) || (_i1_corner == 5u)))));
  let _i1ret = vec2<f32>(_i1_cx, _i1_cy);
  let g = groundPoint(gridNdc(_i1ret));
  let gu = groundPoint(gridNdc((_i1ret + vec2<f32>(1.0, 0.0))));
  let gv = groundPoint(gridNdc((_i1ret + vec2<f32>(0.0, 1.0))));
  let spacing = max(distance(g, gu), distance(g, gv));
  var offset: vec3<f32> = vec3<f32>(0.0, 0.0, 0.0);
  for (var c: u32 = 0u; (c < 3u); c = (c + 1u)) {
    let s = textureSampleLevel(disp, smp, (g.xz / V.cascades[c].length), c, 0.0);
    let _i15_k = (1.0 - _smoothstep_f32((0.5 * V.cascades[c].shortWave), (0.5 * V.cascades[c].longWave), spacing));
    let _i15ret = max(_i15_k, _licm1);
    offset += (s.xyz * _i15ret);
  }
  let t = terrainSample(g.xz);
  let a = table((-t.x)).x;
  let world = vec3<f32>((g.x + (offset.x * a)), ((offset.y * a) + shoreLevel(g.xz, max((-t.z), 0.0))), (g.z + (offset.z * a)));
  return WaterVarying((V.viewProj * vec4<f32>(world, 1.0)), g.xz, world, a);
}

@vertex
fn screenVs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
  return vec4<f32>(((f32((vi & 1u)) * 4.0) - 1.0), ((f32((vi >> 1u)) * 4.0) - 1.0), 1.0, 1.0);
}

@fragment
fn blitFs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let linear = textureLoad(sceneColor, vec2<i32>(p.xy), 0u).rgb;
  var _sel0: vec3<f32>;
  if ((V.debug > 19.5)) {
    _sel0 = linear;
  } else {
    _sel0 = display(linear, V.exposure);
  }
  return vec4<f32>(_sel0, 1.0);
}

fn cellular(p: vec2<f32>) -> vec2<f32> {
  let base = floor(p);
  let f = (p - base);
  var nearest: f32 = 8.0;
  var second: f32 = 8.0;
  for (var j: i32 = -1; (j <= 1); j = (j + 1)) {
    for (var i: i32 = -1; (i <= 1); i = (i + 1)) {
      let h = cellHash((vec2<i32>(base) + vec2<i32>(i, j)));
      let site = (vec2<f32>(f32(i), f32(j)) + vec2<f32>(unitOf(h), unitOf(hash32((h ^ 1757159915u)))));
      let d = distance(site, f);
      second = select(second, select(d, nearest, (d < nearest)), (d < second));
      nearest = min(nearest, d);
    }
  }
  return vec2<f32>(nearest, second);
}

fn crestOf(height: f32, level: f32, amplitude: f32) -> f32 {
  return (smoothstep(0.22, 0.5, ((height - level) / max((V.hs * amplitude), 0.3))) * smoothstep(0.03, 0.12, amplitude));
}

fn frontOf(slopes: vec2<f32>) -> f32 {
  let heading = vec2<f32>(cos(V.windAngle), sin(V.windAngle));
  return smoothstep(0.02, 0.14, (-dot(slopes, heading)));
}

@compute @workgroup_size(8, 8)
fn surfStep(@builtin(global_invocation_id) gid: vec3<u32>) {
  let at = (gid.xy + vec2<u32>(V.tile));
  let p = ((((vec2<f32>(f32(at.x), f32(at.y)) + 0.5) / V.terrainGrid) - 0.5) * V.terrainSize);
  let t = textureLoad(terrainTex, at, 0u);
  let a = table((-t.x)).x;
  var height: f32 = 0.0;
  var labelSlope: vec2<f32> = vec2<f32>(0.0, 0.0);
  for (var c: u32 = 0u; (c < 3u); c = (c + 1u)) {
    let uv = (p / V.cascades[c].length);
    height += textureSampleLevel(disp, smp, uv, c, 0.0).y;
    labelSlope += textureSampleLevel(slope, smp, uv, c, 0.0).xy;
  }
  let level = shoreLevel(p, max((-t.z), 0.0));
  let _i9a0 = (-t.x);
  let breaking = (((table(_i9a0).y * step(0.02, _i9a0)) * crestOf(((height * a) + level), level, a)) * frontOf((labelSlope * a)));
  let heading = vec2<f32>(cos(V.windAngle), sin(V.windAngle));
  let drift = (((heading * SURF_DRIFT) * sqrt((9.81 * max((-t.x), 0.3)))) * V.dt);
  let prev = textureSampleLevel(surfPrev, smp, (((p - drift) / V.terrainSize) + 0.5), 0.0);
  let active_ = max((prev.x * exp(((-V.dt) / SURF_ACTIVE_DECAY))), breaking);
  let residual = max((prev.y * exp(((-V.dt) / SURF_RESIDUAL_DECAY))), breaking);
  textureStore(surfNext, at, vec4<f32>(active_, residual, breaking, 0.0));
}

fn bedReach(from_: vec3<f32>, dir: vec3<f32>) -> f32 {
  let down = max((-dir.y), 0.05);
  var reach: f32 = (max((from_.y - terrainSample(from_.xz).x), 0.0) / down);
  for (var i: i32 = 0; (i < 8); i = (i + 1)) {
    let p = (from_ + (dir * reach));
    reach = clamp((reach + ((0.6 * (p.y - terrainSample(p.xz).x)) / down)), 0.0, 1000.0);
  }
  return reach;
}

@fragment
fn fs(w: WaterVarying) -> @location(0) vec4<f32> {
  let _licm1 = V.fadeOff;
  let _licm2 = w.ground;
  let _licm3 = w.amplitude;
  let footprint = max(length(dpdx(_licm2)), length(dpdy(_licm2)));
  let _cse0 = vec2<f32>(0.0, 0.0);
  var labelSlope: vec2<f32> = _cse0;
  let _cse1 = vec3<f32>(0.0, 0.0, 0.0);
  var stretch: vec3<f32> = _cse1;
  var hidden: f32 = select(O.subgridSlope, 0.0, (V.debug == 23.0));
  for (var c: u32 = 0u; (c < 3u); c = (c + 1u)) {
    let _gv4 = V.cascades[c].length;
    let texel = (_gv4 * 0.00390625);
    let seen = max((1.0 - smoothstep(0.6, 1.6, (footprint / texel))), _licm1);
    let uv = (_licm2 / _gv4);
    let sl = textureSample(slope, smp, uv, c);
    labelSlope += (sl.xy * seen);
    stretch += (vec3<f32>(sl.z, sl.w, textureSample(disp, smp, uv, c).w) * seen);
    hidden += ((((1.0 - seen) * V.cascades[c].variance) * _licm3) * _licm3);
  }
  labelSlope *= _licm3;
  stretch *= _licm3;
  let _gv0 = (1.0 + stretch.x);
  let _gv1 = (1.0 + stretch.y);
  let area = max(((_gv0 * _gv1) - (stretch.z * stretch.z)), 0.25);
  let slopes = (vec2<f32>(((_gv1 * labelSlope.x) - (stretch.z * labelSlope.y)), ((_gv0 * labelSlope.y) - (stretch.z * labelSlope.x))) / area);
  let foamAt = textureSample(foam, smp, (_licm2 / V.cascades[0].length));
  let toEye = normalize((V.camera - w.world));
  let range = distance(V.camera, w.world);
  let resolved = normalize(vec3<f32>((-slopes.x), 1.0, (-slopes.y)));
  let n = select(resolved, reflect(resolved, toEye), (dot(resolved, toEye) < 0.0));
  let _i12a1 = V.windAngle;
  let _i12a3 = O.upwindShare;
  let _i12_wind = vec3<f32>(cos(_i12a1), 0.0, sin(_i12a1));
  let _i12_along = normalize((_i12_wind - (n * dot(_i12_wind, n))));
  let _i12_across = cross(n, _i12_along);
  let _i12_variance = max(vec2<f32>((hidden * _i12a3), (hidden * (1.0 - _i12a3))), vec2<f32>(0.00002, 0.00002));
  var _i12ret: SlopeFrame = SlopeFrame(n, _i12_along, _i12_across, _i12_variance);
  var frame: SlopeFrame = _i12ret;
  let _cse2 = vec2<f32>(cos(V.windAngle), sin(V.windAngle));
  let _gv14 = vec2<f32>((-_cse2.y), _cse2.x);
  let dx = dpdx(slopes);
  let dy = dpdy(slopes);
  let _lc0 = dot(dx, _cse2);
  let _lc1 = dot(dy, _cse2);
  let _lc2 = dot(dx, _gv14);
  let _lc3 = dot(dy, _gv14);
  let spread = (vec2<f32>(((_lc0 * _lc0) + (_lc1 * _lc1)), ((_lc2 * _lc2) + (_lc3 * _lc3))) / 12.0);
  frame.variance += select(_cse0, min(spread, vec2<f32>(0.1, 0.1)), (V.debug == 28.0));
  let _i14a0 = dot(n, toEye);
  let _gv2 = directionVariance(&frame, toEye);
  let _i14a1 = sqrt(_gv2);
  let _i14a2 = O.index;
  let _lc4 = ((_i14a2 - 1.0) / (_i14a2 + 1.0));
  let _i14_r0 = (_lc4 * _lc4);
  let _i14_rise = pow(max((1.0 - clamp(_i14a0, 0.0, 1.0)), 0.0001), (5.0 * exp((-2.69 * _i14a1))));
  let _i14ret = (_i14_r0 + (((1.0 - _i14_r0) * _i14_rise) / (1.0 + (22.7 * pow(_i14a1, 1.5)))));
  let sky = meanSky(&frame, toEye);
  let sun = V.sunDir;
  let sunOn = select(1.0, 0.0, (V.debug == 21.0));
  let _i13a3 = O.index;
  let _i13_h = normalize((sun + toEye));
  let _i13_hz = max(dot(_i13_h, frame.normal), 0.05);
  let _i13_sx = (dot(_i13_h, frame.along) / _i13_hz);
  let _i13_sy = (dot(_i13_h, frame.across) / _i13_hz);
  let _i13_density = (exp((-0.5 * (((_i13_sx * _i13_sx) / frame.variance.x) + ((_i13_sy * _i13_sy) / frame.variance.y)))) / ((2.0 * glitter_PI) * sqrt((frame.variance.x * frame.variance.y))));
  let _i13_cosView = max(dot(toEye, frame.normal), 0.01);
  let _i13_cosSun = dot(sun, frame.normal);
  let _i13_masking = ((1.0 + smithLambda(_i13_cosView, _gv2)) + smithLambda(_i13_cosSun, directionVariance(&frame, sun)));
  let _i13ret = (((fresnel(dot(_i13_h, toEye), _i13a3) * _i13_density) * step(0.0, _i13_cosSun)) / ((((((4.0 * _i13_hz) * _i13_hz) * _i13_hz) * _i13_hz) * _i13_cosView) * _i13_masking));
  let sparkle = (((V.sunIrradiance * _i13ret) * step(0.0, sun.y)) * sunOn);
  let px = vec2<i32>(w.pos.xy);
  let straight = textureLoad(sceneColor, px, 0u).rgb;
  let straightDepth = textureLoad(sceneDepth, px, 0u).x;
  let _i0_ndc = vec2<f32>(((((f32(px.x) + 0.5) / V.screen.x) * 2.0) - 1.0), (1.0 - (((f32(px.y) + 0.5) / V.screen.y) * 2.0)));
  let _i0_q = (V.invViewProj * vec4<f32>(_i0_ndc.x, _i0_ndc.y, straightDepth, 1.0));
  let _i0ret = (_i0_q.xyz / _i0_q.w);
  let straightSky = (straightDepth > 0.99999);
  let _cse3 = ((_licm2 / V.terrainSize) + 0.5);
  let hoist_gx_h1 = dpdx(_cse3);
  let hoist_gy_h2 = dpdy(_cse3);
  let _cse4 = (V.debug > 19.5);
  if (((V.waterOff > 0.0) || ((straightSky == false) && (distance(_i0ret, V.camera) < range)))) {
    var _sel1: vec3<f32>;
    if (_cse4) {
      _sel1 = straight;
    } else {
      _sel1 = display(straight, V.exposure);
    }
    return vec4<f32>(_sel1, 1.0);
  }
  let _cse5 = (1.0 / O.index);
  let _gv3 = (-toEye);
  let inWater = refract(_gv3, n, _cse5);
  let reach = bedReach(w.world, inWater);
  let open = ((inWater.y > -0.02) || (reach >= 999.0));
  let path = select(reach, 1000.0, open);
  var through: vec3<f32> = _cse1;
  let _cse8 = vec3<f32>(0.0, 1.0, 0.0);
  let _cse9 = (-O.attenuation);
  let _cse10 = (1.0 - fresnel(0.5, O.index));
  if (((open == false) && (reach < 200.0))) {
    let hit = (w.world + (inWater * reach));
    let _i17a0 = vec3<f32>(hit.x, terrainSample(hit.xz).x, hit.z);
    let _i17_p = _i17a0.xz;
    let _i17_s = terrainSample(_i17_p);
    let _i17_h = _i17a0.y;
    let _i17_a1 = M.cell;
    let _lc5 = vec2<f32>(_i17_a1, 0.0);
    let _i17_hx = (terrainSample((_i17_p + _lc5)).x - terrainSample((_i17_p - _lc5)).x);
    let _lc6 = vec2<f32>(0.0, _i17_a1);
    let _i17_hz = (terrainSample((_i17_p + _lc6)).x - terrainSample((_i17_p - _lc6)).x);
    let _i17_ret = normalize(vec3<f32>((-_i17_hx), (2.0 * _i17_a1), (-_i17_hz)));
    let _i17_tangent = (sqrt(max((1.0 - (_i17_ret.y * _i17_ret.y)), 0.0)) / max(_i17_ret.y, 0.05));
    let _i17_patch = fbm((_i17_p / 23.0), 4);
    let _gv15 = distance(V.camera, _i17a0);
    let _gv5 = (1.0 - smoothstep(60.0, 300.0, _gv15));
    let _i17_grain = (fbm((_i17_p / 1.7), 3) * _gv5);
    let _i17_rockW = _smoothstep_f32((M.rockSlope * 0.72), M.rockSlope, (_i17_tangent + (0.25 * _i17_patch)));
    let _i17_coastal = (1.0 - smoothstep(4.0, 9.0, (_i17_h + (2.0 * _i17_patch))));
    let _gv6 = (1.0 - _i17_rockW);
    let _i17_sandW = clamp((max((_i17_s.y * _i17_coastal), (1.0 - smoothstep(0.2, 0.8, _i17_h))) * _gv6), 0.0, 1.0);
    let _gv7 = (1.0 - _i17_sandW);
    let _i17_grassW = ((_gv7 * _gv6) * _smoothstep_f32(M.grassLine, (M.grassLine + 3.0), (_i17_h + (3.0 * _i17_patch))));
    let _i17_soilW = max(((_gv7 - _i17_rockW) - _i17_grassW), 0.0);
    let _i17_near = (1.0 - smoothstep(150.0, 600.0, _gv15));
    let _i17_strata = (0.9 + ((0.25 * _i17_near) * gnoise(vec2<f32>(((_i17_h * 0.11) + (_i17_patch * 1.5)), 0.5))));
    let _lc7 = (1.0 + (0.3 * _i17_grain));
    var _i17_albedo: vec3<f32> = (((((M.sand * (1.0 + (0.12 * _i17_grain))) * _i17_sandW) + (((M.rock * _i17_strata) * _lc7) * _i17_rockW)) + ((M.grass * ((1.0 + (0.5 * _i17_patch)) + (0.2 * _i17_grain))) * _i17_grassW)) + ((M.soil * _lc7) * _i17_soilW));
    let _i17_bumpiness = (((((_gv5 * 0.5) * _i17_rockW) + (0.08 * _i17_sandW)) + (0.25 * _i17_grassW)) + (0.2 * _i17_soilW));
    let _cse6 = vec2<f32>(0.35, 0.0);
    let _cse7 = vec2<f32>(0.0, 0.35);
    let _i17_bump = vec2<f32>((fbm(((_i17_p + _cse6) / 1.3), 3) - fbm(((_i17_p - _cse6) / 1.3), 3)), (fbm(((_i17_p + _cse7) / 1.3), 3) - fbm(((_i17_p - _cse7) / 1.3), 3)));
    let _i17_n = normalize((_i17_ret + ((vec3<f32>((-_i17_bump.x), 0.0, (-_i17_bump.y)) * (_i17_bumpiness / 0.7)) * 1.3)));
    let _i17_wet = textureSampleLevel(wetTex, clampSmp, ((_i17_p / V.terrainSize) + 0.5), 0.0);
    let _i17_level = shoreLevel(_i17_p, max((-_i17_s.z), 0.0));
    let _i17_under = (true || ((_i17_h < _i17_level) && (V.waterOff == 0.0)));
    let _gv8 = f32(_i17_under);
    let _i17_damp = max(smoothstep(-0.02, 0.1, (_i17_wet.x - _i17_h)), _gv8);
    let _i17_film = (((max(smoothstep(0.0, 0.05, (_i17_wet.y - _i17_h)), 0.0) * (1.0 - smoothstep(0.02, 0.3, (_i17_h - _i17_level)))) * f32((_i17_under == false))) * _i17_sandW);
    _i17_albedo *= mix(1.0, M.wetFactor, (_i17_damp * (1.0 - _i17_grassW)));
    let _i17_sun = V.sunDir;
    let _i17_shadow = sunShadow(_i17a0);
    let _i17_skyVis = (0.5 + (0.5 * _i17_n.y));
    let _i17_depth = max((_i17_level - _i17_h), 0.0);
    var _i17_sunLight: vec3<f32> = ((V.sunIrradiance * clamp(dot(_i17_n, _i17_sun), 0.0, 1.0)) * _i17_shadow);
    let _gv9 = max(_i17_sun.y, 0.0);
    let _i17_ground = ((((V.sunIrradiance * _gv9) + V.skyIrradiance) * 0.2) * (1.0 - _i17_skyVis));
    let _gv10 = (V.skyIrradiance * _i17_skyVis);
    var _i17_skyLight: vec3<f32> = (_gv10 + _i17_ground);
    if (_i17_under) {
      let _i17_inWater = refract((-_i17_sun), _cse8, _cse5);
      let _i17_down = max((-_i17_inWater.y), 0.05);
      let _i17_enter = (((1.0 - fresnel(_i17_sun.y, O.index)) * _gv9) / _i17_down);
      let _i17_a2 = table((-_i17_s.x)).x;
      let _i17_flat = refract((-V.sunDir), _cse8, _cse5);
      let _i17_surface = (_i17_p - ((_i17_flat.xz / max((-_i17_flat.y), 0.05)) * _i17_depth));
      let _i17_e = max(0.1, (0.04 * _i17_depth));
      let _gv11 = vec2<f32>(_i17_e, 0.0);
      let _i17_px = bedOffset((_i17_surface + _gv11), _i17_depth, _i17_a2);
      let _i17_mx = bedOffset((_i17_surface - _gv11), _i17_depth, _i17_a2);
      let _gv12 = vec2<f32>(0.0, _i17_e);
      let _i17_pz = bedOffset((_i17_surface + _gv12), _i17_depth, _i17_a2);
      let _i17_mz = bedOffset((_i17_surface - _gv12), _i17_depth, _i17_a2);
      let _gv13 = (2.0 * _i17_e);
      let _i17_dx = ((_i17_px - _i17_mx) / _gv13);
      let _i17_dz = ((_i17_pz - _i17_mz) / _gv13);
      let _i17_area = abs(((_i17_dx.x * _i17_dz.y) - (_i17_dx.y * _i17_dz.x)));
      let _i17_ret_ = min((1.0 / max(_i17_area, 0.15)), 5.0);
      let _i17_focus = mix(1.0, _i17_ret_, exp(((-_gv15) / 180.0)));
      _i17_sunLight = (((((V.sunIrradiance * _i17_enter) * clamp(dot(_i17_n, (-_i17_inWater)), 0.0, 1.0)) * _i17_shadow) * _i17_focus) * exp((_cse9 * (_i17_depth / _i17_down))));
      _i17_skyLight = ((_gv10 * _cse10) * exp((_cse9 * _i17_depth)));
    }
    var _i17_radiance: vec3<f32> = ((_i17_albedo / bed_PI) * (_i17_sunLight + _i17_skyLight));
    let _i17_toEye = normalize((V.camera - _i17a0));
    let _i17_mirror = reflect((-_i17_toEye), _i17_ret);
    let _i17_shine = fresnel(clamp(dot(_i17_ret, _i17_toEye), 0.0, 1.0), O.index);
    let _i17_reflected = skyRadiance(vec3<f32>(_i17_mirror.x, abs(_i17_mirror.y), _i17_mirror.z));
    _i17_radiance = mix(_i17_radiance, ((_i17_radiance * (1.0 - _i17_shine)) + (_i17_reflected * _i17_shine)), _i17_film);
    var _i17ret: Ground = Ground(_i17_radiance, _i17_sandW, _i17_grassW, _i17_rockW, _i17_damp, _i17_film, _gv8);
    through = (_i17ret.radiance * exp((_cse9 * path)));
  }
  let sunInWater = refract((-sun), _cse8, _cse5);
  let sunDown = max((-sunInWater.y), 0.05);
  let beam = ((V.sunIrradiance * (1.0 - fresnel(sun.y, O.index))) * (max(sun.y, 0.0) / sunDown));
  let _i6a0 = dot(sunInWater, (-inWater));
  let _i6a2 = (-inWater.y);
  let _i6_rate = (O.attenuation * (1.0 + (max(_i6a2, 0.0) / max(sunDown, 0.05))));
  let _i6_molecular = (O.scattering - O.particleScattering);
  let _i6_a1 = O.particleG;
  let _lc8 = (_i6_a1 * _i6_a1);
  let _i6_ret = ((_i6_molecular * ((3.0 / (16.0 * optics_PI)) * (1.0 + (_i6a0 * _i6a0)))) + (O.particleScattering * ((1.0 - _lc8) / ((4.0 * optics_PI) * pow(((1.0 + _lc8) - ((2.0 * _i6_a1) * _i6a0)), 1.5)))));
  let _cse11 = vec3<f32>(1.0, 1.0, 1.0);
  let _i6ret = ((_i6_ret * (_cse11 - exp(((-_i6_rate) * path)))) / _i6_rate);
  let sunScatter = (beam * _i6ret);
  let skyEnter = (V.skyIrradiance * _cse10);
  let skyScatter = (((skyEnter * ((O.backscatter * O.reflectanceFactor) / max((O.attenuation - O.backscatter), vec3<f32>(0.0001, 0.0001, 0.0001)))) / PI) * (_cse11 - exp((_cse9 * (2.0 * path)))));
  let leaving = (((through + sunScatter) + skyScatter) * ((1.0 - _i14ret) / (O.index * O.index)));
  var color: vec3<f32> = ((leaving + (sky * _i14ret)) + sparkle);
  let still = terrainSample(_licm2);
  let level = shoreLevel(_licm2, max((-still.z), 0.0));
  let crest = crestOf(w.world.y, level, _licm3);
  let patches = smoothstep(0.05, 0.45, gnoise(((_licm2 / 11.0) + vec2<f32>((V.time * 0.05), 0.0))));
  let _i10a0 = (-still.x);
  let surf = (table(_i10a0).y * step(0.02, _i10a0));
  let thickness = (w.world.y - terrainSample(w.world.xz).x);
  let lip = ((1.0 - smoothstep(0.015, 0.07, thickness)) * step(-0.5, still.z));
  let front = frontOf(slopes);
  let trail = textureSampleGrad(surfHist, smp, _cse3, hoist_gx_h1, hoist_gy_h2);
  let active_ = max(foamAt.x, max(max(((surf * crest) * front), trail.x), lip));
  let residual = max(foamAt.y, max(max((surf * max((crest * max(front, 0.55)), (0.3 * patches))), trail.y), (lip * 0.8)));
  let _i16_age = clamp((1.0 - (active_ / max(residual, 0.001))), 0.0, 1.0);
  let _i16_straight = vec2<f32>((dot(_licm2, _cse2) / (1.0 + (2.5 * _i16_age))), dot(_licm2, _gv14));
  let _lc9 = (_i16_straight / 0.9);
  let _lc10 = (_i16_straight / 4.1);
  let _i16_q = ((_i16_straight + (0.35 * vec2<f32>(gnoise(_lc9), gnoise((_lc9 + vec2<f32>(5.3, 1.9)))))) + (1.2 * vec2<f32>(gnoise((_lc10 + vec2<f32>(2.2, 7.7))), gnoise(_lc10))));
  let _i16_large = cellular((_i16_q / 0.42));
  let _i16_small = cellular(((_i16_q / 0.11) + vec2<f32>(7.3, 2.9)));
  let _i16_fine = cellular(((_i16_q / 0.03) + vec2<f32>(1.7, 5.1)));
  let _i16_seeLarge = (1.0 - smoothstep(0.2, 0.8, (footprint / 0.42)));
  let _i16_seeSmall = (1.0 - smoothstep(0.2, 0.8, (footprint / 0.11)));
  let _i16_seeFine = (1.0 - smoothstep(0.2, 0.8, (footprint / 0.03)));
  let _i16_wallLarge = mix(0.45, (1.0 - smoothstep(0.01, 0.13, (_i16_large.y - _i16_large.x))), _i16_seeLarge);
  let _i16_wallSmall = mix(0.45, (1.0 - smoothstep(0.02, 0.22, (_i16_small.y - _i16_small.x))), _i16_seeSmall);
  let _i16_bubbles = mix(0.85, (0.7 + (0.3 * (1.0 - smoothstep(0.1, 0.5, _i16_fine.x)))), _i16_seeFine);
  let _i16_lace = max(_i16_wallLarge, (0.75 * _i16_wallSmall));
  let _i16_clump = cellular(((_i16_q / 1.7) + vec2<f32>(3.3, 8.1)));
  let _i16_drift = cellular(((_i16_q / 6.5) + vec2<f32>(9.2, 4.4)));
  let _i16_seeClump = (1.0 - smoothstep(0.3, 1.2, (footprint / 1.7)));
  let _i16_seeDrift = (1.0 - smoothstep(0.3, 1.2, (footprint / 6.5)));
  let _i16_ragged = ((mix(0.5, _i16_clump.x, _i16_seeClump) * 0.6) + (mix(0.5, _i16_drift.x, _i16_seeDrift) * 0.5));
  let _lc11 = (_i16_ragged * 0.9);
  let _i16_body = _smoothstep_f32(_lc11, (_lc11 + 0.25), (residual * 1.4));
  let _i16_dense = (((_i16_body * _i16_bubbles) * (0.7 + (0.3 * _i16_wallSmall))) * (0.75 + (0.25 * mix(1.0, (1.0 - _i16_clump.x), _i16_seeClump))));
  let _i16_near = (_smoothstep_f32((1.0 - residual), (1.3 - residual), _i16_lace) * clamp((residual * 4.0), 0.0, 1.0));
  let _lc12 = (_i16_ragged * 0.2);
  let _i16_lacy = (mix(((0.7 * residual) * residual), _i16_near, _i16_seeLarge) * _smoothstep_f32(_lc12, (_lc12 + 0.3), (residual * 1.6)));
  let _i16ret = mix(_i16_dense, _i16_lacy, _i16_age);
  let foamNormal = normalize((n + _cse8));
  let foamLight = ((V.sunIrradiance * max(dot(foamNormal, sun), 0.0)) + V.skyIrradiance);
  let foamOn = select(1.0, select(0.0, 1.0, (V.debug == 22.0)), _cse4);
  color = mix(color, ((foamLight * O.foamAlbedo) / PI), (_i16ret * foamOn));
  color = select(color, through, (V.debug == 4.0));
  color = select(color, sunScatter, (V.debug == 5.0));
  color = select(color, skyScatter, (V.debug == 6.0));
  color = select(color, ((sky * _i14ret) + sparkle), (V.debug == 7.0));
  if ((V.debug == 3.0)) {
    color = ((V.sunIrradiance * vec3<f32>(foamAt.w, (clamp((1.0 - foamAt.z), 0.0, 1.0) * 0.5), foamAt.y)) * 0.2);
  }
  color = select(color, ((V.sunIrradiance * vec3<f32>(_i16ret, _i16ret, _i16ret)) * 0.2), (V.debug == 8.0));
  color = select(color, (sky * _i14ret), (V.debug == 24.0));
  color = select(color, leaving, (V.debug == 25.0));
  let _i3_through = exp(((-(A.rayleigh + vec3<f32>(A.mieExtinction))) * range));
  let _i3_flat = normalize(vec3<f32>(_gv3.x, 0.015, _gv3.z));
  let _i3ret = ((color * _i3_through) + (skyRadiance(_i3_flat) * (_cse11 - _i3_through)));
  color = _i3ret;
  let edge = smoothstep(0.0, 0.03, path);
  color = mix(straight, color, edge);
  var _sel2: vec3<f32>;
  if (_cse4) {
    _sel2 = color;
  } else {
    _sel2 = display(color, V.exposure);
  }
  return vec4<f32>(_sel2, 1.0);
}
`,bindings:[{name:"disp",emitted:"disp",emittedGlsl:"disp",space:"uniform",group:0,binding:0,type:"texture_2d_array<f32>",resource:{resourceKind:"texture",textureDim:"2d-array",textureElem:"f32",sampleType:"float"},stages:["vertex","fragment","compute"]},{name:"foam",emitted:"foam",emittedGlsl:"foam",space:"uniform",group:0,binding:1,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"surfHist",emitted:"surfHist",emittedGlsl:"surfHist",space:"uniform",group:0,binding:2,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"surfPrev",emitted:"surfPrev",emittedGlsl:"surfPrev",space:"uniform",group:0,binding:3,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["compute"]},{name:"surfNext",emitted:"surfNext",emittedGlsl:"surfNext",space:"uniform",group:0,binding:4,type:"texture_storage_2d<rgba16float, write>",resource:{resourceKind:"storage-texture",textureDim:"2d",storageFormat:"rgba16float",storageAccess:"write-only"},stages:["compute"]},{name:"sceneColor",emitted:"sceneColor",emittedGlsl:"sceneColor",space:"uniform",group:0,binding:5,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"unfilterable-float"},stages:["fragment"]},{name:"sceneDepth",emitted:"sceneDepth",emittedGlsl:"sceneDepth",space:"uniform",group:0,binding:6,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"unfilterable-float"},stages:["fragment"]},{name:"V",emitted:"V",emittedGlsl:"V",space:"uniform",group:0,binding:7,type:"struct:View",resource:{resourceKind:"uniform-buffer",structName:"View",structEmitted:"View"},stages:["vertex","fragment","compute"],rule:"std140",layout:{kind:"struct",size:1376,fields:[{name:"viewProj",offset:0,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",offset:64,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",offset:128,layout:{kind:"vector",size:3,type:"f32"}},{name:"time",offset:140,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:144,layout:{kind:"vector",size:3,type:"f32"}},{name:"horizon",offset:156,layout:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",offset:160,layout:{kind:"vector",size:3,type:"f32"}},{name:"exposure",offset:172,layout:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",offset:176,layout:{kind:"vector",size:3,type:"f32"}},{name:"debug",offset:188,layout:{kind:"scalar",type:"f32"}},{name:"grid",offset:192,layout:{kind:"vector",size:2,type:"f32"}},{name:"screen",offset:200,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainGrid",offset:208,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainMesh",offset:216,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainSize",offset:224,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:228,layout:{kind:"scalar",type:"f32"}},{name:"setup",offset:232,layout:{kind:"scalar",type:"f32"}},{name:"swash",offset:236,layout:{kind:"scalar",type:"f32"}},{name:"swashPeriod",offset:240,layout:{kind:"scalar",type:"f32"}},{name:"surfWidth",offset:244,layout:{kind:"scalar",type:"f32"}},{name:"deanA",offset:248,layout:{kind:"scalar",type:"f32"}},{name:"filmRate",offset:252,layout:{kind:"scalar",type:"f32"}},{name:"dampRate",offset:256,layout:{kind:"scalar",type:"f32"}},{name:"waterOff",offset:260,layout:{kind:"scalar",type:"f32"}},{name:"shoalDepth",offset:264,layout:{kind:"scalar",type:"f32"}},{name:"hs",offset:268,layout:{kind:"scalar",type:"f32"}},{name:"fadeOff",offset:272,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:276,layout:{kind:"scalar",type:"f32"}},{name:"cascades",offset:288,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"shortWave",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"longWave",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"variance",offset:12,layout:{kind:"scalar",type:"f32"}}]}}},{name:"shoal",offset:336,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"breaking",offset:848,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"tile",offset:1360,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"terrainTex",emitted:"terrainTex",emittedGlsl:"terrainTex",space:"uniform",group:0,binding:8,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["vertex","fragment","compute"]},{name:"clampSmp",emitted:"clampSmp",space:"uniform",group:0,binding:9,type:"sampler",resource:{resourceKind:"sampler"},stages:["vertex","fragment"]},{name:"M",emitted:"M",emittedGlsl:"M",space:"uniform",group:0,binding:10,type:"struct:Materials",resource:{resourceKind:"uniform-buffer",structName:"Materials",structEmitted:"Materials"},stages:["fragment"],rule:"std140",layout:{kind:"struct",size:64,fields:[{name:"sand",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"wetFactor",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"rock",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"rockSlope",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"grass",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"grassLine",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"soil",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"cell",offset:60,layout:{kind:"scalar",type:"f32"}}]}},{name:"wetTex",emitted:"wetTex",emittedGlsl:"wetTex",space:"uniform",group:0,binding:11,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"slope",emitted:"slope",emittedGlsl:"slope",space:"uniform",group:0,binding:12,type:"texture_2d_array<f32>",resource:{resourceKind:"texture",textureDim:"2d-array",textureElem:"f32",sampleType:"float"},stages:["fragment","compute"]},{name:"smp",emitted:"smp",space:"uniform",group:0,binding:13,type:"sampler",resource:{resourceKind:"sampler"},stages:["vertex","fragment","compute"]},{name:"A",emitted:"A",emittedGlsl:"A",space:"uniform",group:0,binding:14,type:"struct:Atmosphere",resource:{resourceKind:"uniform-buffer",structName:"Atmosphere",structEmitted:"Atmosphere"},stages:["fragment"],rule:"std140",layout:{kind:"struct",size:96,fields:[{name:"rayleigh",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"rayleighHeight",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"ozone",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieHeight",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"solar",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieScattering",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"mieExtinction",offset:60,layout:{kind:"scalar",type:"f32"}},{name:"mieG",offset:64,layout:{kind:"scalar",type:"f32"}},{name:"bottom",offset:68,layout:{kind:"scalar",type:"f32"}},{name:"top",offset:72,layout:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",offset:76,layout:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",offset:80,layout:{kind:"scalar",type:"f32"}},{name:"observer",offset:84,layout:{kind:"scalar",type:"f32"}},{name:"tile",offset:88,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"skyTex",emitted:"skyTex",emittedGlsl:"skyTex",space:"uniform",group:0,binding:15,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["fragment"]},{name:"skySmp",emitted:"skySmp",space:"uniform",group:0,binding:16,type:"sampler",resource:{resourceKind:"sampler"},stages:["fragment"]},{name:"O",emitted:"O",emittedGlsl:"O",space:"uniform",group:0,binding:17,type:"struct:Optics",resource:{resourceKind:"uniform-buffer",structName:"Optics",structEmitted:"Optics"},stages:["fragment"],rule:"std140",layout:{kind:"struct",size:96,fields:[{name:"attenuation",offset:0,layout:{kind:"vector",size:3,type:"f32"}},{name:"index",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"scattering",offset:16,layout:{kind:"vector",size:3,type:"f32"}},{name:"particleG",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"backscatter",offset:32,layout:{kind:"vector",size:3,type:"f32"}},{name:"subgridSlope",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"particleScattering",offset:48,layout:{kind:"vector",size:3,type:"f32"}},{name:"foamAlbedo",offset:60,layout:{kind:"scalar",type:"f32"}},{name:"white",offset:64,layout:{kind:"vector",size:3,type:"f32"}},{name:"reflectanceFactor",offset:76,layout:{kind:"scalar",type:"f32"}},{name:"upwindShare",offset:80,layout:{kind:"scalar",type:"f32"}}]}}],entries:[{name:"vs",emitted:"vs",stage:"vertex",inputs:[{name:"vi",emitted:"vi",type:"u32",builtin:"vertex_index"}],outputs:[{name:"pos",emitted:"pos",type:"vec4<f32>",builtin:"position"},{name:"ground",emitted:"ground",type:"vec2<f32>",location:0,interpolate:["perspective","center"],emittedGlsl:"ground"},{name:"world",emitted:"world",type:"vec3<f32>",location:1,interpolate:["perspective","center"],emittedGlsl:"world"},{name:"amplitude",emitted:"amplitude",type:"f32",location:2,interpolate:["perspective","center"],emittedGlsl:"amplitude"}],bindings:[{name:"disp",writes:!1},{name:"V",writes:!1},{name:"terrainTex",writes:!1},{name:"clampSmp",writes:!1},{name:"smp",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/water.shade.ts",line:52}},{name:"screenVs",emitted:"screenVs",stage:"vertex",inputs:[{name:"vi",emitted:"vi",type:"u32",builtin:"vertex_index"}],outputs:[{name:"_ret",emitted:"_ret",type:"vec4<f32>",builtin:"position"}],bindings:[],line:{file:"/home/user/typeshade/scratch/ocean/src/water.shade.ts",line:70}},{name:"blitFs",emitted:"blitFs",stage:"fragment",inputs:[{name:"p",emitted:"p",type:"vec4<f32>",builtin:"position"}],outputs:[{name:"_ret",emitted:"_ret",type:"vec4<f32>",location:0}],bindings:[{name:"sceneColor",writes:!1},{name:"V",writes:!1},{name:"O",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/water.shade.ts",line:75}},{name:"surfStep",emitted:"surfStep",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"disp",writes:!1},{name:"surfPrev",writes:!1},{name:"surfNext",writes:!0},{name:"V",writes:!1},{name:"terrainTex",writes:!1},{name:"slope",writes:!1},{name:"smp",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/water.shade.ts",line:134}},{name:"fs",emitted:"fs",stage:"fragment",inputs:[{name:"pos",emitted:"pos",type:"vec4<f32>",builtin:"position"},{name:"ground",emitted:"ground",type:"vec2<f32>",location:0,interpolate:["perspective","center"],emittedGlsl:"ground"},{name:"world",emitted:"world",type:"vec3<f32>",location:1,interpolate:["perspective","center"],emittedGlsl:"world"},{name:"amplitude",emitted:"amplitude",type:"f32",location:2,interpolate:["perspective","center"],emittedGlsl:"amplitude"}],outputs:[{name:"_ret",emitted:"_ret",type:"vec4<f32>",location:0}],bindings:[{name:"disp",writes:!1},{name:"foam",writes:!1},{name:"surfHist",writes:!1},{name:"sceneColor",writes:!1},{name:"sceneDepth",writes:!1},{name:"V",writes:!1},{name:"terrainTex",writes:!1},{name:"clampSmp",writes:!1},{name:"M",writes:!1},{name:"wetTex",writes:!1},{name:"slope",writes:!1},{name:"smp",writes:!1},{name:"A",writes:!1},{name:"skyTex",writes:!1},{name:"skySmp",writes:!1},{name:"O",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/water.shade.ts",line:168}}],structs:[{name:"Cascade",emitted:"Cascade",fields:[{name:"length",emitted:"length",type:"f32"},{name:"shortWave",emitted:"shortWave",type:"f32"},{name:"longWave",emitted:"longWave",type:"f32"},{name:"variance",emitted:"variance",type:"f32"}],uniform:{name:"Cascade",emitted:"Cascade",size:16,align:16,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shortWave",emitted:"shortWave",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"longWave",emitted:"longWave",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"variance",emitted:"variance",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Cascade",emitted:"Cascade",size:16,align:4,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shortWave",emitted:"shortWave",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"longWave",emitted:"longWave",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"variance",emitted:"variance",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"View",emitted:"View",fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>"},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>"},{name:"camera",emitted:"camera",type:"vec3<f32>"},{name:"time",emitted:"time",type:"f32"},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>"},{name:"horizon",emitted:"horizon",type:"f32"},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>"},{name:"exposure",emitted:"exposure",type:"f32"},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>"},{name:"debug",emitted:"debug",type:"f32"},{name:"grid",emitted:"grid",type:"vec2<f32>"},{name:"screen",emitted:"screen",type:"vec2<f32>"},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>"},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>"},{name:"terrainSize",emitted:"terrainSize",type:"f32"},{name:"dt",emitted:"dt",type:"f32"},{name:"setup",emitted:"setup",type:"f32"},{name:"swash",emitted:"swash",type:"f32"},{name:"swashPeriod",emitted:"swashPeriod",type:"f32"},{name:"surfWidth",emitted:"surfWidth",type:"f32"},{name:"deanA",emitted:"deanA",type:"f32"},{name:"filmRate",emitted:"filmRate",type:"f32"},{name:"dampRate",emitted:"dampRate",type:"f32"},{name:"waterOff",emitted:"waterOff",type:"f32"},{name:"shoalDepth",emitted:"shoalDepth",type:"f32"},{name:"hs",emitted:"hs",type:"f32"},{name:"fadeOff",emitted:"fadeOff",type:"f32"},{name:"windAngle",emitted:"windAngle",type:"f32"},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>"},{name:"shoal",emitted:"shoal",type:"array<f32,32>"},{name:"breaking",emitted:"breaking",type:"array<f32,32>"},{name:"tile",emitted:"tile",type:"vec2<f32>"}],uniform:{name:"View",emitted:"View",size:1376,align:16,fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>",offset:0,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>",offset:64,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",emitted:"camera",type:"vec3<f32>",offset:128,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"time",emitted:"time",type:"f32",offset:140,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:144,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"horizon",emitted:"horizon",type:"f32",offset:156,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>",offset:160,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"exposure",emitted:"exposure",type:"f32",offset:172,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>",offset:176,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"debug",emitted:"debug",type:"f32",offset:188,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grid",emitted:"grid",type:"vec2<f32>",offset:192,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"screen",emitted:"screen",type:"vec2<f32>",offset:200,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>",offset:208,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>",offset:216,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainSize",emitted:"terrainSize",type:"f32",offset:224,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:228,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"setup",emitted:"setup",type:"f32",offset:232,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swash",emitted:"swash",type:"f32",offset:236,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swashPeriod",emitted:"swashPeriod",type:"f32",offset:240,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"surfWidth",emitted:"surfWidth",type:"f32",offset:244,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"deanA",emitted:"deanA",type:"f32",offset:248,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"filmRate",emitted:"filmRate",type:"f32",offset:252,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dampRate",emitted:"dampRate",type:"f32",offset:256,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"waterOff",emitted:"waterOff",type:"f32",offset:260,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shoalDepth",emitted:"shoalDepth",type:"f32",offset:264,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"hs",emitted:"hs",type:"f32",offset:268,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fadeOff",emitted:"fadeOff",type:"f32",offset:272,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:276,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:288,align:16,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}},{name:"shoal",emitted:"shoal",type:"array<f32,32>",offset:336,align:16,size:512,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:16}},{name:"breaking",emitted:"breaking",type:"array<f32,32>",offset:848,align:16,size:512,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:16}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:1360,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"View",emitted:"View",size:592,align:16,fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>",offset:0,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>",offset:64,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",emitted:"camera",type:"vec3<f32>",offset:128,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"time",emitted:"time",type:"f32",offset:140,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:144,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"horizon",emitted:"horizon",type:"f32",offset:156,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>",offset:160,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"exposure",emitted:"exposure",type:"f32",offset:172,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>",offset:176,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"debug",emitted:"debug",type:"f32",offset:188,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grid",emitted:"grid",type:"vec2<f32>",offset:192,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"screen",emitted:"screen",type:"vec2<f32>",offset:200,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>",offset:208,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>",offset:216,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainSize",emitted:"terrainSize",type:"f32",offset:224,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:228,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"setup",emitted:"setup",type:"f32",offset:232,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swash",emitted:"swash",type:"f32",offset:236,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swashPeriod",emitted:"swashPeriod",type:"f32",offset:240,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"surfWidth",emitted:"surfWidth",type:"f32",offset:244,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"deanA",emitted:"deanA",type:"f32",offset:248,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"filmRate",emitted:"filmRate",type:"f32",offset:252,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dampRate",emitted:"dampRate",type:"f32",offset:256,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"waterOff",emitted:"waterOff",type:"f32",offset:260,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shoalDepth",emitted:"shoalDepth",type:"f32",offset:264,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"hs",emitted:"hs",type:"f32",offset:268,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fadeOff",emitted:"fadeOff",type:"f32",offset:272,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:276,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:280,align:4,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}},{name:"shoal",emitted:"shoal",type:"array<f32,32>",offset:328,align:4,size:128,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:4}},{name:"breaking",emitted:"breaking",type:"array<f32,32>",offset:456,align:4,size:128,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:4}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:584,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}},{name:"Atmosphere",emitted:"Atmosphere",fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>"},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32"},{name:"ozone",emitted:"ozone",type:"vec3<f32>"},{name:"mieHeight",emitted:"mieHeight",type:"f32"},{name:"solar",emitted:"solar",type:"vec3<f32>"},{name:"mieScattering",emitted:"mieScattering",type:"f32"},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>"},{name:"mieExtinction",emitted:"mieExtinction",type:"f32"},{name:"mieG",emitted:"mieG",type:"f32"},{name:"bottom",emitted:"bottom",type:"f32"},{name:"top",emitted:"top",type:"f32"},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32"},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32"},{name:"observer",emitted:"observer",type:"f32"},{name:"tile",emitted:"tile",type:"vec2<f32>"}],uniform:{name:"Atmosphere",emitted:"Atmosphere",size:96,align:16,fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"ozone",emitted:"ozone",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieHeight",emitted:"mieHeight",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"solar",emitted:"solar",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieScattering",emitted:"mieScattering",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieExtinction",emitted:"mieExtinction",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"mieG",emitted:"mieG",type:"f32",offset:64,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"bottom",emitted:"bottom",type:"f32",offset:68,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"top",emitted:"top",type:"f32",offset:72,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"observer",emitted:"observer",type:"f32",offset:84,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:88,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"Atmosphere",emitted:"Atmosphere",size:96,align:16,fields:[{name:"rayleigh",emitted:"rayleigh",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rayleighHeight",emitted:"rayleighHeight",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"ozone",emitted:"ozone",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieHeight",emitted:"mieHeight",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"solar",emitted:"solar",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieScattering",emitted:"mieScattering",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"mieExtinction",emitted:"mieExtinction",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"mieG",emitted:"mieG",type:"f32",offset:64,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"bottom",emitted:"bottom",type:"f32",offset:68,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"top",emitted:"top",type:"f32",offset:72,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunCosRadius",emitted:"sunCosRadius",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunSolidAngle",emitted:"sunSolidAngle",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"observer",emitted:"observer",type:"f32",offset:84,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:88,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}},{name:"Optics",emitted:"Optics",fields:[{name:"attenuation",emitted:"attenuation",type:"vec3<f32>"},{name:"index",emitted:"index",type:"f32"},{name:"scattering",emitted:"scattering",type:"vec3<f32>"},{name:"particleG",emitted:"particleG",type:"f32"},{name:"backscatter",emitted:"backscatter",type:"vec3<f32>"},{name:"subgridSlope",emitted:"subgridSlope",type:"f32"},{name:"particleScattering",emitted:"particleScattering",type:"vec3<f32>"},{name:"foamAlbedo",emitted:"foamAlbedo",type:"f32"},{name:"white",emitted:"white",type:"vec3<f32>"},{name:"reflectanceFactor",emitted:"reflectanceFactor",type:"f32"},{name:"upwindShare",emitted:"upwindShare",type:"f32"}],uniform:{name:"Optics",emitted:"Optics",size:96,align:16,fields:[{name:"attenuation",emitted:"attenuation",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"index",emitted:"index",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"scattering",emitted:"scattering",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"particleG",emitted:"particleG",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"backscatter",emitted:"backscatter",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"subgridSlope",emitted:"subgridSlope",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"particleScattering",emitted:"particleScattering",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"foamAlbedo",emitted:"foamAlbedo",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"white",emitted:"white",type:"vec3<f32>",offset:64,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"reflectanceFactor",emitted:"reflectanceFactor",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"upwindShare",emitted:"upwindShare",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Optics",emitted:"Optics",size:96,align:16,fields:[{name:"attenuation",emitted:"attenuation",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"index",emitted:"index",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"scattering",emitted:"scattering",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"particleG",emitted:"particleG",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"backscatter",emitted:"backscatter",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"subgridSlope",emitted:"subgridSlope",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"particleScattering",emitted:"particleScattering",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"foamAlbedo",emitted:"foamAlbedo",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"white",emitted:"white",type:"vec3<f32>",offset:64,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"reflectanceFactor",emitted:"reflectanceFactor",type:"f32",offset:76,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"upwindShare",emitted:"upwindShare",type:"f32",offset:80,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"Materials",emitted:"Materials",fields:[{name:"sand",emitted:"sand",type:"vec3<f32>"},{name:"wetFactor",emitted:"wetFactor",type:"f32"},{name:"rock",emitted:"rock",type:"vec3<f32>"},{name:"rockSlope",emitted:"rockSlope",type:"f32"},{name:"grass",emitted:"grass",type:"vec3<f32>"},{name:"grassLine",emitted:"grassLine",type:"f32"},{name:"soil",emitted:"soil",type:"vec3<f32>"},{name:"cell",emitted:"cell",type:"f32"}],uniform:{name:"Materials",emitted:"Materials",size:64,align:16,fields:[{name:"sand",emitted:"sand",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"wetFactor",emitted:"wetFactor",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rock",emitted:"rock",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rockSlope",emitted:"rockSlope",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grass",emitted:"grass",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"grassLine",emitted:"grassLine",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"soil",emitted:"soil",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"cell",emitted:"cell",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Materials",emitted:"Materials",size:64,align:16,fields:[{name:"sand",emitted:"sand",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"wetFactor",emitted:"wetFactor",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rock",emitted:"rock",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"rockSlope",emitted:"rockSlope",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grass",emitted:"grass",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"grassLine",emitted:"grassLine",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"soil",emitted:"soil",type:"vec3<f32>",offset:48,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"cell",emitted:"cell",type:"f32",offset:60,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"Ground",emitted:"Ground",fields:[{name:"radiance",emitted:"radiance",type:"vec3<f32>"},{name:"sandW",emitted:"sandW",type:"f32"},{name:"grassW",emitted:"grassW",type:"f32"},{name:"rockW",emitted:"rockW",type:"f32"},{name:"damp",emitted:"damp",type:"f32"},{name:"film",emitted:"film",type:"f32"},{name:"under",emitted:"under",type:"f32"}],uniform:{name:"Ground",emitted:"Ground",size:48,align:16,fields:[{name:"radiance",emitted:"radiance",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"sandW",emitted:"sandW",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grassW",emitted:"grassW",type:"f32",offset:16,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rockW",emitted:"rockW",type:"f32",offset:20,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"damp",emitted:"damp",type:"f32",offset:24,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"film",emitted:"film",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"under",emitted:"under",type:"f32",offset:32,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Ground",emitted:"Ground",size:48,align:16,fields:[{name:"radiance",emitted:"radiance",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"sandW",emitted:"sandW",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grassW",emitted:"grassW",type:"f32",offset:16,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"rockW",emitted:"rockW",type:"f32",offset:20,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"damp",emitted:"damp",type:"f32",offset:24,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"film",emitted:"film",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"under",emitted:"under",type:"f32",offset:32,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"SlopeFrame",emitted:"SlopeFrame",fields:[{name:"normal",emitted:"normal",type:"vec3<f32>"},{name:"along",emitted:"along",type:"vec3<f32>"},{name:"across",emitted:"across",type:"vec3<f32>"},{name:"variance",emitted:"variance",type:"vec2<f32>"}],uniform:{name:"SlopeFrame",emitted:"SlopeFrame",size:64,align:16,fields:[{name:"normal",emitted:"normal",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"along",emitted:"along",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"across",emitted:"across",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"variance",emitted:"variance",type:"vec2<f32>",offset:48,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"SlopeFrame",emitted:"SlopeFrame",size:64,align:16,fields:[{name:"normal",emitted:"normal",type:"vec3<f32>",offset:0,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"along",emitted:"along",type:"vec3<f32>",offset:16,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"across",emitted:"across",type:"vec3<f32>",offset:32,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"variance",emitted:"variance",type:"vec2<f32>",offset:48,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}},{name:"WaterVarying",emitted:"WaterVarying",fields:[{name:"pos",emitted:"pos",type:"vec4<f32>"},{name:"ground",emitted:"ground",type:"vec2<f32>"},{name:"world",emitted:"world",type:"vec3<f32>"},{name:"amplitude",emitted:"amplitude",type:"f32"}]}],overrides:[],features:[],gl:{vertices:{vs:{vertex:`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};

struct WaterVarying {
  vec4 pos;
  vec2 ground;
  vec3 world;
  float amplitude;
};
const float sky_PI = 3.14159265358979;
const float optics_PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
const float glitter_PI = 3.14159265358979;
const float PI = 3.14159265358979;
const float SURF_ACTIVE_DECAY = 0.6;
const float SURF_RESIDUAL_DECAY = 3.53;
const float SURF_DRIFT = 0.2;
uniform sampler2DArray disp;

layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

uniform sampler2D terrainTex;
uint _udiv(uint a, uint b) {
  return a / max(b, 1u);
}

uint _urem(uint a, uint b) {
  return a % max(b, 1u);
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

vec4 terrainSample(vec2 p) {
  return textureLod(terrainTex, ((p / V.terrainSize) + 0.5), 0.0);
}

vec2 table(float depth) {
  float x = (sqrt(clamp((depth / V.shoalDepth), 0.0, 1.0)) * 31.0);
  uint i = _f2u(min(floor(x), 30.0));
  float f = (x - float(i));
  uint _lc0 = (i + 1u);
  return vec2(mix(V.shoal[i], V.shoal[_lc0], f), mix(V.breaking[i], V.breaking[_lc0], f));
}

float shoreLevel(vec2 p, float offshore) {
  float travel = ((1.5 * pow(offshore, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
  float theta = (((shore_TAU * (V.time + travel)) / V.swashPeriod) + ((1.7 * sin(((p.x / 47.0) + (1.3 * sin((p.y / 61.0)))))) + (1.1 * sin(((p.y / 38.0) + 0.6)))));
  float shape = ((sin(theta) + (0.25 * sin(((2.0 * theta) + 1.2)))) / 1.12);
  return ((V.setup + ((0.5 * V.swash) * shape)) * clamp((1.0 - (offshore / V.surfWidth)), 0.0, 1.0));
}

vec3 groundPoint(vec2 ndc) {
  vec4 near = (V.invViewProj * vec4(ndc.x, ndc.y, 0.0, 1.0));
  vec4 far = (V.invViewProj * vec4(ndc.x, ndc.y, 1.0, 1.0));
  vec3 a = (near.xyz / near.w);
  vec3 b = (far.xyz / far.w);
  vec3 dir = (b - a);
  float t = ((-a.y) / min(dir.y, -0.0001));
  return (a + (dir * t));
}

vec2 gridNdc(vec2 cell) {
  vec2 uv = (cell / V.grid);
  return vec2(((uv.x * 2.6) - 1.3), mix(-2.2, V.horizon, uv.y));
}
out vec2 ground;
out vec3 world;
out float amplitude;

WaterVarying vs_impl(uint vi) {
  Cascade[3] _licm0 = V.cascades;
  float _licm1 = V.fadeOff;
  uint _i1a1 = _f2u(V.grid.x);
  uint _i1_quad = (vi / 6u);
  uint _i1_corner = (vi % 6u);
  float _i1_cx = float((_urem(_i1_quad, _i1a1) + uint((((_i1_corner == 1u) || (_i1_corner == 3u)) || (_i1_corner == 4u)))));
  float _i1_cy = float((_udiv(_i1_quad, _i1a1) + uint((((_i1_corner == 2u) || (_i1_corner == 4u)) || (_i1_corner == 5u)))));
  vec2 _i1ret = vec2(_i1_cx, _i1_cy);
  vec3 g = groundPoint(gridNdc(_i1ret));
  vec3 gu = groundPoint(gridNdc((_i1ret + vec2(1.0, 0.0))));
  vec3 gv = groundPoint(gridNdc((_i1ret + vec2(0.0, 1.0))));
  float spacing = max(distance(g, gu), distance(g, gv));
  vec3 offset = vec3(0.0, 0.0, 0.0);
  for (uint c = 0u; (c < 3u); c = (c + 1u)) {
    vec4 s = textureLod(disp, vec3((g.xz / _licm0[c].length), float(c)), 0.0);
    float _i14_k = (1.0 - _smoothstep_f32((0.5 * _licm0[c].shortWave), (0.5 * _licm0[c].longWave), spacing));
    float _i14ret = max(_i14_k, _licm1);
    offset += (s.xyz * _i14ret);
  }
  vec4 t = terrainSample(g.xz);
  float a = table((-t.x)).x;
  vec3 world = vec3((g.x + (offset.x * a)), ((offset.y * a) + shoreLevel(g.xz, max((-t.z), 0.0))), (g.z + (offset.z * a)));
  return WaterVarying((V.viewProj * vec4(world, 1.0)), g.xz, world, a);
}

void main() {
  WaterVarying _out = vs_impl(uint(gl_VertexID));
  gl_Position = _out.pos;
  ground = _out.ground;
  world = _out.world;
  amplitude = _out.amplitude;
}
`,blocks:{V:"View"},samplers:{disp:"smp",terrainTex:"clampSmp"}},screenVs:{vertex:`#version 300 es
precision highp float;
precision highp int;

const float sky_PI = 3.14159265358979;
const float optics_PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
const float glitter_PI = 3.14159265358979;
const float PI = 3.14159265358979;
const float SURF_ACTIVE_DECAY = 0.6;
const float SURF_RESIDUAL_DECAY = 3.53;
const float SURF_DRIFT = 0.2;

void main() {
  uint vi = uint(gl_VertexID);
  gl_Position = vec4(((float((vi & 1u)) * 4.0) - 1.0), ((float((vi >> 1u)) * 4.0) - 1.0), 1.0, 1.0);
}
`,blocks:{},samplers:{}}},draws:{blitFs:{fragment:`#version 300 es
precision highp float;
precision highp int;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};
const float sky_PI = 3.14159265358979;
const float optics_PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
const float glitter_PI = 3.14159265358979;
const float PI = 3.14159265358979;
const float SURF_ACTIVE_DECAY = 0.6;
const float SURF_RESIDUAL_DECAY = 3.53;
const float SURF_DRIFT = 0.2;
uniform sampler2D sceneColor;

layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

layout(std140) uniform Optics {
  vec3 attenuation;
  float index;
  vec3 scattering;
  float particleG;
  vec3 backscatter;
  float subgridSlope;
  vec3 particleScattering;
  float foamAlbedo;
  vec3 white;
  float reflectanceFactor;
  float upwindShare;
} O;
int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}

ivec2 _f2i(vec2 x) {
  return ivec2(_f2i(x.x), _f2i(x.y));
}
vec3 display(vec3 radiance, float exposure) {
  vec3 _i8a0 = ((radiance / O.white) * exposure);
  vec3 _i8_a = (_i8a0 * ((_i8a0 * 2.51) + 0.03));
  vec3 _i8_b = ((_i8a0 * ((_i8a0 * 2.43) + 0.59)) + 0.14);
  vec3 _i8_a0 = clamp((_i8_a / _i8_b), vec3(0.0), vec3(1.0));
  vec3 _i8_low = (_i8_a0 * 12.92);
  vec3 _i8_high = ((1.055 * pow(_i8_a0, vec3(0.4166666666666667))) - 0.055);
  vec3 _i8_ret = mix(_i8_high, _i8_low, lessThanEqual(_i8_a0, vec3(0.0031308)));
  return _i8_ret;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec3 linear = texelFetch(sceneColor, _f2i(p.xy), int(0u)).rgb;
  vec3 _sel0;
  if ((V.debug > 19.5)) {
    _sel0 = linear;
  } else {
    _sel0 = display(linear, V.exposure);
  }
  _ret = vec4(_sel0, 1.0);
}
`,blocks:{V:"View",O:"Optics"},samplers:{sceneColor:null}},fs:{fragment:`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};

struct Ground {
  vec3 radiance;
  float sandW;
  float grassW;
  float rockW;
  float damp;
  float film;
  float under;
};

struct SlopeFrame {
  vec3 normal;
  vec3 along;
  vec3 across;
  vec2 variance;
};

struct WaterVarying {
  vec4 pos;
  vec2 ground;
  vec3 world;
  float amplitude;
};
const float sky_PI = 3.14159265358979;
const float optics_PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
const float glitter_PI = 3.14159265358979;
const float PI = 3.14159265358979;
const float SURF_ACTIVE_DECAY = 0.6;
const float SURF_RESIDUAL_DECAY = 3.53;
const float SURF_DRIFT = 0.2;
uniform sampler2DArray disp;

uniform sampler2D foam;

uniform sampler2D surfHist;

uniform sampler2D sceneColor;

uniform sampler2D sceneDepth;

layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

uniform sampler2D terrainTex;

layout(std140) uniform Materials {
  vec3 sand;
  float wetFactor;
  vec3 rock;
  float rockSlope;
  vec3 grass;
  float grassLine;
  vec3 soil;
  float cell;
} M;

uniform sampler2D wetTex;

uniform sampler2DArray slope;

layout(std140) uniform Atmosphere {
  vec3 rayleigh;
  float rayleighHeight;
  vec3 ozone;
  float mieHeight;
  vec3 solar;
  float mieScattering;
  vec3 sunDir;
  float mieExtinction;
  float mieG;
  float bottom;
  float top;
  float sunCosRadius;
  float sunSolidAngle;
  float observer;
  vec2 tile;
} A;

uniform sampler2D skyTex;

layout(std140) uniform Optics {
  vec3 attenuation;
  float index;
  vec3 scattering;
  float particleG;
  vec3 backscatter;
  float subgridSlope;
  vec3 particleScattering;
  float foamAlbedo;
  vec3 white;
  float reflectanceFactor;
  float upwindShare;
} O;
int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}

ivec2 _f2i(vec2 x) {
  return ivec2(_f2i(x.x), _f2i(x.y));
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

vec4 terrainSample(vec2 p) {
  return textureLod(terrainTex, ((p / V.terrainSize) + 0.5), 0.0);
}

vec3 skyRadiance(vec3 dir) {
  vec2 size = vec2(uvec2(textureSize(skyTex, 0)));
  float elevation = asin(clamp(dir.y, 0.0, 1.0));
  float u = (atan(dir.z, dir.x) / (2.0 * sky_PI));
  float v = sqrt((elevation / (0.5 * sky_PI)));
  return textureLod(skyTex, vec2(u, (((v * (size.y - 1.0)) + 0.5) / size.y)), 0.0).rgb;
}

float fresnel(float cosI, float n) {
  float c = clamp(cosI, 0.0, 1.0);
  float sinT2 = ((1.0 - (c * c)) / (n * n));
  float cosT = sqrt(max((1.0 - sinT2), 0.0));
  float _lc0 = (n * cosT);
  float rs = ((c - _lc0) / (c + _lc0));
  float _lc1 = (n * c);
  float rp = ((_lc1 - cosT) / (_lc1 + cosT));
  return (0.5 * ((rs * rs) + (rp * rp)));
}

vec3 display(vec3 radiance, float exposure) {
  vec3 _i8a0 = ((radiance / O.white) * exposure);
  vec3 _i8_a = (_i8a0 * ((_i8a0 * 2.51) + 0.03));
  vec3 _i8_b = ((_i8a0 * ((_i8a0 * 2.43) + 0.59)) + 0.14);
  vec3 _i8_a0 = clamp((_i8_a / _i8_b), vec3(0.0), vec3(1.0));
  vec3 _i8_low = (_i8_a0 * 12.92);
  vec3 _i8_high = ((1.055 * pow(_i8_a0, vec3(0.4166666666666667))) - 0.055);
  vec3 _i8_ret = mix(_i8_high, _i8_low, lessThanEqual(_i8_a0, vec3(0.0031308)));
  return _i8_ret;
}

uint hash32(uint x) {
  uint a = ((x ^ (x >> 16u)) * 2246822519u);
  uint b = ((a ^ (a >> 13u)) * 3266489917u);
  return (b ^ (b >> 16u));
}

float unitOf(uint h) {
  return ((float((h >> 8u)) + 0.5) * 5.960464477539063e-8);
}

uint cellHash(ivec2 p) {
  return hash32(((uint(p.x) * 2654435761u) + hash32(uint(p.y))));
}

vec2 gradient(ivec2 p) {
  float a = (unitOf(cellHash(p)) * TAU);
  return vec2(cos(a), sin(a));
}

float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = (p - i);
  vec2 u = (((f * f) * f) * ((f * ((f * 6.0) - 15.0)) + 10.0));
  ivec2 c = _f2i(i);
  float a = dot(gradient(c), f);
  float b = dot(gradient((c + ivec2(1, 0))), (f - vec2(1.0, 0.0)));
  float d = dot(gradient((c + ivec2(0, 1))), (f - vec2(0.0, 1.0)));
  float e = dot(gradient((c + ivec2(1, 1))), (f - vec2(1.0, 1.0)));
  return (mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356);
}

float fbm(vec2 p, int octaves) {
  vec2 _licm0 = vec2(17.3, 9.1);
  float sum = 0.0;
  float amp = 0.5;
  vec2 q = p;
  for (int o = 0; (o < octaves); o = (o + 1)) {
    sum += (amp * gnoise(q));
    q = ((q * 2.0) + _licm0);
    amp *= 0.5;
  }
  return sum;
}

vec2 table(float depth) {
  float x = (sqrt(clamp((depth / V.shoalDepth), 0.0, 1.0)) * 31.0);
  uint i = _f2u(min(floor(x), 30.0));
  float f = (x - float(i));
  uint _lc0 = (i + 1u);
  return vec2(mix(V.shoal[i], V.shoal[_lc0], f), mix(V.breaking[i], V.breaking[_lc0], f));
}

float shoreLevel(vec2 p, float offshore) {
  float travel = ((1.5 * pow(offshore, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
  float theta = (((shore_TAU * (V.time + travel)) / V.swashPeriod) + ((1.7 * sin(((p.x / 47.0) + (1.3 * sin((p.y / 61.0)))))) + (1.1 * sin(((p.y / 38.0) + 0.6)))));
  float shape = ((sin(theta) + (0.25 * sin(((2.0 * theta) + 1.2)))) / 1.12);
  return ((V.setup + ((0.5 * V.swash) * shape)) * clamp((1.0 - (offshore / V.surfWidth)), 0.0, 1.0));
}

float sunShadow(vec3 world) {
  vec2 _licm0 = world.xz;
  float _licm1 = world.y;
  vec3 sun = V.sunDir;
  float flat_ = length(sun.xz);
  float _gv0 = max(flat_, 0.0001);
  vec2 dir = (sun.xz / _gv0);
  float rise = (sun.y / _gv0);
  float lit = 1.0;
  float reach = (M.cell * 1.5);
  for (int i = 0; (i < 28); i = (i + 1)) {
    float h = terrainSample((_licm0 + (dir * reach))).x;
    float ray = (_licm1 + (rise * reach));
    lit = min(lit, clamp(((((ray - h) / reach) * 12.0) + 0.5), 0.0, 1.0));
    reach *= 1.22;
  }
  return lit;
}

vec2 slopeAt(vec2 p, float amplitude, float depth) {
  Cascade[3] _licm0 = V.cascades;
  float _licm1 = (-depth);
  vec2 sum = vec2(0.0, 0.0);
  for (uint c = 0u; (c < 3u); c = (c + 1u)) {
    float _gv0 = _licm0[c].length;
    float sharp = exp((_licm1 / (0.15 * _gv0)));
    sum += (textureLod(slope, vec3((p / _gv0), float(c)), 0.0).xy * sharp);
  }
  return (sum * amplitude);
}

vec2 bedOffset(vec2 surface, float depth, float amplitude) {
  vec2 s = slopeAt(surface, amplitude, depth);
  vec3 r = refract((-V.sunDir), normalize(vec3((-s.x), 1.0, (-s.y))), (1.0 / O.index));
  return (surface + ((r.xz / max((-r.y), 0.05)) * depth));
}

float directionVariance(SlopeFrame f, vec3 d) {
  float x = dot(d, f.along);
  float y = dot(d, f.across);
  float _lc0 = (x * x);
  float _lc1 = (y * y);
  return ((((_lc0 * f.variance.x) + (_lc1 * f.variance.y)) + (1e-9 * f.variance.x)) / ((_lc0 + _lc1) + 1e-9));
}

float smithLambda(float cosine, float variance) {
  float c = clamp(cosine, 0.001, 0.9999);
  float a = (c / sqrt((((1.0 - (c * c)) * 2.0) * variance)));
  float _cse0 = sqrt(glitter_PI);
  float _lc0 = exp(((-a) * a));
  return max(((_lc0 - ((a * _cse0) * ((2.0 * _lc0) / ((2.319 * a) + sqrt((4.0 + ((1.52 * a) * a))))))) / ((2.0 * a) * _cse0)), 0.0);
}

vec3 meanSky(SlopeFrame f, vec3 toEye) {
  vec3 _licm0 = f.normal;
  vec3 _licm1 = f.along;
  vec3 _licm2 = f.across;
  vec2 deviation = sqrt(f.variance);
  vec3 _cse0 = (-toEye);
  vec3 mirror = reflect(_cse0, _licm0);
  vec3 sum = vec3(0.0, 0.0, 0.0);
  float total = 0.0;
  for (int j = 0; (j < 3); j = (j + 1)) {
    float _licm3 = float((j - 1));
    float _licm4 = mix(0.16666666666666666, 0.6666666666666666, (j == 1));
    for (int i = 0; (i < 3); i = (i + 1)) {
      vec2 glitter_slope = ((vec2(float((i - 1)), _licm3) * 1.7320508) * deviation);
      vec3 facet = normalize(((_licm0 + (_licm1 * glitter_slope.x)) + (_licm2 * glitter_slope.y)));
      float seen = (max(dot(facet, toEye), 0.0) / max(dot(facet, _licm0), 0.05));
      float weight = ((mix(0.16666666666666666, 0.6666666666666666, (i == 1)) * _licm4) * seen);
      vec3 r = reflect(_cse0, facet);
      sum += (skyRadiance(vec3(r.x, abs(r.y), r.z)) * weight);
      total += weight;
    }
  }
  vec3 fallback = skyRadiance(vec3(mirror.x, abs(mirror.y), mirror.z));
  return mix(fallback, (sum / max(total, 0.000001)), bvec3((total > 0.000001)));
}

vec2 cellular(vec2 p) {
  vec2 base = floor(p);
  vec2 f = (p - base);
  float nearest = 8.0;
  float second = 8.0;
  for (int j = -1; (j <= 1); j = (j + 1)) {
    for (int i = -1; (i <= 1); i = (i + 1)) {
      uint h = cellHash((_f2i(base) + ivec2(i, j)));
      vec2 site = (vec2(float(i), float(j)) + vec2(unitOf(h), unitOf(hash32((h ^ 1757159915u)))));
      float d = distance(site, f);
      second = mix(second, mix(d, nearest, (d < nearest)), (d < second));
      nearest = min(nearest, d);
    }
  }
  return vec2(nearest, second);
}

float bedReach(vec3 from, vec3 dir) {
  float down = max((-dir.y), 0.05);
  float reach = (max((from.y - terrainSample(from.xz).x), 0.0) / down);
  for (int i = 0; (i < 8); i = (i + 1)) {
    vec3 p = (from + (dir * reach));
    reach = clamp((reach + ((0.6 * (p.y - terrainSample(p.xz).x)) / down)), 0.0, 1000.0);
  }
  return reach;
}
in vec2 ground;
in vec3 world;
in float amplitude;
layout(location = 0) out vec4 _ret;

vec4 fs_impl(WaterVarying w) {
  Cascade[3] _licm0 = V.cascades;
  float _licm1 = V.fadeOff;
  vec2 _licm2 = w.ground;
  float _licm3 = w.amplitude;
  float footprint = max(length(dFdx(_licm2)), length(dFdy(_licm2)));
  vec2 _cse0 = vec2(0.0, 0.0);
  vec2 labelSlope = _cse0;
  vec3 _cse1 = vec3(0.0, 0.0, 0.0);
  vec3 stretch = _cse1;
  float hidden = mix(O.subgridSlope, 0.0, (V.debug == 23.0));
  for (uint c = 0u; (c < 3u); c = (c + 1u)) {
    float _gv4 = _licm0[c].length;
    float texel = (_gv4 * 0.00390625);
    float seen = max((1.0 - smoothstep(0.6, 1.6, (footprint / texel))), _licm1);
    vec2 uv = (_licm2 / _gv4);
    vec4 sl = texture(slope, vec3(uv, float(c)));
    labelSlope += (sl.xy * seen);
    stretch += (vec3(sl.z, sl.w, texture(disp, vec3(uv, float(c))).w) * seen);
    hidden += ((((1.0 - seen) * _licm0[c].variance) * _licm3) * _licm3);
  }
  labelSlope *= _licm3;
  stretch *= _licm3;
  float _gv0 = (1.0 + stretch.x);
  float _gv1 = (1.0 + stretch.y);
  float area = max(((_gv0 * _gv1) - (stretch.z * stretch.z)), 0.25);
  vec2 slopes = (vec2(((_gv1 * labelSlope.x) - (stretch.z * labelSlope.y)), ((_gv0 * labelSlope.y) - (stretch.z * labelSlope.x))) / area);
  vec4 foamAt = texture(foam, (_licm2 / _licm0[0].length));
  vec3 toEye = normalize((V.camera - w.world));
  float range = distance(V.camera, w.world);
  vec3 resolved = normalize(vec3((-slopes.x), 1.0, (-slopes.y)));
  vec3 n = mix(resolved, reflect(resolved, toEye), bvec3((dot(resolved, toEye) < 0.0)));
  float _i11a1 = V.windAngle;
  float _i11a3 = O.upwindShare;
  vec3 _i11_wind = vec3(cos(_i11a1), 0.0, sin(_i11a1));
  vec3 _i11_along = normalize((_i11_wind - (n * dot(_i11_wind, n))));
  vec3 _i11_across = cross(n, _i11_along);
  vec2 _i11_variance = max(vec2((hidden * _i11a3), (hidden * (1.0 - _i11a3))), vec2(0.00002, 0.00002));
  SlopeFrame _i11ret = SlopeFrame(n, _i11_along, _i11_across, _i11_variance);
  SlopeFrame frame = _i11ret;
  vec2 _cse2 = vec2(cos(V.windAngle), sin(V.windAngle));
  vec2 _gv14 = vec2((-_cse2.y), _cse2.x);
  vec2 dx = dFdx(slopes);
  vec2 dy = dFdy(slopes);
  float _lc0 = dot(dx, _cse2);
  float _lc1 = dot(dy, _cse2);
  float _lc2 = dot(dx, _gv14);
  float _lc3 = dot(dy, _gv14);
  vec2 spread = (vec2(((_lc0 * _lc0) + (_lc1 * _lc1)), ((_lc2 * _lc2) + (_lc3 * _lc3))) / 12.0);
  frame.variance += mix(_cse0, min(spread, vec2(0.1, 0.1)), bvec2((V.debug == 28.0)));
  float _i13a0 = dot(n, toEye);
  float _gv2 = directionVariance(frame, toEye);
  float _i13a1 = sqrt(_gv2);
  float _i13a2 = O.index;
  float _lc4 = ((_i13a2 - 1.0) / (_i13a2 + 1.0));
  float _i13_r0 = (_lc4 * _lc4);
  float _i13_rise = pow(max((1.0 - clamp(_i13a0, 0.0, 1.0)), 0.0001), (5.0 * exp((-2.69 * _i13a1))));
  float _i13ret = (_i13_r0 + (((1.0 - _i13_r0) * _i13_rise) / (1.0 + (22.7 * pow(_i13a1, 1.5)))));
  vec3 sky = meanSky(frame, toEye);
  vec3 sun = V.sunDir;
  float sunOn = mix(1.0, 0.0, (V.debug == 21.0));
  float _i12a3 = O.index;
  vec3 _i12_h = normalize((sun + toEye));
  float _i12_hz = max(dot(_i12_h, frame.normal), 0.05);
  float _i12_sx = (dot(_i12_h, frame.along) / _i12_hz);
  float _i12_sy = (dot(_i12_h, frame.across) / _i12_hz);
  float _i12_density = (exp((-0.5 * (((_i12_sx * _i12_sx) / frame.variance.x) + ((_i12_sy * _i12_sy) / frame.variance.y)))) / ((2.0 * glitter_PI) * sqrt((frame.variance.x * frame.variance.y))));
  float _i12_cosView = max(dot(toEye, frame.normal), 0.01);
  float _i12_cosSun = dot(sun, frame.normal);
  float _i12_masking = ((1.0 + smithLambda(_i12_cosView, _gv2)) + smithLambda(_i12_cosSun, directionVariance(frame, sun)));
  float _i12ret = (((fresnel(dot(_i12_h, toEye), _i12a3) * _i12_density) * step(0.0, _i12_cosSun)) / ((((((4.0 * _i12_hz) * _i12_hz) * _i12_hz) * _i12_hz) * _i12_cosView) * _i12_masking));
  vec3 sparkle = (((V.sunIrradiance * _i12ret) * step(0.0, sun.y)) * sunOn);
  ivec2 px = _f2i(w.pos.xy);
  vec3 straight = texelFetch(sceneColor, px, int(0u)).rgb;
  float straightDepth = texelFetch(sceneDepth, px, int(0u)).x;
  vec2 _i0_ndc = vec2(((((float(px.x) + 0.5) / V.screen.x) * 2.0) - 1.0), (1.0 - (((float(px.y) + 0.5) / V.screen.y) * 2.0)));
  vec4 _i0_q = (V.invViewProj * vec4(_i0_ndc.x, _i0_ndc.y, straightDepth, 1.0));
  vec3 _i0ret = (_i0_q.xyz / _i0_q.w);
  bool straightSky = (straightDepth > 0.99999);
  vec2 _cse3 = ((_licm2 / V.terrainSize) + 0.5);
  vec2 hoist_gx_h1 = dFdx(_cse3);
  vec2 hoist_gy_h2 = dFdy(_cse3);
  bool _cse4 = (V.debug > 19.5);
  if (((V.waterOff > 0.0) || ((straightSky == false) && (distance(_i0ret, V.camera) < range)))) {
    vec3 _sel1;
    if (_cse4) {
      _sel1 = straight;
    } else {
      _sel1 = display(straight, V.exposure);
    }
    return vec4(_sel1, 1.0);
  }
  float _cse5 = (1.0 / O.index);
  vec3 _gv3 = (-toEye);
  vec3 inWater = refract(_gv3, n, _cse5);
  float reach = bedReach(w.world, inWater);
  bool open = ((inWater.y > -0.02) || (reach >= 999.0));
  float path = mix(reach, 1000.0, open);
  vec3 through = _cse1;
  vec3 _cse8 = vec3(0.0, 1.0, 0.0);
  vec3 _cse9 = (-O.attenuation);
  float _cse10 = (1.0 - fresnel(0.5, O.index));
  if (((open == false) && (reach < 200.0))) {
    vec3 hit = (w.world + (inWater * reach));
    vec3 _i18a0 = vec3(hit.x, terrainSample(hit.xz).x, hit.z);
    vec2 _i18_p = _i18a0.xz;
    vec4 _i18_s = terrainSample(_i18_p);
    float _i18_h = _i18a0.y;
    float _i18_a1 = M.cell;
    vec2 _lc5 = vec2(_i18_a1, 0.0);
    float _i18_hx = (terrainSample((_i18_p + _lc5)).x - terrainSample((_i18_p - _lc5)).x);
    vec2 _lc6 = vec2(0.0, _i18_a1);
    float _i18_hz = (terrainSample((_i18_p + _lc6)).x - terrainSample((_i18_p - _lc6)).x);
    vec3 _i18_ret = normalize(vec3((-_i18_hx), (2.0 * _i18_a1), (-_i18_hz)));
    float _i18_tangent = (sqrt(max((1.0 - (_i18_ret.y * _i18_ret.y)), 0.0)) / max(_i18_ret.y, 0.05));
    float _i18_patch = fbm((_i18_p / 23.0), 4);
    float _gv15 = distance(V.camera, _i18a0);
    float _gv5 = (1.0 - smoothstep(60.0, 300.0, _gv15));
    float _i18_grain = (fbm((_i18_p / 1.7), 3) * _gv5);
    float _i18_rockW = _smoothstep_f32((M.rockSlope * 0.72), M.rockSlope, (_i18_tangent + (0.25 * _i18_patch)));
    float _i18_coastal = (1.0 - smoothstep(4.0, 9.0, (_i18_h + (2.0 * _i18_patch))));
    float _gv6 = (1.0 - _i18_rockW);
    float _i18_sandW = clamp((max((_i18_s.y * _i18_coastal), (1.0 - smoothstep(0.2, 0.8, _i18_h))) * _gv6), 0.0, 1.0);
    float _gv7 = (1.0 - _i18_sandW);
    float _i18_grassW = ((_gv7 * _gv6) * _smoothstep_f32(M.grassLine, (M.grassLine + 3.0), (_i18_h + (3.0 * _i18_patch))));
    float _i18_soilW = max(((_gv7 - _i18_rockW) - _i18_grassW), 0.0);
    float _i18_near = (1.0 - smoothstep(150.0, 600.0, _gv15));
    float _i18_strata = (0.9 + ((0.25 * _i18_near) * gnoise(vec2(((_i18_h * 0.11) + (_i18_patch * 1.5)), 0.5))));
    float _lc7 = (1.0 + (0.3 * _i18_grain));
    vec3 _i18_albedo = (((((M.sand * (1.0 + (0.12 * _i18_grain))) * _i18_sandW) + (((M.rock * _i18_strata) * _lc7) * _i18_rockW)) + ((M.grass * ((1.0 + (0.5 * _i18_patch)) + (0.2 * _i18_grain))) * _i18_grassW)) + ((M.soil * _lc7) * _i18_soilW));
    float _i18_bumpiness = (((((_gv5 * 0.5) * _i18_rockW) + (0.08 * _i18_sandW)) + (0.25 * _i18_grassW)) + (0.2 * _i18_soilW));
    vec2 _cse6 = vec2(0.35, 0.0);
    vec2 _cse7 = vec2(0.0, 0.35);
    vec2 _i18_bump = vec2((fbm(((_i18_p + _cse6) / 1.3), 3) - fbm(((_i18_p - _cse6) / 1.3), 3)), (fbm(((_i18_p + _cse7) / 1.3), 3) - fbm(((_i18_p - _cse7) / 1.3), 3)));
    vec3 _i18_n = normalize((_i18_ret + ((vec3((-_i18_bump.x), 0.0, (-_i18_bump.y)) * (_i18_bumpiness / 0.7)) * 1.3)));
    vec4 _i18_wet = textureLod(wetTex, ((_i18_p / V.terrainSize) + 0.5), 0.0);
    float _i18_level = shoreLevel(_i18_p, max((-_i18_s.z), 0.0));
    bool _i18_under = (true || ((_i18_h < _i18_level) && (V.waterOff == 0.0)));
    float _gv8 = float(_i18_under);
    float _i18_damp = max(smoothstep(-0.02, 0.1, (_i18_wet.x - _i18_h)), _gv8);
    float _i18_film = (((max(smoothstep(0.0, 0.05, (_i18_wet.y - _i18_h)), 0.0) * (1.0 - smoothstep(0.02, 0.3, (_i18_h - _i18_level)))) * float((_i18_under == false))) * _i18_sandW);
    _i18_albedo *= mix(1.0, M.wetFactor, (_i18_damp * (1.0 - _i18_grassW)));
    vec3 _i18_sun = V.sunDir;
    float _i18_shadow = sunShadow(_i18a0);
    float _i18_skyVis = (0.5 + (0.5 * _i18_n.y));
    float _i18_depth = max((_i18_level - _i18_h), 0.0);
    vec3 _i18_sunLight = ((V.sunIrradiance * clamp(dot(_i18_n, _i18_sun), 0.0, 1.0)) * _i18_shadow);
    float _gv9 = max(_i18_sun.y, 0.0);
    vec3 _i18_ground = ((((V.sunIrradiance * _gv9) + V.skyIrradiance) * 0.2) * (1.0 - _i18_skyVis));
    vec3 _gv10 = (V.skyIrradiance * _i18_skyVis);
    vec3 _i18_skyLight = (_gv10 + _i18_ground);
    if (_i18_under) {
      vec3 _i18_inWater = refract((-_i18_sun), _cse8, _cse5);
      float _i18_down = max((-_i18_inWater.y), 0.05);
      float _i18_enter = (((1.0 - fresnel(_i18_sun.y, O.index)) * _gv9) / _i18_down);
      float _i18_a2 = table((-_i18_s.x)).x;
      vec3 _i18_flat = refract((-V.sunDir), _cse8, _cse5);
      vec2 _i18_surface = (_i18_p - ((_i18_flat.xz / max((-_i18_flat.y), 0.05)) * _i18_depth));
      float _i18_e = max(0.1, (0.04 * _i18_depth));
      vec2 _gv11 = vec2(_i18_e, 0.0);
      vec2 _i18_px = bedOffset((_i18_surface + _gv11), _i18_depth, _i18_a2);
      vec2 _i18_mx = bedOffset((_i18_surface - _gv11), _i18_depth, _i18_a2);
      vec2 _gv12 = vec2(0.0, _i18_e);
      vec2 _i18_pz = bedOffset((_i18_surface + _gv12), _i18_depth, _i18_a2);
      vec2 _i18_mz = bedOffset((_i18_surface - _gv12), _i18_depth, _i18_a2);
      float _gv13 = (2.0 * _i18_e);
      vec2 _i18_dx = ((_i18_px - _i18_mx) / _gv13);
      vec2 _i18_dz = ((_i18_pz - _i18_mz) / _gv13);
      float _i18_area = abs(((_i18_dx.x * _i18_dz.y) - (_i18_dx.y * _i18_dz.x)));
      float _i18_ret_ = min((1.0 / max(_i18_area, 0.15)), 5.0);
      float _i18_focus = mix(1.0, _i18_ret_, exp(((-_gv15) / 180.0)));
      _i18_sunLight = (((((V.sunIrradiance * _i18_enter) * clamp(dot(_i18_n, (-_i18_inWater)), 0.0, 1.0)) * _i18_shadow) * _i18_focus) * exp((_cse9 * (_i18_depth / _i18_down))));
      _i18_skyLight = ((_gv10 * _cse10) * exp((_cse9 * _i18_depth)));
    }
    vec3 _i18_radiance = ((_i18_albedo / bed_PI) * (_i18_sunLight + _i18_skyLight));
    vec3 _i18_toEye = normalize((V.camera - _i18a0));
    vec3 _i18_mirror = reflect((-_i18_toEye), _i18_ret);
    float _i18_shine = fresnel(clamp(dot(_i18_ret, _i18_toEye), 0.0, 1.0), O.index);
    vec3 _i18_reflected = skyRadiance(vec3(_i18_mirror.x, abs(_i18_mirror.y), _i18_mirror.z));
    _i18_radiance = mix(_i18_radiance, ((_i18_radiance * (1.0 - _i18_shine)) + (_i18_reflected * _i18_shine)), _i18_film);
    Ground _i18ret = Ground(_i18_radiance, _i18_sandW, _i18_grassW, _i18_rockW, _i18_damp, _i18_film, _gv8);
    through = (_i18ret.radiance * exp((_cse9 * path)));
  }
  vec3 sunInWater = refract((-sun), _cse8, _cse5);
  float sunDown = max((-sunInWater.y), 0.05);
  vec3 beam = ((V.sunIrradiance * (1.0 - fresnel(sun.y, O.index))) * (max(sun.y, 0.0) / sunDown));
  float _i6a0 = dot(sunInWater, (-inWater));
  float _i6a2 = (-inWater.y);
  vec3 _i6_rate = (O.attenuation * (1.0 + (max(_i6a2, 0.0) / max(sunDown, 0.05))));
  vec3 _i6_molecular = (O.scattering - O.particleScattering);
  float _i6_a1 = O.particleG;
  float _lc8 = (_i6_a1 * _i6_a1);
  vec3 _i6_ret = ((_i6_molecular * ((3.0 / (16.0 * optics_PI)) * (1.0 + (_i6a0 * _i6a0)))) + (O.particleScattering * ((1.0 - _lc8) / ((4.0 * optics_PI) * pow(((1.0 + _lc8) - ((2.0 * _i6_a1) * _i6a0)), 1.5)))));
  vec3 _cse11 = vec3(1.0, 1.0, 1.0);
  vec3 _i6ret = ((_i6_ret * (_cse11 - exp(((-_i6_rate) * path)))) / _i6_rate);
  vec3 sunScatter = (beam * _i6ret);
  vec3 skyEnter = (V.skyIrradiance * _cse10);
  vec3 skyScatter = (((skyEnter * ((O.backscatter * O.reflectanceFactor) / max((O.attenuation - O.backscatter), vec3(0.0001, 0.0001, 0.0001)))) / PI) * (_cse11 - exp((_cse9 * (2.0 * path)))));
  vec3 leaving = (((through + sunScatter) + skyScatter) * ((1.0 - _i13ret) / (O.index * O.index)));
  vec3 color = ((leaving + (sky * _i13ret)) + sparkle);
  vec4 still = terrainSample(_licm2);
  float level = shoreLevel(_licm2, max((-still.z), 0.0));
  float _i16a0 = w.world.y;
  float crest = (smoothstep(0.22, 0.5, ((_i16a0 - level) / max((V.hs * _licm3), 0.3))) * smoothstep(0.03, 0.12, _licm3));
  float patches = smoothstep(0.05, 0.45, gnoise(((_licm2 / 11.0) + vec2((V.time * 0.05), 0.0))));
  float _i9a0 = (-still.x);
  float surf = (table(_i9a0).y * step(0.02, _i9a0));
  float thickness = (w.world.y - terrainSample(w.world.xz).x);
  float lip = ((1.0 - smoothstep(0.015, 0.07, thickness)) * step(-0.5, still.z));
  float _i17ret = smoothstep(0.02, 0.14, (-dot(slopes, _cse2)));
  vec4 trail = textureGrad(surfHist, _cse3, hoist_gx_h1, hoist_gy_h2);
  float active_ = max(foamAt.x, max(max(((surf * crest) * _i17ret), trail.x), lip));
  float residual = max(foamAt.y, max(max((surf * max((crest * max(_i17ret, 0.55)), (0.3 * patches))), trail.y), (lip * 0.8)));
  float _i15_age = clamp((1.0 - (active_ / max(residual, 0.001))), 0.0, 1.0);
  vec2 _i15_straight = vec2((dot(_licm2, _cse2) / (1.0 + (2.5 * _i15_age))), dot(_licm2, _gv14));
  vec2 _lc9 = (_i15_straight / 0.9);
  vec2 _lc10 = (_i15_straight / 4.1);
  vec2 _i15_q = ((_i15_straight + (0.35 * vec2(gnoise(_lc9), gnoise((_lc9 + vec2(5.3, 1.9)))))) + (1.2 * vec2(gnoise((_lc10 + vec2(2.2, 7.7))), gnoise(_lc10))));
  vec2 _i15_large = cellular((_i15_q / 0.42));
  vec2 _i15_small = cellular(((_i15_q / 0.11) + vec2(7.3, 2.9)));
  vec2 _i15_fine = cellular(((_i15_q / 0.03) + vec2(1.7, 5.1)));
  float _i15_seeLarge = (1.0 - smoothstep(0.2, 0.8, (footprint / 0.42)));
  float _i15_seeSmall = (1.0 - smoothstep(0.2, 0.8, (footprint / 0.11)));
  float _i15_seeFine = (1.0 - smoothstep(0.2, 0.8, (footprint / 0.03)));
  float _i15_wallLarge = mix(0.45, (1.0 - smoothstep(0.01, 0.13, (_i15_large.y - _i15_large.x))), _i15_seeLarge);
  float _i15_wallSmall = mix(0.45, (1.0 - smoothstep(0.02, 0.22, (_i15_small.y - _i15_small.x))), _i15_seeSmall);
  float _i15_bubbles = mix(0.85, (0.7 + (0.3 * (1.0 - smoothstep(0.1, 0.5, _i15_fine.x)))), _i15_seeFine);
  float _i15_lace = max(_i15_wallLarge, (0.75 * _i15_wallSmall));
  vec2 _i15_clump = cellular(((_i15_q / 1.7) + vec2(3.3, 8.1)));
  vec2 _i15_drift = cellular(((_i15_q / 6.5) + vec2(9.2, 4.4)));
  float _i15_seeClump = (1.0 - smoothstep(0.3, 1.2, (footprint / 1.7)));
  float _i15_seeDrift = (1.0 - smoothstep(0.3, 1.2, (footprint / 6.5)));
  float _i15_ragged = ((mix(0.5, _i15_clump.x, _i15_seeClump) * 0.6) + (mix(0.5, _i15_drift.x, _i15_seeDrift) * 0.5));
  float _lc11 = (_i15_ragged * 0.9);
  float _i15_body = _smoothstep_f32(_lc11, (_lc11 + 0.25), (residual * 1.4));
  float _i15_dense = (((_i15_body * _i15_bubbles) * (0.7 + (0.3 * _i15_wallSmall))) * (0.75 + (0.25 * mix(1.0, (1.0 - _i15_clump.x), _i15_seeClump))));
  float _i15_near = (_smoothstep_f32((1.0 - residual), (1.3 - residual), _i15_lace) * clamp((residual * 4.0), 0.0, 1.0));
  float _lc12 = (_i15_ragged * 0.2);
  float _i15_lacy = (mix(((0.7 * residual) * residual), _i15_near, _i15_seeLarge) * _smoothstep_f32(_lc12, (_lc12 + 0.3), (residual * 1.6)));
  float _i15ret = mix(_i15_dense, _i15_lacy, _i15_age);
  vec3 foamNormal = normalize((n + _cse8));
  vec3 foamLight = ((V.sunIrradiance * max(dot(foamNormal, sun), 0.0)) + V.skyIrradiance);
  float foamOn = mix(1.0, mix(0.0, 1.0, (V.debug == 22.0)), _cse4);
  color = mix(color, ((foamLight * O.foamAlbedo) / PI), (_i15ret * foamOn));
  color = mix(color, through, bvec3((V.debug == 4.0)));
  color = mix(color, sunScatter, bvec3((V.debug == 5.0)));
  color = mix(color, skyScatter, bvec3((V.debug == 6.0)));
  color = mix(color, ((sky * _i13ret) + sparkle), bvec3((V.debug == 7.0)));
  if ((V.debug == 3.0)) {
    color = ((V.sunIrradiance * vec3(foamAt.w, (clamp((1.0 - foamAt.z), 0.0, 1.0) * 0.5), foamAt.y)) * 0.2);
  }
  color = mix(color, ((V.sunIrradiance * vec3(_i15ret, _i15ret, _i15ret)) * 0.2), bvec3((V.debug == 8.0)));
  color = mix(color, (sky * _i13ret), bvec3((V.debug == 24.0)));
  color = mix(color, leaving, bvec3((V.debug == 25.0)));
  vec3 _i3_through = exp(((-(A.rayleigh + vec3(A.mieExtinction))) * range));
  vec3 _i3_flat = normalize(vec3(_gv3.x, 0.015, _gv3.z));
  vec3 _i3ret = ((color * _i3_through) + (skyRadiance(_i3_flat) * (_cse11 - _i3_through)));
  color = _i3ret;
  float edge = smoothstep(0.0, 0.03, path);
  color = mix(straight, color, edge);
  vec3 _sel2;
  if (_cse4) {
    _sel2 = color;
  } else {
    _sel2 = display(color, V.exposure);
  }
  return vec4(_sel2, 1.0);
}

void main() {
  WaterVarying w;
  w.pos = gl_FragCoord;
  w.ground = ground;
  w.world = world;
  w.amplitude = amplitude;
  _ret = fs_impl(w);
}
`,blocks:{V:"View",M:"Materials",A:"Atmosphere",O:"Optics"},samplers:{disp:"smp",foam:"smp",surfHist:"smp",sceneColor:null,sceneDepth:null,terrainTex:"clampSmp",wetTex:"clampSmp",slope:"smp",skyTex:"skySmp"}}},computes:{surfStep:{entry:"surfStep",layout:{width:2048,layerRows:2048},vertex:`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp usampler2DArray;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};
const float sky_PI = 3.14159265358979;
const float optics_PI = 3.14159265358979;
const float TAU = 6.28318530717959;
const float shore_TAU = 6.28318530717959;
const float GRAVITY = 9.81;
const float bed_PI = 3.14159265358979;
const float glitter_PI = 3.14159265358979;
const float PI = 3.14159265358979;
const float SURF_ACTIVE_DECAY = 0.6;
const float SURF_RESIDUAL_DECAY = 3.53;
const float SURF_DRIFT = 0.2;
uint _phx_pc = 0u;
uvec2 _phv0_at = uvec2(0u);
vec2 _phv1_p = vec2(0.0);
vec4 _phv2_t = vec4(0.0);
float _phv3_a = 0.0;
float _phv4_height = 0.0;
vec2 _phv5_labelSlope = vec2(0.0);
float _phv6_level = 0.0;
float _phv7_breaking = 0.0;
vec2 _phv8_heading = vec2(0.0);
vec2 _phv9_drift = vec2(0.0);
vec4 _phv10_prev = vec4(0.0);
float _phv11_active = 0.0;
float _phv12_residual = 0.0;
ivec2 _phv13_c = ivec2(0);
vec4 _phv14_v = vec4(0.0);
uint _phx_t0 = 0u;
uint[16] _phx_la = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint[16] _phx_lv = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint _phx_ln = 0u;
uint _phx_wg = 0u;
uniform sampler2DArray _phx_tex0;

uniform sampler2D _phx_tex1;

layout(std140) uniform _PhSize0 {
  uvec4 s;
} _phx_size0;

layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

uniform sampler2D _phx_tex2;

uniform sampler2DArray _phx_tex3;

layout(std140) uniform _PhCtl {
  uvec4 nwg;
  uvec4 misc;
  uvec4[4] lens;
} _phx_ctl;

uniform usampler2DArray _phx_rec;

uniform usampler2DArray _phx_inv;
uint _udiv(uint a, uint b) {
  return a / max(b, 1u);
}

uint _urem(uint a, uint b) {
  return a % max(b, 1u);
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}

uvec2 _f2u(vec2 x) {
  return uvec2(_f2u(x.x), _f2u(x.y));
}
vec2 table(float depth) {
  float x = (sqrt(clamp((depth / V.shoalDepth), 0.0, 1.0)) * 31.0);
  uint i = _f2u(min(floor(x), 30.0));
  float f = (x - float(i));
  uint _lc0 = (i + 1u);
  return vec2(mix(V.shoal[i], V.shoal[_lc0], f), mix(V.breaking[i], V.breaking[_lc0], f));
}

void _phStore(uint root, uint word, uint bits) {
  switch (root) {
    case 0u: {
      if ((word < (_phx_ctl.lens[0u].x * 4u))) {
        _phx_la[_phx_ln] = word;
        _phx_lv[_phx_ln] = bits;
        _phx_ln = (_phx_ln + 1u);
      }
      break;
    }
    default: {

    }
  }
}

void _phx_run(uvec3 gid) {
  for (int _phx_loop = 0; true; _phx_loop = (_phx_loop + 1)) {
    switch (_phx_pc) {
      case 0u: {
        _phv0_at = (gid.xy + _f2u(V.tile));
        _phv1_p = ((((vec2(float(_phv0_at.x), float(_phv0_at.y)) + 0.5) / V.terrainGrid) - 0.5) * V.terrainSize);
        _phv2_t = texelFetch(_phx_tex2, ivec2(_phv0_at), int(0u));
        _phv3_a = table((-_phv2_t.x)).x;
        _phv4_height = 0.0;
        _phv5_labelSlope = vec2(0.0, 0.0);
        for (uint c = 0u; (c < 3u); c = (c + 1u)) {
          vec2 uv = (_phv1_p / V.cascades[c].length);
          _phv4_height += textureLod(_phx_tex0, vec3(uv, float(c)), 0.0).y;
          _phv5_labelSlope += textureLod(_phx_tex3, vec3(uv, float(c)), 0.0).xy;
        }
        float _i1a1 = max((-_phv2_t.z), 0.0);
        float _i1_travel = ((1.5 * pow(_i1a1, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
        float _i1_theta = (((shore_TAU * (V.time + _i1_travel)) / V.swashPeriod) + ((1.7 * sin(((_phv1_p.x / 47.0) + (1.3 * sin((_phv1_p.y / 61.0)))))) + (1.1 * sin(((_phv1_p.y / 38.0) + 0.6)))));
        float _i1_shape = ((sin(_i1_theta) + (0.25 * sin(((2.0 * _i1_theta) + 1.2)))) / 1.12);
        float _i1ret = ((V.setup + ((0.5 * V.swash) * _i1_shape)) * clamp((1.0 - (_i1a1 / V.surfWidth)), 0.0, 1.0));
        _phv6_level = _i1ret;
        float _i0a0 = (-_phv2_t.x);
        vec2 _i2a0 = (_phv5_labelSlope * _phv3_a);
        vec2 _i2_heading = vec2(cos(V.windAngle), sin(V.windAngle));
        float _i2ret = smoothstep(0.02, 0.14, (-dot(_i2a0, _i2_heading)));
        _phv7_breaking = (((table(_i0a0).y * step(0.02, _i0a0)) * (smoothstep(0.22, 0.5, ((((_phv4_height * _phv3_a) + _phv6_level) - _phv6_level) / max((V.hs * _phv3_a), 0.3))) * smoothstep(0.03, 0.12, _phv3_a))) * _i2ret);
        _phv8_heading = vec2(cos(V.windAngle), sin(V.windAngle));
        _phv9_drift = (((_phv8_heading * SURF_DRIFT) * sqrt((9.81 * max((-_phv2_t.x), 0.3)))) * V.dt);
        _phv10_prev = textureLod(_phx_tex1, (((_phv1_p - _phv9_drift) / V.terrainSize) + 0.5), 0.0);
        _phv11_active = max((_phv10_prev.x * exp(((-V.dt) / SURF_ACTIVE_DECAY))), _phv7_breaking);
        _phv12_residual = max((_phv10_prev.y * exp(((-V.dt) / SURF_RESIDUAL_DECAY))), _phv7_breaking);
        _phv13_c = ivec2(_phv0_at);
        _phv14_v = vec4(_phv11_active, _phv12_residual, _phv7_breaking, 0.0);
        if ((((_phv13_c.x >= 0) && (_phv13_c.x < int(_phx_size0.s.x))) && ((_phv13_c.y >= 0) && (_phv13_c.y < int(_phx_size0.s.y))))) {
          _phx_pc = 3u;
        } else {
          _phx_pc = 4u;
        }
        break;
      }
      case 1u: {
        _phx_pc = 6u;
        return;
      }
      case 2u: {
        _phx_pc = 1u;
        break;
      }
      case 3u: {
        _phx_t0 = ((uint(_phv13_c.y) * _phx_size0.s.x) + uint(_phv13_c.x));
        _phStore(0u, (_phx_t0 * 4u), floatBitsToUint(_phv14_v.x));
        _phStore(0u, ((_phx_t0 * 4u) + 1u), floatBitsToUint(_phv14_v.y));
        _phStore(0u, ((_phx_t0 * 4u) + 2u), floatBitsToUint(_phv14_v.z));
        _phStore(0u, ((_phx_t0 * 4u) + 3u), floatBitsToUint(_phv14_v.w));
        _phx_pc = 2u;
        break;
      }
      case 4u: {
        _phx_pc = 2u;
        break;
      }
      case 5u: {
        _phx_pc = 6u;
        return;
      }
      default: {
        return;
      }
    }
  }
}
flat out uvec4 _phx_o0;
flat out uvec4 _phx_o1;
flat out uvec4 _phx_o2;
flat out uvec4 _phx_o3;
flat out uvec4 _phx_o4;
flat out uvec4 _phx_o5;
flat out uvec4 _phx_o6;
flat out uvec4 _phx_o7;
flat out uvec4 _phx_o8;
flat out uvec4 _phx_o9;
flat out uvec4 _phx_o10;
flat out uvec4 _phx_o11;
flat out uvec4 _phx_o12;
flat out uvec4 _phx_o13;
flat out uvec4 _phx_o14;
flat out uvec4 _phx_o15;

void main() {
  uint vi = uint(gl_VertexID);
  uint[128] o = uint[128](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
  uint local = (vi - _phx_ctl.misc.z);
  if ((vi < _phx_ctl.misc.y)) {
    uint lidx = (vi % 64u);
    uint wl = (vi / 64u);
    uvec3 wid = uvec3(_urem(wl, _phx_ctl.nwg.x), _urem(_udiv(wl, _phx_ctl.nwg.x), _phx_ctl.nwg.y), _udiv(wl, (_phx_ctl.nwg.x * _phx_ctl.nwg.y)));
    uvec3 lid = uvec3((lidx % 8u), ((lidx / 8u) % 8u), (lidx / 64u));
    _phx_wg = wl;
    _phx_ln = 0u;
    if (((_phx_ctl.misc.w & 1u) != 0u)) {
      _phx_pc = 0u;
      _phv0_at = uvec2(0u, 0u);
      _phv1_p = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv2_t = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv3_a = uintBitsToFloat(0u);
      _phv4_height = uintBitsToFloat(0u);
      _phv5_labelSlope = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv6_level = uintBitsToFloat(0u);
      _phv7_breaking = uintBitsToFloat(0u);
      _phv8_heading = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv9_drift = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv10_prev = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv11_active = uintBitsToFloat(0u);
      _phv12_residual = uintBitsToFloat(0u);
      _phv13_c = ivec2(0, 0);
      _phv14_v = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phx_t0 = 0u;
    } else {
      uvec4 _phx_rt0 = texelFetch(_phx_rec, ivec3(ivec2(0, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt5 = texelFetch(_phx_rec, ivec3(ivec2(5, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt6 = texelFetch(_phx_rec, ivec3(ivec2(6, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt7 = texelFetch(_phx_rec, ivec3(ivec2(7, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt8 = texelFetch(_phx_rec, ivec3(ivec2(8, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt9 = texelFetch(_phx_rec, ivec3(ivec2(9, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt10 = texelFetch(_phx_rec, ivec3(ivec2(10, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt11 = texelFetch(_phx_rec, ivec3(ivec2(11, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt12 = texelFetch(_phx_rec, ivec3(ivec2(12, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      _phx_pc = _phx_rt0.x;
      _phv0_at = uvec2(_phx_rt5.y, _phx_rt5.z);
      _phv1_p = vec2(uintBitsToFloat(_phx_rt5.w), uintBitsToFloat(_phx_rt6.x));
      _phv2_t = vec4(uintBitsToFloat(_phx_rt6.y), uintBitsToFloat(_phx_rt6.z), uintBitsToFloat(_phx_rt6.w), uintBitsToFloat(_phx_rt7.x));
      _phv3_a = uintBitsToFloat(_phx_rt7.y);
      _phv4_height = uintBitsToFloat(_phx_rt7.z);
      _phv5_labelSlope = vec2(uintBitsToFloat(_phx_rt7.w), uintBitsToFloat(_phx_rt8.x));
      _phv6_level = uintBitsToFloat(_phx_rt8.y);
      _phv7_breaking = uintBitsToFloat(_phx_rt8.z);
      _phv8_heading = vec2(uintBitsToFloat(_phx_rt8.w), uintBitsToFloat(_phx_rt9.x));
      _phv9_drift = vec2(uintBitsToFloat(_phx_rt9.y), uintBitsToFloat(_phx_rt9.z));
      _phv10_prev = vec4(uintBitsToFloat(_phx_rt9.w), uintBitsToFloat(_phx_rt10.x), uintBitsToFloat(_phx_rt10.y), uintBitsToFloat(_phx_rt10.z));
      _phv11_active = uintBitsToFloat(_phx_rt10.w);
      _phv12_residual = uintBitsToFloat(_phx_rt11.x);
      _phv13_c = ivec2(int(_phx_rt11.y), int(_phx_rt11.z));
      _phv14_v = vec4(uintBitsToFloat(_phx_rt11.w), uintBitsToFloat(_phx_rt12.x), uintBitsToFloat(_phx_rt12.y), uintBitsToFloat(_phx_rt12.z));
      _phx_t0 = _phx_rt12.w;
    }
    uvec4 _phx_iv = uvec4(1u, 0u, 0u, 0u);
    if (((_phx_ctl.misc.w & 2u) == 0u)) {
      _phx_iv = texelFetch(_phx_inv, ivec3(ivec2(int((vi % 2048u)), int(((vi / 2048u) % 2048u))), int(int(((vi / 2048u) / 2048u)))), int(0));
    }
    if ((_phx_iv.x != 0u)) {
      switch (_phx_pc) {
        default: {

        }
      }
      _phx_run(((wid * uvec3(8u, 8u, 1u)) + lid));
    }
    o[0u] = _phx_pc;
    o[21u] = _phv0_at.x;
    o[22u] = _phv0_at.y;
    o[23u] = floatBitsToUint(_phv1_p.x);
    o[24u] = floatBitsToUint(_phv1_p.y);
    o[25u] = floatBitsToUint(_phv2_t.x);
    o[26u] = floatBitsToUint(_phv2_t.y);
    o[27u] = floatBitsToUint(_phv2_t.z);
    o[28u] = floatBitsToUint(_phv2_t.w);
    o[29u] = floatBitsToUint(_phv3_a);
    o[30u] = floatBitsToUint(_phv4_height);
    o[31u] = floatBitsToUint(_phv5_labelSlope.x);
    o[32u] = floatBitsToUint(_phv5_labelSlope.y);
    o[33u] = floatBitsToUint(_phv6_level);
    o[34u] = floatBitsToUint(_phv7_breaking);
    o[35u] = floatBitsToUint(_phv8_heading.x);
    o[36u] = floatBitsToUint(_phv8_heading.y);
    o[37u] = floatBitsToUint(_phv9_drift.x);
    o[38u] = floatBitsToUint(_phv9_drift.y);
    o[39u] = floatBitsToUint(_phv10_prev.x);
    o[40u] = floatBitsToUint(_phv10_prev.y);
    o[41u] = floatBitsToUint(_phv10_prev.z);
    o[42u] = floatBitsToUint(_phv10_prev.w);
    o[43u] = floatBitsToUint(_phv11_active);
    o[44u] = floatBitsToUint(_phv12_residual);
    o[45u] = uint(_phv13_c.x);
    o[46u] = uint(_phv13_c.y);
    o[47u] = floatBitsToUint(_phv14_v.x);
    o[48u] = floatBitsToUint(_phv14_v.y);
    o[49u] = floatBitsToUint(_phv14_v.z);
    o[50u] = floatBitsToUint(_phv14_v.w);
    o[51u] = _phx_t0;
    o[1u] = _phx_ln;
    o[5u] = _phx_la[0u];
    o[52u] = _phx_lv[0u];
    o[6u] = _phx_la[1u];
    o[53u] = _phx_lv[1u];
    o[7u] = _phx_la[2u];
    o[54u] = _phx_lv[2u];
    o[8u] = _phx_la[3u];
    o[55u] = _phx_lv[3u];
    o[9u] = _phx_la[4u];
    o[56u] = _phx_lv[4u];
    o[10u] = _phx_la[5u];
    o[57u] = _phx_lv[5u];
    o[11u] = _phx_la[6u];
    o[58u] = _phx_lv[6u];
    o[12u] = _phx_la[7u];
    o[59u] = _phx_lv[7u];
    o[13u] = _phx_la[8u];
    o[60u] = _phx_lv[8u];
    o[14u] = _phx_la[9u];
    o[61u] = _phx_lv[9u];
    o[15u] = _phx_la[10u];
    o[62u] = _phx_lv[10u];
    o[16u] = _phx_la[11u];
    o[63u] = _phx_lv[11u];
    o[17u] = _phx_la[12u];
    o[64u] = _phx_lv[12u];
    o[18u] = _phx_la[13u];
    o[65u] = _phx_lv[13u];
    o[19u] = _phx_la[14u];
    o[66u] = _phx_lv[14u];
    o[20u] = _phx_la[15u];
    o[67u] = _phx_lv[15u];
    switch (_phx_pc) {
      default: {

      }
    }
  }
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
  _phx_o0 = uvec4(o[(_phx_ctl.misc.x * 64u)], o[((_phx_ctl.misc.x * 64u) + 1u)], o[((_phx_ctl.misc.x * 64u) + 2u)], o[((_phx_ctl.misc.x * 64u) + 3u)]);
  _phx_o1 = uvec4(o[((_phx_ctl.misc.x * 64u) + 4u)], o[((_phx_ctl.misc.x * 64u) + 5u)], o[((_phx_ctl.misc.x * 64u) + 6u)], o[((_phx_ctl.misc.x * 64u) + 7u)]);
  _phx_o2 = uvec4(o[((_phx_ctl.misc.x * 64u) + 8u)], o[((_phx_ctl.misc.x * 64u) + 9u)], o[((_phx_ctl.misc.x * 64u) + 10u)], o[((_phx_ctl.misc.x * 64u) + 11u)]);
  _phx_o3 = uvec4(o[((_phx_ctl.misc.x * 64u) + 12u)], o[((_phx_ctl.misc.x * 64u) + 13u)], o[((_phx_ctl.misc.x * 64u) + 14u)], o[((_phx_ctl.misc.x * 64u) + 15u)]);
  _phx_o4 = uvec4(o[((_phx_ctl.misc.x * 64u) + 16u)], o[((_phx_ctl.misc.x * 64u) + 17u)], o[((_phx_ctl.misc.x * 64u) + 18u)], o[((_phx_ctl.misc.x * 64u) + 19u)]);
  _phx_o5 = uvec4(o[((_phx_ctl.misc.x * 64u) + 20u)], o[((_phx_ctl.misc.x * 64u) + 21u)], o[((_phx_ctl.misc.x * 64u) + 22u)], o[((_phx_ctl.misc.x * 64u) + 23u)]);
  _phx_o6 = uvec4(o[((_phx_ctl.misc.x * 64u) + 24u)], o[((_phx_ctl.misc.x * 64u) + 25u)], o[((_phx_ctl.misc.x * 64u) + 26u)], o[((_phx_ctl.misc.x * 64u) + 27u)]);
  _phx_o7 = uvec4(o[((_phx_ctl.misc.x * 64u) + 28u)], o[((_phx_ctl.misc.x * 64u) + 29u)], o[((_phx_ctl.misc.x * 64u) + 30u)], o[((_phx_ctl.misc.x * 64u) + 31u)]);
  _phx_o8 = uvec4(o[((_phx_ctl.misc.x * 64u) + 32u)], o[((_phx_ctl.misc.x * 64u) + 33u)], o[((_phx_ctl.misc.x * 64u) + 34u)], o[((_phx_ctl.misc.x * 64u) + 35u)]);
  _phx_o9 = uvec4(o[((_phx_ctl.misc.x * 64u) + 36u)], o[((_phx_ctl.misc.x * 64u) + 37u)], o[((_phx_ctl.misc.x * 64u) + 38u)], o[((_phx_ctl.misc.x * 64u) + 39u)]);
  _phx_o10 = uvec4(o[((_phx_ctl.misc.x * 64u) + 40u)], o[((_phx_ctl.misc.x * 64u) + 41u)], o[((_phx_ctl.misc.x * 64u) + 42u)], o[((_phx_ctl.misc.x * 64u) + 43u)]);
  _phx_o11 = uvec4(o[((_phx_ctl.misc.x * 64u) + 44u)], o[((_phx_ctl.misc.x * 64u) + 45u)], o[((_phx_ctl.misc.x * 64u) + 46u)], o[((_phx_ctl.misc.x * 64u) + 47u)]);
  _phx_o12 = uvec4(o[((_phx_ctl.misc.x * 64u) + 48u)], o[((_phx_ctl.misc.x * 64u) + 49u)], o[((_phx_ctl.misc.x * 64u) + 50u)], o[((_phx_ctl.misc.x * 64u) + 51u)]);
  _phx_o13 = uvec4(o[((_phx_ctl.misc.x * 64u) + 52u)], o[((_phx_ctl.misc.x * 64u) + 53u)], o[((_phx_ctl.misc.x * 64u) + 54u)], o[((_phx_ctl.misc.x * 64u) + 55u)]);
  _phx_o14 = uvec4(o[((_phx_ctl.misc.x * 64u) + 56u)], o[((_phx_ctl.misc.x * 64u) + 57u)], o[((_phx_ctl.misc.x * 64u) + 58u)], o[((_phx_ctl.misc.x * 64u) + 59u)]);
  _phx_o15 = uvec4(o[((_phx_ctl.misc.x * 64u) + 60u)], o[((_phx_ctl.misc.x * 64u) + 61u)], o[((_phx_ctl.misc.x * 64u) + 62u)], o[((_phx_ctl.misc.x * 64u) + 63u)]);
}
`,varyings:["_phx_o0","_phx_o1","_phx_o2","_phx_o3","_phx_o4","_phx_o5","_phx_o6","_phx_o7","_phx_o8","_phx_o9","_phx_o10","_phx_o11","_phx_o12","_phx_o13","_phx_o14","_phx_o15"],workgroupSize:[8,8,1],roots:[{name:"surfNext",space:"storage",fixed:0,stride:4}],recordTexels:17,sliceTexels:16,slices:2,pcWord:0,countWord:1,requestAt:2,keysAt:5,valuesAt:52,init:[[0,[0]],[21,[0,0]],[23,[0,0]],[25,[0,0,0,0]],[29,[0]],[30,[0]],[31,[0,0]],[33,[0]],[34,[0]],[35,[0,0]],[37,[0,0]],[39,[0,0,0,0]],[43,[0]],[44,[0]],[45,[0,0]],[47,[0,0,0,0]],[51,[0]]],lengthWords:{},done:6,cuts:{},barriers:{},requests:{},uniforms:[{name:"_phx_size0",block:"_PhSize0",layout:{kind:"struct",size:16,fields:[{name:"s",offset:0,layout:{kind:"vector",size:4,type:"u32"}}]}},{name:"V",block:"View",layout:{kind:"struct",size:1376,fields:[{name:"viewProj",offset:0,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",offset:64,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",offset:128,layout:{kind:"vector",size:3,type:"f32"}},{name:"time",offset:140,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:144,layout:{kind:"vector",size:3,type:"f32"}},{name:"horizon",offset:156,layout:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",offset:160,layout:{kind:"vector",size:3,type:"f32"}},{name:"exposure",offset:172,layout:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",offset:176,layout:{kind:"vector",size:3,type:"f32"}},{name:"debug",offset:188,layout:{kind:"scalar",type:"f32"}},{name:"grid",offset:192,layout:{kind:"vector",size:2,type:"f32"}},{name:"screen",offset:200,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainGrid",offset:208,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainMesh",offset:216,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainSize",offset:224,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:228,layout:{kind:"scalar",type:"f32"}},{name:"setup",offset:232,layout:{kind:"scalar",type:"f32"}},{name:"swash",offset:236,layout:{kind:"scalar",type:"f32"}},{name:"swashPeriod",offset:240,layout:{kind:"scalar",type:"f32"}},{name:"surfWidth",offset:244,layout:{kind:"scalar",type:"f32"}},{name:"deanA",offset:248,layout:{kind:"scalar",type:"f32"}},{name:"filmRate",offset:252,layout:{kind:"scalar",type:"f32"}},{name:"dampRate",offset:256,layout:{kind:"scalar",type:"f32"}},{name:"waterOff",offset:260,layout:{kind:"scalar",type:"f32"}},{name:"shoalDepth",offset:264,layout:{kind:"scalar",type:"f32"}},{name:"hs",offset:268,layout:{kind:"scalar",type:"f32"}},{name:"fadeOff",offset:272,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:276,layout:{kind:"scalar",type:"f32"}},{name:"cascades",offset:288,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"shortWave",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"longWave",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"variance",offset:12,layout:{kind:"scalar",type:"f32"}}]}}},{name:"shoal",offset:336,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"breaking",offset:848,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"tile",offset:1360,layout:{kind:"vector",size:2,type:"f32"}}]}}],textures:[{name:"disp",sampler:"smp",sample:"float",dim:"2d-array"},{name:"surfPrev",sampler:"smp",sample:"float"},{name:"terrainTex",sampler:null,sample:"float"},{name:"slope",sampler:"smp",sample:"float",dim:"2d-array"}],storageTextures:[{name:"surfNext",format:"rgba16float",access:"write",texel:"float",size:"_phx_size0"}]}}}},ih={schema:4,compiler:"0.1.0",wgsl:`const TAU: f32 = 6.28318530717959;
const GRAVITY: f32 = 9.81;

struct _Pad16_f32 {
  @size(16) v: f32,
}

struct Cascade {
  length: f32,
  shortWave: f32,
  longWave: f32,
  variance: f32,
}

struct View {
  viewProj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  camera: vec3<f32>,
  time: f32,
  sunDir: vec3<f32>,
  horizon: f32,
  sunIrradiance: vec3<f32>,
  exposure: f32,
  skyIrradiance: vec3<f32>,
  debug: f32,
  grid: vec2<f32>,
  screen: vec2<f32>,
  terrainGrid: vec2<f32>,
  terrainMesh: vec2<f32>,
  terrainSize: f32,
  dt: f32,
  setup: f32,
  swash: f32,
  swashPeriod: f32,
  surfWidth: f32,
  deanA: f32,
  filmRate: f32,
  dampRate: f32,
  waterOff: f32,
  shoalDepth: f32,
  hs: f32,
  fadeOff: f32,
  windAngle: f32,
  @align(16) cascades: array<Cascade, 3>,
  @align(16) shoal: array<_Pad16_f32, 32>,
  @align(16) breaking: array<_Pad16_f32, 32>,
  tile: vec2<f32>,
}

@group(0) @binding(0) var wetPrev: texture_2d<f32>;
@group(0) @binding(1) var wetNext: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> V: View;
@group(0) @binding(3) var terrainTex: texture_2d<f32>;

fn table(depth: f32) -> vec2<f32> {
  let x = (sqrt(clamp((depth / V.shoalDepth), 0.0, 1.0)) * 31.0);
  let i = u32(min(floor(x), 30.0));
  let f = (x - f32(i));
  let _lc0 = (i + 1u);
  return vec2<f32>(mix(V.shoal[i].v, V.shoal[_lc0].v, f), mix(V.breaking[i].v, V.breaking[_lc0].v, f));
}

fn waveFactor(depth: f32) -> f32 {
  return table(depth).x;
}

fn surfBreaking(depth: f32) -> f32 {
  return (table(depth).y * step(0.02, depth));
}

@compute @workgroup_size(8, 8)
fn wetStep(@builtin(global_invocation_id) gid: vec3<u32>) {
  let at = (gid.xy + vec2<u32>(V.tile));
  let t = textureLoad(terrainTex, at, 0u);
  let p = ((((vec2<f32>(f32(at.x), f32(at.y)) + 0.5) / V.terrainGrid) - 0.5) * V.terrainSize);
  let _i0a1 = max((-t.z), 0.0);
  let _i0_travel = ((1.5 * pow(_i0a1, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
  let _i0_theta = (((TAU * (V.time + _i0_travel)) / V.swashPeriod) + ((1.7 * sin(((p.x / 47.0) + (1.3 * sin((p.y / 61.0)))))) + (1.1 * sin(((p.y / 38.0) + 0.6)))));
  let _i0_shape = ((sin(_i0_theta) + (0.25 * sin(((2.0 * _i0_theta) + 1.2)))) / 1.12);
  let _i0ret = ((V.setup + ((0.5 * V.swash) * _i0_shape)) * clamp((1.0 - (_i0a1 / V.surfWidth)), 0.0, 1.0));
  let prev = textureLoad(wetPrev, at, 0u);
  let damp = max(_i0ret, (prev.x - (V.dampRate * V.dt)));
  let film = max(_i0ret, (prev.y - (V.filmRate * V.dt)));
  textureStore(wetNext, at, vec4<f32>(damp, film, _i0ret, 0.0));
}

@compute @workgroup_size(8, 8)
fn wetInit(@builtin(global_invocation_id) gid: vec3<u32>) {
  let top = (V.setup + (0.5 * V.swash));
  textureStore(wetNext, (gid.xy + vec2<u32>(V.tile)), vec4<f32>(top, -10.0, 0.0, 0.0));
}
`,bindings:[{name:"wetPrev",emitted:"wetPrev",emittedGlsl:"wetPrev",space:"uniform",group:0,binding:0,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"unfilterable-float"},stages:["compute"]},{name:"wetNext",emitted:"wetNext",emittedGlsl:"wetNext",space:"uniform",group:0,binding:1,type:"texture_storage_2d<rgba16float, write>",resource:{resourceKind:"storage-texture",textureDim:"2d",storageFormat:"rgba16float",storageAccess:"write-only"},stages:["compute"]},{name:"V",emitted:"V",emittedGlsl:"V",space:"uniform",group:0,binding:2,type:"struct:View",resource:{resourceKind:"uniform-buffer",structName:"View",structEmitted:"View"},stages:["compute"],rule:"std140",layout:{kind:"struct",size:1376,fields:[{name:"viewProj",offset:0,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",offset:64,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",offset:128,layout:{kind:"vector",size:3,type:"f32"}},{name:"time",offset:140,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:144,layout:{kind:"vector",size:3,type:"f32"}},{name:"horizon",offset:156,layout:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",offset:160,layout:{kind:"vector",size:3,type:"f32"}},{name:"exposure",offset:172,layout:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",offset:176,layout:{kind:"vector",size:3,type:"f32"}},{name:"debug",offset:188,layout:{kind:"scalar",type:"f32"}},{name:"grid",offset:192,layout:{kind:"vector",size:2,type:"f32"}},{name:"screen",offset:200,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainGrid",offset:208,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainMesh",offset:216,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainSize",offset:224,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:228,layout:{kind:"scalar",type:"f32"}},{name:"setup",offset:232,layout:{kind:"scalar",type:"f32"}},{name:"swash",offset:236,layout:{kind:"scalar",type:"f32"}},{name:"swashPeriod",offset:240,layout:{kind:"scalar",type:"f32"}},{name:"surfWidth",offset:244,layout:{kind:"scalar",type:"f32"}},{name:"deanA",offset:248,layout:{kind:"scalar",type:"f32"}},{name:"filmRate",offset:252,layout:{kind:"scalar",type:"f32"}},{name:"dampRate",offset:256,layout:{kind:"scalar",type:"f32"}},{name:"waterOff",offset:260,layout:{kind:"scalar",type:"f32"}},{name:"shoalDepth",offset:264,layout:{kind:"scalar",type:"f32"}},{name:"hs",offset:268,layout:{kind:"scalar",type:"f32"}},{name:"fadeOff",offset:272,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:276,layout:{kind:"scalar",type:"f32"}},{name:"cascades",offset:288,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"shortWave",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"longWave",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"variance",offset:12,layout:{kind:"scalar",type:"f32"}}]}}},{name:"shoal",offset:336,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"breaking",offset:848,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"tile",offset:1360,layout:{kind:"vector",size:2,type:"f32"}}]}},{name:"terrainTex",emitted:"terrainTex",emittedGlsl:"terrainTex",space:"uniform",group:0,binding:3,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"unfilterable-float"},stages:["compute"]}],entries:[{name:"wetStep",emitted:"wetStep",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"wetPrev",writes:!1},{name:"wetNext",writes:!0},{name:"V",writes:!1},{name:"terrainTex",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/shore.shade.ts",line:42}},{name:"wetInit",emitted:"wetInit",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"wetNext",writes:!0},{name:"V",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/shore.shade.ts",line:54}}],structs:[{name:"Cascade",emitted:"Cascade",fields:[{name:"length",emitted:"length",type:"f32"},{name:"shortWave",emitted:"shortWave",type:"f32"},{name:"longWave",emitted:"longWave",type:"f32"},{name:"variance",emitted:"variance",type:"f32"}],uniform:{name:"Cascade",emitted:"Cascade",size:16,align:16,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shortWave",emitted:"shortWave",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"longWave",emitted:"longWave",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"variance",emitted:"variance",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Cascade",emitted:"Cascade",size:16,align:4,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shortWave",emitted:"shortWave",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"longWave",emitted:"longWave",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"variance",emitted:"variance",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"View",emitted:"View",fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>"},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>"},{name:"camera",emitted:"camera",type:"vec3<f32>"},{name:"time",emitted:"time",type:"f32"},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>"},{name:"horizon",emitted:"horizon",type:"f32"},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>"},{name:"exposure",emitted:"exposure",type:"f32"},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>"},{name:"debug",emitted:"debug",type:"f32"},{name:"grid",emitted:"grid",type:"vec2<f32>"},{name:"screen",emitted:"screen",type:"vec2<f32>"},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>"},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>"},{name:"terrainSize",emitted:"terrainSize",type:"f32"},{name:"dt",emitted:"dt",type:"f32"},{name:"setup",emitted:"setup",type:"f32"},{name:"swash",emitted:"swash",type:"f32"},{name:"swashPeriod",emitted:"swashPeriod",type:"f32"},{name:"surfWidth",emitted:"surfWidth",type:"f32"},{name:"deanA",emitted:"deanA",type:"f32"},{name:"filmRate",emitted:"filmRate",type:"f32"},{name:"dampRate",emitted:"dampRate",type:"f32"},{name:"waterOff",emitted:"waterOff",type:"f32"},{name:"shoalDepth",emitted:"shoalDepth",type:"f32"},{name:"hs",emitted:"hs",type:"f32"},{name:"fadeOff",emitted:"fadeOff",type:"f32"},{name:"windAngle",emitted:"windAngle",type:"f32"},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>"},{name:"shoal",emitted:"shoal",type:"array<f32,32>"},{name:"breaking",emitted:"breaking",type:"array<f32,32>"},{name:"tile",emitted:"tile",type:"vec2<f32>"}],uniform:{name:"View",emitted:"View",size:1376,align:16,fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>",offset:0,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>",offset:64,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",emitted:"camera",type:"vec3<f32>",offset:128,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"time",emitted:"time",type:"f32",offset:140,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:144,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"horizon",emitted:"horizon",type:"f32",offset:156,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>",offset:160,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"exposure",emitted:"exposure",type:"f32",offset:172,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>",offset:176,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"debug",emitted:"debug",type:"f32",offset:188,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grid",emitted:"grid",type:"vec2<f32>",offset:192,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"screen",emitted:"screen",type:"vec2<f32>",offset:200,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>",offset:208,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>",offset:216,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainSize",emitted:"terrainSize",type:"f32",offset:224,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:228,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"setup",emitted:"setup",type:"f32",offset:232,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swash",emitted:"swash",type:"f32",offset:236,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swashPeriod",emitted:"swashPeriod",type:"f32",offset:240,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"surfWidth",emitted:"surfWidth",type:"f32",offset:244,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"deanA",emitted:"deanA",type:"f32",offset:248,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"filmRate",emitted:"filmRate",type:"f32",offset:252,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dampRate",emitted:"dampRate",type:"f32",offset:256,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"waterOff",emitted:"waterOff",type:"f32",offset:260,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shoalDepth",emitted:"shoalDepth",type:"f32",offset:264,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"hs",emitted:"hs",type:"f32",offset:268,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fadeOff",emitted:"fadeOff",type:"f32",offset:272,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:276,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:288,align:16,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}},{name:"shoal",emitted:"shoal",type:"array<f32,32>",offset:336,align:16,size:512,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:16}},{name:"breaking",emitted:"breaking",type:"array<f32,32>",offset:848,align:16,size:512,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:16}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:1360,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]},storage:{name:"View",emitted:"View",size:592,align:16,fields:[{name:"viewProj",emitted:"viewProj",type:"mat4x4<f32>",offset:0,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",emitted:"invViewProj",type:"mat4x4<f32>",offset:64,align:16,size:64,shape:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",emitted:"camera",type:"vec3<f32>",offset:128,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"time",emitted:"time",type:"f32",offset:140,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunDir",emitted:"sunDir",type:"vec3<f32>",offset:144,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"horizon",emitted:"horizon",type:"f32",offset:156,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",emitted:"sunIrradiance",type:"vec3<f32>",offset:160,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"exposure",emitted:"exposure",type:"f32",offset:172,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",emitted:"skyIrradiance",type:"vec3<f32>",offset:176,align:16,size:12,shape:{kind:"vector",type:"f32",size:3}},{name:"debug",emitted:"debug",type:"f32",offset:188,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"grid",emitted:"grid",type:"vec2<f32>",offset:192,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"screen",emitted:"screen",type:"vec2<f32>",offset:200,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainGrid",emitted:"terrainGrid",type:"vec2<f32>",offset:208,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainMesh",emitted:"terrainMesh",type:"vec2<f32>",offset:216,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}},{name:"terrainSize",emitted:"terrainSize",type:"f32",offset:224,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:228,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"setup",emitted:"setup",type:"f32",offset:232,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swash",emitted:"swash",type:"f32",offset:236,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"swashPeriod",emitted:"swashPeriod",type:"f32",offset:240,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"surfWidth",emitted:"surfWidth",type:"f32",offset:244,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"deanA",emitted:"deanA",type:"f32",offset:248,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"filmRate",emitted:"filmRate",type:"f32",offset:252,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dampRate",emitted:"dampRate",type:"f32",offset:256,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"waterOff",emitted:"waterOff",type:"f32",offset:260,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"shoalDepth",emitted:"shoalDepth",type:"f32",offset:264,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"hs",emitted:"hs",type:"f32",offset:268,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fadeOff",emitted:"fadeOff",type:"f32",offset:272,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:276,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:280,align:4,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}},{name:"shoal",emitted:"shoal",type:"array<f32,32>",offset:328,align:4,size:128,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:4}},{name:"breaking",emitted:"breaking",type:"array<f32,32>",offset:456,align:4,size:128,shape:{kind:"array",element:{kind:"scalar",type:"f32"},length:32,stride:4}},{name:"tile",emitted:"tile",type:"vec2<f32>",offset:584,align:8,size:8,shape:{kind:"vector",type:"f32",size:2}}]}}],overrides:[],features:[],gl:{computes:{wetStep:{entry:"wetStep",layout:{width:2048,layerRows:2048},vertex:`#version 300 es
precision highp float;
precision highp int;
precision highp usampler2DArray;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};
const float TAU = 6.28318530717959;
const float GRAVITY = 9.81;
uint _phx_pc = 0u;
uvec2 _phv0_at = uvec2(0u);
vec4 _phv1_t = vec4(0.0);
vec2 _phv2_p = vec2(0.0);
float _phv3_level = 0.0;
vec4 _phv4_prev = vec4(0.0);
float _phv5_damp = 0.0;
float _phv6_film = 0.0;
ivec2 _phv7_c = ivec2(0);
vec4 _phv8_v = vec4(0.0);
uint _phx_t0 = 0u;
uint[16] _phx_la = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint[16] _phx_lv = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint _phx_ln = 0u;
uint _phx_wg = 0u;
uniform sampler2D _phx_tex0;

layout(std140) uniform _PhSize0 {
  uvec4 s;
} _phx_size0;

layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

uniform sampler2D _phx_tex1;

layout(std140) uniform _PhCtl {
  uvec4 nwg;
  uvec4 misc;
  uvec4[4] lens;
} _phx_ctl;

uniform usampler2DArray _phx_rec;

uniform usampler2DArray _phx_inv;
uint _udiv(uint a, uint b) {
  return a / max(b, 1u);
}

uint _urem(uint a, uint b) {
  return a % max(b, 1u);
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}

uvec2 _f2u(vec2 x) {
  return uvec2(_f2u(x.x), _f2u(x.y));
}
void _phStore(uint root, uint word, uint bits) {
  switch (root) {
    case 0u: {
      if ((word < (_phx_ctl.lens[0u].x * 4u))) {
        _phx_la[_phx_ln] = word;
        _phx_lv[_phx_ln] = bits;
        _phx_ln = (_phx_ln + 1u);
      }
      break;
    }
    default: {

    }
  }
}

void _phx_run(uvec3 gid) {
  for (int _phx_loop = 0; true; _phx_loop = (_phx_loop + 1)) {
    switch (_phx_pc) {
      case 0u: {
        _phv0_at = (gid.xy + _f2u(V.tile));
        _phv1_t = texelFetch(_phx_tex1, ivec2(_phv0_at), int(0u));
        _phv2_p = ((((vec2(float(_phv0_at.x), float(_phv0_at.y)) + 0.5) / V.terrainGrid) - 0.5) * V.terrainSize);
        float _i0a1 = max((-_phv1_t.z), 0.0);
        float _i0_travel = ((1.5 * pow(_i0a1, 0.6666666666666666)) / sqrt((GRAVITY * V.deanA)));
        float _i0_theta = (((TAU * (V.time + _i0_travel)) / V.swashPeriod) + ((1.7 * sin(((_phv2_p.x / 47.0) + (1.3 * sin((_phv2_p.y / 61.0)))))) + (1.1 * sin(((_phv2_p.y / 38.0) + 0.6)))));
        float _i0_shape = ((sin(_i0_theta) + (0.25 * sin(((2.0 * _i0_theta) + 1.2)))) / 1.12);
        float _i0ret = ((V.setup + ((0.5 * V.swash) * _i0_shape)) * clamp((1.0 - (_i0a1 / V.surfWidth)), 0.0, 1.0));
        _phv3_level = _i0ret;
        _phv4_prev = texelFetch(_phx_tex0, ivec2(_phv0_at), int(0u));
        _phv5_damp = max(_phv3_level, (_phv4_prev.x - (V.dampRate * V.dt)));
        _phv6_film = max(_phv3_level, (_phv4_prev.y - (V.filmRate * V.dt)));
        _phv7_c = ivec2(_phv0_at);
        _phv8_v = vec4(_phv5_damp, _phv6_film, _phv3_level, 0.0);
        if ((((_phv7_c.x >= 0) && (_phv7_c.x < int(_phx_size0.s.x))) && ((_phv7_c.y >= 0) && (_phv7_c.y < int(_phx_size0.s.y))))) {
          _phx_pc = 3u;
        } else {
          _phx_pc = 4u;
        }
        break;
      }
      case 1u: {
        _phx_pc = 6u;
        return;
      }
      case 2u: {
        _phx_pc = 1u;
        break;
      }
      case 3u: {
        _phx_t0 = ((uint(_phv7_c.y) * _phx_size0.s.x) + uint(_phv7_c.x));
        _phStore(0u, (_phx_t0 * 4u), floatBitsToUint(_phv8_v.x));
        _phStore(0u, ((_phx_t0 * 4u) + 1u), floatBitsToUint(_phv8_v.y));
        _phStore(0u, ((_phx_t0 * 4u) + 2u), floatBitsToUint(_phv8_v.z));
        _phStore(0u, ((_phx_t0 * 4u) + 3u), floatBitsToUint(_phv8_v.w));
        _phx_pc = 2u;
        break;
      }
      case 4u: {
        _phx_pc = 2u;
        break;
      }
      case 5u: {
        _phx_pc = 6u;
        return;
      }
      default: {
        return;
      }
    }
  }
}
flat out uvec4 _phx_o0;
flat out uvec4 _phx_o1;
flat out uvec4 _phx_o2;
flat out uvec4 _phx_o3;
flat out uvec4 _phx_o4;
flat out uvec4 _phx_o5;
flat out uvec4 _phx_o6;
flat out uvec4 _phx_o7;
flat out uvec4 _phx_o8;
flat out uvec4 _phx_o9;
flat out uvec4 _phx_o10;
flat out uvec4 _phx_o11;
flat out uvec4 _phx_o12;
flat out uvec4 _phx_o13;
flat out uvec4 _phx_o14;

void main() {
  uint vi = uint(gl_VertexID);
  uint[60] o = uint[60](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
  uint local = (vi - _phx_ctl.misc.z);
  if ((vi < _phx_ctl.misc.y)) {
    uint lidx = (vi % 64u);
    uint wl = (vi / 64u);
    uvec3 wid = uvec3(_urem(wl, _phx_ctl.nwg.x), _urem(_udiv(wl, _phx_ctl.nwg.x), _phx_ctl.nwg.y), _udiv(wl, (_phx_ctl.nwg.x * _phx_ctl.nwg.y)));
    uvec3 lid = uvec3((lidx % 8u), ((lidx / 8u) % 8u), (lidx / 64u));
    _phx_wg = wl;
    _phx_ln = 0u;
    if (((_phx_ctl.misc.w & 1u) != 0u)) {
      _phx_pc = 0u;
      _phv0_at = uvec2(0u, 0u);
      _phv1_t = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv2_p = vec2(uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv3_level = uintBitsToFloat(0u);
      _phv4_prev = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phv5_damp = uintBitsToFloat(0u);
      _phv6_film = uintBitsToFloat(0u);
      _phv7_c = ivec2(0, 0);
      _phv8_v = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phx_t0 = 0u;
    } else {
      uvec4 _phx_rt0 = texelFetch(_phx_rec, ivec3(ivec2(0, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt5 = texelFetch(_phx_rec, ivec3(ivec2(5, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt6 = texelFetch(_phx_rec, ivec3(ivec2(6, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt7 = texelFetch(_phx_rec, ivec3(ivec2(7, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt8 = texelFetch(_phx_rec, ivec3(ivec2(8, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt9 = texelFetch(_phx_rec, ivec3(ivec2(9, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt10 = texelFetch(_phx_rec, ivec3(ivec2(10, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      _phx_pc = _phx_rt0.x;
      _phv0_at = uvec2(_phx_rt5.y, _phx_rt5.z);
      _phv1_t = vec4(uintBitsToFloat(_phx_rt5.w), uintBitsToFloat(_phx_rt6.x), uintBitsToFloat(_phx_rt6.y), uintBitsToFloat(_phx_rt6.z));
      _phv2_p = vec2(uintBitsToFloat(_phx_rt6.w), uintBitsToFloat(_phx_rt7.x));
      _phv3_level = uintBitsToFloat(_phx_rt7.y);
      _phv4_prev = vec4(uintBitsToFloat(_phx_rt7.z), uintBitsToFloat(_phx_rt7.w), uintBitsToFloat(_phx_rt8.x), uintBitsToFloat(_phx_rt8.y));
      _phv5_damp = uintBitsToFloat(_phx_rt8.z);
      _phv6_film = uintBitsToFloat(_phx_rt8.w);
      _phv7_c = ivec2(int(_phx_rt9.x), int(_phx_rt9.y));
      _phv8_v = vec4(uintBitsToFloat(_phx_rt9.z), uintBitsToFloat(_phx_rt9.w), uintBitsToFloat(_phx_rt10.x), uintBitsToFloat(_phx_rt10.y));
      _phx_t0 = _phx_rt10.z;
    }
    uvec4 _phx_iv = uvec4(1u, 0u, 0u, 0u);
    if (((_phx_ctl.misc.w & 2u) == 0u)) {
      _phx_iv = texelFetch(_phx_inv, ivec3(ivec2(int((vi % 2048u)), int(((vi / 2048u) % 2048u))), int(int(((vi / 2048u) / 2048u)))), int(0));
    }
    if ((_phx_iv.x != 0u)) {
      switch (_phx_pc) {
        default: {

        }
      }
      _phx_run(((wid * uvec3(8u, 8u, 1u)) + lid));
    }
    o[0u] = _phx_pc;
    o[21u] = _phv0_at.x;
    o[22u] = _phv0_at.y;
    o[23u] = floatBitsToUint(_phv1_t.x);
    o[24u] = floatBitsToUint(_phv1_t.y);
    o[25u] = floatBitsToUint(_phv1_t.z);
    o[26u] = floatBitsToUint(_phv1_t.w);
    o[27u] = floatBitsToUint(_phv2_p.x);
    o[28u] = floatBitsToUint(_phv2_p.y);
    o[29u] = floatBitsToUint(_phv3_level);
    o[30u] = floatBitsToUint(_phv4_prev.x);
    o[31u] = floatBitsToUint(_phv4_prev.y);
    o[32u] = floatBitsToUint(_phv4_prev.z);
    o[33u] = floatBitsToUint(_phv4_prev.w);
    o[34u] = floatBitsToUint(_phv5_damp);
    o[35u] = floatBitsToUint(_phv6_film);
    o[36u] = uint(_phv7_c.x);
    o[37u] = uint(_phv7_c.y);
    o[38u] = floatBitsToUint(_phv8_v.x);
    o[39u] = floatBitsToUint(_phv8_v.y);
    o[40u] = floatBitsToUint(_phv8_v.z);
    o[41u] = floatBitsToUint(_phv8_v.w);
    o[42u] = _phx_t0;
    o[1u] = _phx_ln;
    o[5u] = _phx_la[0u];
    o[43u] = _phx_lv[0u];
    o[6u] = _phx_la[1u];
    o[44u] = _phx_lv[1u];
    o[7u] = _phx_la[2u];
    o[45u] = _phx_lv[2u];
    o[8u] = _phx_la[3u];
    o[46u] = _phx_lv[3u];
    o[9u] = _phx_la[4u];
    o[47u] = _phx_lv[4u];
    o[10u] = _phx_la[5u];
    o[48u] = _phx_lv[5u];
    o[11u] = _phx_la[6u];
    o[49u] = _phx_lv[6u];
    o[12u] = _phx_la[7u];
    o[50u] = _phx_lv[7u];
    o[13u] = _phx_la[8u];
    o[51u] = _phx_lv[8u];
    o[14u] = _phx_la[9u];
    o[52u] = _phx_lv[9u];
    o[15u] = _phx_la[10u];
    o[53u] = _phx_lv[10u];
    o[16u] = _phx_la[11u];
    o[54u] = _phx_lv[11u];
    o[17u] = _phx_la[12u];
    o[55u] = _phx_lv[12u];
    o[18u] = _phx_la[13u];
    o[56u] = _phx_lv[13u];
    o[19u] = _phx_la[14u];
    o[57u] = _phx_lv[14u];
    o[20u] = _phx_la[15u];
    o[58u] = _phx_lv[15u];
    switch (_phx_pc) {
      default: {

      }
    }
  }
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
  _phx_o0 = uvec4(o[(_phx_ctl.misc.x * 60u)], o[((_phx_ctl.misc.x * 60u) + 1u)], o[((_phx_ctl.misc.x * 60u) + 2u)], o[((_phx_ctl.misc.x * 60u) + 3u)]);
  _phx_o1 = uvec4(o[((_phx_ctl.misc.x * 60u) + 4u)], o[((_phx_ctl.misc.x * 60u) + 5u)], o[((_phx_ctl.misc.x * 60u) + 6u)], o[((_phx_ctl.misc.x * 60u) + 7u)]);
  _phx_o2 = uvec4(o[((_phx_ctl.misc.x * 60u) + 8u)], o[((_phx_ctl.misc.x * 60u) + 9u)], o[((_phx_ctl.misc.x * 60u) + 10u)], o[((_phx_ctl.misc.x * 60u) + 11u)]);
  _phx_o3 = uvec4(o[((_phx_ctl.misc.x * 60u) + 12u)], o[((_phx_ctl.misc.x * 60u) + 13u)], o[((_phx_ctl.misc.x * 60u) + 14u)], o[((_phx_ctl.misc.x * 60u) + 15u)]);
  _phx_o4 = uvec4(o[((_phx_ctl.misc.x * 60u) + 16u)], o[((_phx_ctl.misc.x * 60u) + 17u)], o[((_phx_ctl.misc.x * 60u) + 18u)], o[((_phx_ctl.misc.x * 60u) + 19u)]);
  _phx_o5 = uvec4(o[((_phx_ctl.misc.x * 60u) + 20u)], o[((_phx_ctl.misc.x * 60u) + 21u)], o[((_phx_ctl.misc.x * 60u) + 22u)], o[((_phx_ctl.misc.x * 60u) + 23u)]);
  _phx_o6 = uvec4(o[((_phx_ctl.misc.x * 60u) + 24u)], o[((_phx_ctl.misc.x * 60u) + 25u)], o[((_phx_ctl.misc.x * 60u) + 26u)], o[((_phx_ctl.misc.x * 60u) + 27u)]);
  _phx_o7 = uvec4(o[((_phx_ctl.misc.x * 60u) + 28u)], o[((_phx_ctl.misc.x * 60u) + 29u)], o[((_phx_ctl.misc.x * 60u) + 30u)], o[((_phx_ctl.misc.x * 60u) + 31u)]);
  _phx_o8 = uvec4(o[((_phx_ctl.misc.x * 60u) + 32u)], o[((_phx_ctl.misc.x * 60u) + 33u)], o[((_phx_ctl.misc.x * 60u) + 34u)], o[((_phx_ctl.misc.x * 60u) + 35u)]);
  _phx_o9 = uvec4(o[((_phx_ctl.misc.x * 60u) + 36u)], o[((_phx_ctl.misc.x * 60u) + 37u)], o[((_phx_ctl.misc.x * 60u) + 38u)], o[((_phx_ctl.misc.x * 60u) + 39u)]);
  _phx_o10 = uvec4(o[((_phx_ctl.misc.x * 60u) + 40u)], o[((_phx_ctl.misc.x * 60u) + 41u)], o[((_phx_ctl.misc.x * 60u) + 42u)], o[((_phx_ctl.misc.x * 60u) + 43u)]);
  _phx_o11 = uvec4(o[((_phx_ctl.misc.x * 60u) + 44u)], o[((_phx_ctl.misc.x * 60u) + 45u)], o[((_phx_ctl.misc.x * 60u) + 46u)], o[((_phx_ctl.misc.x * 60u) + 47u)]);
  _phx_o12 = uvec4(o[((_phx_ctl.misc.x * 60u) + 48u)], o[((_phx_ctl.misc.x * 60u) + 49u)], o[((_phx_ctl.misc.x * 60u) + 50u)], o[((_phx_ctl.misc.x * 60u) + 51u)]);
  _phx_o13 = uvec4(o[((_phx_ctl.misc.x * 60u) + 52u)], o[((_phx_ctl.misc.x * 60u) + 53u)], o[((_phx_ctl.misc.x * 60u) + 54u)], o[((_phx_ctl.misc.x * 60u) + 55u)]);
  _phx_o14 = uvec4(o[((_phx_ctl.misc.x * 60u) + 56u)], o[((_phx_ctl.misc.x * 60u) + 57u)], o[((_phx_ctl.misc.x * 60u) + 58u)], o[((_phx_ctl.misc.x * 60u) + 59u)]);
}
`,varyings:["_phx_o0","_phx_o1","_phx_o2","_phx_o3","_phx_o4","_phx_o5","_phx_o6","_phx_o7","_phx_o8","_phx_o9","_phx_o10","_phx_o11","_phx_o12","_phx_o13","_phx_o14"],workgroupSize:[8,8,1],roots:[{name:"wetNext",space:"storage",fixed:0,stride:4}],recordTexels:15,sliceTexels:15,slices:1,pcWord:0,countWord:1,requestAt:2,keysAt:5,valuesAt:43,init:[[0,[0]],[21,[0,0]],[23,[0,0,0,0]],[27,[0,0]],[29,[0]],[30,[0,0,0,0]],[34,[0]],[35,[0]],[36,[0,0]],[38,[0,0,0,0]],[42,[0]]],lengthWords:{},done:6,cuts:{},barriers:{},requests:{},uniforms:[{name:"_phx_size0",block:"_PhSize0",layout:{kind:"struct",size:16,fields:[{name:"s",offset:0,layout:{kind:"vector",size:4,type:"u32"}}]}},{name:"V",block:"View",layout:{kind:"struct",size:1376,fields:[{name:"viewProj",offset:0,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",offset:64,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",offset:128,layout:{kind:"vector",size:3,type:"f32"}},{name:"time",offset:140,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:144,layout:{kind:"vector",size:3,type:"f32"}},{name:"horizon",offset:156,layout:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",offset:160,layout:{kind:"vector",size:3,type:"f32"}},{name:"exposure",offset:172,layout:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",offset:176,layout:{kind:"vector",size:3,type:"f32"}},{name:"debug",offset:188,layout:{kind:"scalar",type:"f32"}},{name:"grid",offset:192,layout:{kind:"vector",size:2,type:"f32"}},{name:"screen",offset:200,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainGrid",offset:208,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainMesh",offset:216,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainSize",offset:224,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:228,layout:{kind:"scalar",type:"f32"}},{name:"setup",offset:232,layout:{kind:"scalar",type:"f32"}},{name:"swash",offset:236,layout:{kind:"scalar",type:"f32"}},{name:"swashPeriod",offset:240,layout:{kind:"scalar",type:"f32"}},{name:"surfWidth",offset:244,layout:{kind:"scalar",type:"f32"}},{name:"deanA",offset:248,layout:{kind:"scalar",type:"f32"}},{name:"filmRate",offset:252,layout:{kind:"scalar",type:"f32"}},{name:"dampRate",offset:256,layout:{kind:"scalar",type:"f32"}},{name:"waterOff",offset:260,layout:{kind:"scalar",type:"f32"}},{name:"shoalDepth",offset:264,layout:{kind:"scalar",type:"f32"}},{name:"hs",offset:268,layout:{kind:"scalar",type:"f32"}},{name:"fadeOff",offset:272,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:276,layout:{kind:"scalar",type:"f32"}},{name:"cascades",offset:288,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"shortWave",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"longWave",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"variance",offset:12,layout:{kind:"scalar",type:"f32"}}]}}},{name:"shoal",offset:336,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"breaking",offset:848,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"tile",offset:1360,layout:{kind:"vector",size:2,type:"f32"}}]}}],textures:[{name:"wetPrev",sampler:null,sample:"float"},{name:"terrainTex",sampler:null,sample:"float"}],storageTextures:[{name:"wetNext",format:"rgba16float",access:"write",texel:"float",size:"_phx_size0"}]},wetInit:{entry:"wetInit",layout:{width:2048,layerRows:2048},vertex:`#version 300 es
precision highp float;
precision highp int;
precision highp usampler2DArray;

struct Cascade {
  float length;
  float shortWave;
  float longWave;
  float variance;
};
const float TAU = 6.28318530717959;
const float GRAVITY = 9.81;
uint _phx_pc = 0u;
float _phv0_top = 0.0;
ivec2 _phv1_c = ivec2(0);
vec4 _phv2_v = vec4(0.0);
uint _phx_t0 = 0u;
uint[16] _phx_la = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint[16] _phx_lv = uint[16](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
uint _phx_ln = 0u;
uint _phx_wg = 0u;
layout(std140) uniform _PhSize0 {
  uvec4 s;
} _phx_size0;

layout(std140) uniform View {
  mat4 viewProj;
  mat4 invViewProj;
  vec3 camera;
  float time;
  vec3 sunDir;
  float horizon;
  vec3 sunIrradiance;
  float exposure;
  vec3 skyIrradiance;
  float debug;
  vec2 grid;
  vec2 screen;
  vec2 terrainGrid;
  vec2 terrainMesh;
  float terrainSize;
  float dt;
  float setup;
  float swash;
  float swashPeriod;
  float surfWidth;
  float deanA;
  float filmRate;
  float dampRate;
  float waterOff;
  float shoalDepth;
  float hs;
  float fadeOff;
  float windAngle;
  Cascade[3] cascades;
  float[32] shoal;
  float[32] breaking;
  vec2 tile;
} V;

layout(std140) uniform _PhCtl {
  uvec4 nwg;
  uvec4 misc;
  uvec4[4] lens;
} _phx_ctl;

uniform usampler2DArray _phx_rec;

uniform usampler2DArray _phx_inv;
uint _udiv(uint a, uint b) {
  return a / max(b, 1u);
}

uint _urem(uint a, uint b) {
  return a % max(b, 1u);
}

uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}

uvec2 _f2u(vec2 x) {
  return uvec2(_f2u(x.x), _f2u(x.y));
}
void _phStore(uint root, uint word, uint bits) {
  switch (root) {
    case 0u: {
      if ((word < (_phx_ctl.lens[0u].x * 4u))) {
        _phx_la[_phx_ln] = word;
        _phx_lv[_phx_ln] = bits;
        _phx_ln = (_phx_ln + 1u);
      }
      break;
    }
    default: {

    }
  }
}

void _phx_run(uvec3 gid) {
  for (int _phx_loop = 0; true; _phx_loop = (_phx_loop + 1)) {
    switch (_phx_pc) {
      case 0u: {
        _phv0_top = (V.setup + (0.5 * V.swash));
        _phv1_c = ivec2((gid.xy + _f2u(V.tile)));
        _phv2_v = vec4(_phv0_top, -10.0, 0.0, 0.0);
        if ((((_phv1_c.x >= 0) && (_phv1_c.x < int(_phx_size0.s.x))) && ((_phv1_c.y >= 0) && (_phv1_c.y < int(_phx_size0.s.y))))) {
          _phx_pc = 3u;
        } else {
          _phx_pc = 4u;
        }
        break;
      }
      case 1u: {
        _phx_pc = 6u;
        return;
      }
      case 2u: {
        _phx_pc = 1u;
        break;
      }
      case 3u: {
        _phx_t0 = ((uint(_phv1_c.y) * _phx_size0.s.x) + uint(_phv1_c.x));
        _phStore(0u, (_phx_t0 * 4u), floatBitsToUint(_phv2_v.x));
        _phStore(0u, ((_phx_t0 * 4u) + 1u), floatBitsToUint(_phv2_v.y));
        _phStore(0u, ((_phx_t0 * 4u) + 2u), floatBitsToUint(_phv2_v.z));
        _phStore(0u, ((_phx_t0 * 4u) + 3u), floatBitsToUint(_phv2_v.w));
        _phx_pc = 2u;
        break;
      }
      case 4u: {
        _phx_pc = 2u;
        break;
      }
      case 5u: {
        _phx_pc = 6u;
        return;
      }
      default: {
        return;
      }
    }
  }
}
flat out uvec4 _phx_o0;
flat out uvec4 _phx_o1;
flat out uvec4 _phx_o2;
flat out uvec4 _phx_o3;
flat out uvec4 _phx_o4;
flat out uvec4 _phx_o5;
flat out uvec4 _phx_o6;
flat out uvec4 _phx_o7;
flat out uvec4 _phx_o8;
flat out uvec4 _phx_o9;
flat out uvec4 _phx_o10;
flat out uvec4 _phx_o11;

void main() {
  uint vi = uint(gl_VertexID);
  uint[48] o = uint[48](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
  uint local = (vi - _phx_ctl.misc.z);
  if ((vi < _phx_ctl.misc.y)) {
    uint lidx = (vi % 64u);
    uint wl = (vi / 64u);
    uvec3 wid = uvec3(_urem(wl, _phx_ctl.nwg.x), _urem(_udiv(wl, _phx_ctl.nwg.x), _phx_ctl.nwg.y), _udiv(wl, (_phx_ctl.nwg.x * _phx_ctl.nwg.y)));
    uvec3 lid = uvec3((lidx % 8u), ((lidx / 8u) % 8u), (lidx / 64u));
    _phx_wg = wl;
    _phx_ln = 0u;
    if (((_phx_ctl.misc.w & 1u) != 0u)) {
      _phx_pc = 0u;
      _phv0_top = uintBitsToFloat(0u);
      _phv1_c = ivec2(0, 0);
      _phv2_v = vec4(uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u), uintBitsToFloat(0u));
      _phx_t0 = 0u;
    } else {
      uvec4 _phx_rt0 = texelFetch(_phx_rec, ivec3(ivec2(0, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt5 = texelFetch(_phx_rec, ivec3(ivec2(5, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt6 = texelFetch(_phx_rec, ivec3(ivec2(6, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      uvec4 _phx_rt7 = texelFetch(_phx_rec, ivec3(ivec2(7, int((local % 2048u))), int(int((local / 2048u)))), int(0));
      _phx_pc = _phx_rt0.x;
      _phv0_top = uintBitsToFloat(_phx_rt5.y);
      _phv1_c = ivec2(int(_phx_rt5.z), int(_phx_rt5.w));
      _phv2_v = vec4(uintBitsToFloat(_phx_rt6.x), uintBitsToFloat(_phx_rt6.y), uintBitsToFloat(_phx_rt6.z), uintBitsToFloat(_phx_rt6.w));
      _phx_t0 = _phx_rt7.x;
    }
    uvec4 _phx_iv = uvec4(1u, 0u, 0u, 0u);
    if (((_phx_ctl.misc.w & 2u) == 0u)) {
      _phx_iv = texelFetch(_phx_inv, ivec3(ivec2(int((vi % 2048u)), int(((vi / 2048u) % 2048u))), int(int(((vi / 2048u) / 2048u)))), int(0));
    }
    if ((_phx_iv.x != 0u)) {
      switch (_phx_pc) {
        default: {

        }
      }
      _phx_run(((wid * uvec3(8u, 8u, 1u)) + lid));
    }
    o[0u] = _phx_pc;
    o[21u] = floatBitsToUint(_phv0_top);
    o[22u] = uint(_phv1_c.x);
    o[23u] = uint(_phv1_c.y);
    o[24u] = floatBitsToUint(_phv2_v.x);
    o[25u] = floatBitsToUint(_phv2_v.y);
    o[26u] = floatBitsToUint(_phv2_v.z);
    o[27u] = floatBitsToUint(_phv2_v.w);
    o[28u] = _phx_t0;
    o[1u] = _phx_ln;
    o[5u] = _phx_la[0u];
    o[29u] = _phx_lv[0u];
    o[6u] = _phx_la[1u];
    o[30u] = _phx_lv[1u];
    o[7u] = _phx_la[2u];
    o[31u] = _phx_lv[2u];
    o[8u] = _phx_la[3u];
    o[32u] = _phx_lv[3u];
    o[9u] = _phx_la[4u];
    o[33u] = _phx_lv[4u];
    o[10u] = _phx_la[5u];
    o[34u] = _phx_lv[5u];
    o[11u] = _phx_la[6u];
    o[35u] = _phx_lv[6u];
    o[12u] = _phx_la[7u];
    o[36u] = _phx_lv[7u];
    o[13u] = _phx_la[8u];
    o[37u] = _phx_lv[8u];
    o[14u] = _phx_la[9u];
    o[38u] = _phx_lv[9u];
    o[15u] = _phx_la[10u];
    o[39u] = _phx_lv[10u];
    o[16u] = _phx_la[11u];
    o[40u] = _phx_lv[11u];
    o[17u] = _phx_la[12u];
    o[41u] = _phx_lv[12u];
    o[18u] = _phx_la[13u];
    o[42u] = _phx_lv[13u];
    o[19u] = _phx_la[14u];
    o[43u] = _phx_lv[14u];
    o[20u] = _phx_la[15u];
    o[44u] = _phx_lv[15u];
    switch (_phx_pc) {
      default: {

      }
    }
  }
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
  _phx_o0 = uvec4(o[(_phx_ctl.misc.x * 48u)], o[((_phx_ctl.misc.x * 48u) + 1u)], o[((_phx_ctl.misc.x * 48u) + 2u)], o[((_phx_ctl.misc.x * 48u) + 3u)]);
  _phx_o1 = uvec4(o[((_phx_ctl.misc.x * 48u) + 4u)], o[((_phx_ctl.misc.x * 48u) + 5u)], o[((_phx_ctl.misc.x * 48u) + 6u)], o[((_phx_ctl.misc.x * 48u) + 7u)]);
  _phx_o2 = uvec4(o[((_phx_ctl.misc.x * 48u) + 8u)], o[((_phx_ctl.misc.x * 48u) + 9u)], o[((_phx_ctl.misc.x * 48u) + 10u)], o[((_phx_ctl.misc.x * 48u) + 11u)]);
  _phx_o3 = uvec4(o[((_phx_ctl.misc.x * 48u) + 12u)], o[((_phx_ctl.misc.x * 48u) + 13u)], o[((_phx_ctl.misc.x * 48u) + 14u)], o[((_phx_ctl.misc.x * 48u) + 15u)]);
  _phx_o4 = uvec4(o[((_phx_ctl.misc.x * 48u) + 16u)], o[((_phx_ctl.misc.x * 48u) + 17u)], o[((_phx_ctl.misc.x * 48u) + 18u)], o[((_phx_ctl.misc.x * 48u) + 19u)]);
  _phx_o5 = uvec4(o[((_phx_ctl.misc.x * 48u) + 20u)], o[((_phx_ctl.misc.x * 48u) + 21u)], o[((_phx_ctl.misc.x * 48u) + 22u)], o[((_phx_ctl.misc.x * 48u) + 23u)]);
  _phx_o6 = uvec4(o[((_phx_ctl.misc.x * 48u) + 24u)], o[((_phx_ctl.misc.x * 48u) + 25u)], o[((_phx_ctl.misc.x * 48u) + 26u)], o[((_phx_ctl.misc.x * 48u) + 27u)]);
  _phx_o7 = uvec4(o[((_phx_ctl.misc.x * 48u) + 28u)], o[((_phx_ctl.misc.x * 48u) + 29u)], o[((_phx_ctl.misc.x * 48u) + 30u)], o[((_phx_ctl.misc.x * 48u) + 31u)]);
  _phx_o8 = uvec4(o[((_phx_ctl.misc.x * 48u) + 32u)], o[((_phx_ctl.misc.x * 48u) + 33u)], o[((_phx_ctl.misc.x * 48u) + 34u)], o[((_phx_ctl.misc.x * 48u) + 35u)]);
  _phx_o9 = uvec4(o[((_phx_ctl.misc.x * 48u) + 36u)], o[((_phx_ctl.misc.x * 48u) + 37u)], o[((_phx_ctl.misc.x * 48u) + 38u)], o[((_phx_ctl.misc.x * 48u) + 39u)]);
  _phx_o10 = uvec4(o[((_phx_ctl.misc.x * 48u) + 40u)], o[((_phx_ctl.misc.x * 48u) + 41u)], o[((_phx_ctl.misc.x * 48u) + 42u)], o[((_phx_ctl.misc.x * 48u) + 43u)]);
  _phx_o11 = uvec4(o[((_phx_ctl.misc.x * 48u) + 44u)], o[((_phx_ctl.misc.x * 48u) + 45u)], o[((_phx_ctl.misc.x * 48u) + 46u)], o[((_phx_ctl.misc.x * 48u) + 47u)]);
}
`,varyings:["_phx_o0","_phx_o1","_phx_o2","_phx_o3","_phx_o4","_phx_o5","_phx_o6","_phx_o7","_phx_o8","_phx_o9","_phx_o10","_phx_o11"],workgroupSize:[8,8,1],roots:[{name:"wetNext",space:"storage",fixed:0,stride:4}],recordTexels:12,sliceTexels:12,slices:1,pcWord:0,countWord:1,requestAt:2,keysAt:5,valuesAt:29,init:[[0,[0]],[21,[0]],[22,[0,0]],[24,[0,0,0,0]],[28,[0]]],lengthWords:{},done:6,cuts:{},barriers:{},requests:{},uniforms:[{name:"_phx_size0",block:"_PhSize0",layout:{kind:"struct",size:16,fields:[{name:"s",offset:0,layout:{kind:"vector",size:4,type:"u32"}}]}},{name:"V",block:"View",layout:{kind:"struct",size:1376,fields:[{name:"viewProj",offset:0,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"invViewProj",offset:64,layout:{kind:"matrix",columns:4,rows:4,columnStride:16}},{name:"camera",offset:128,layout:{kind:"vector",size:3,type:"f32"}},{name:"time",offset:140,layout:{kind:"scalar",type:"f32"}},{name:"sunDir",offset:144,layout:{kind:"vector",size:3,type:"f32"}},{name:"horizon",offset:156,layout:{kind:"scalar",type:"f32"}},{name:"sunIrradiance",offset:160,layout:{kind:"vector",size:3,type:"f32"}},{name:"exposure",offset:172,layout:{kind:"scalar",type:"f32"}},{name:"skyIrradiance",offset:176,layout:{kind:"vector",size:3,type:"f32"}},{name:"debug",offset:188,layout:{kind:"scalar",type:"f32"}},{name:"grid",offset:192,layout:{kind:"vector",size:2,type:"f32"}},{name:"screen",offset:200,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainGrid",offset:208,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainMesh",offset:216,layout:{kind:"vector",size:2,type:"f32"}},{name:"terrainSize",offset:224,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:228,layout:{kind:"scalar",type:"f32"}},{name:"setup",offset:232,layout:{kind:"scalar",type:"f32"}},{name:"swash",offset:236,layout:{kind:"scalar",type:"f32"}},{name:"swashPeriod",offset:240,layout:{kind:"scalar",type:"f32"}},{name:"surfWidth",offset:244,layout:{kind:"scalar",type:"f32"}},{name:"deanA",offset:248,layout:{kind:"scalar",type:"f32"}},{name:"filmRate",offset:252,layout:{kind:"scalar",type:"f32"}},{name:"dampRate",offset:256,layout:{kind:"scalar",type:"f32"}},{name:"waterOff",offset:260,layout:{kind:"scalar",type:"f32"}},{name:"shoalDepth",offset:264,layout:{kind:"scalar",type:"f32"}},{name:"hs",offset:268,layout:{kind:"scalar",type:"f32"}},{name:"fadeOff",offset:272,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:276,layout:{kind:"scalar",type:"f32"}},{name:"cascades",offset:288,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"shortWave",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"longWave",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"variance",offset:12,layout:{kind:"scalar",type:"f32"}}]}}},{name:"shoal",offset:336,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"breaking",offset:848,layout:{kind:"array",length:32,stride:16,element:{kind:"scalar",type:"f32"}}},{name:"tile",offset:1360,layout:{kind:"vector",size:2,type:"f32"}}]}}],storageTextures:[{name:"wetNext",format:"rgba16float",access:"write",texel:"float",size:"_phx_size0"}]}}}},rh={schema:4,compiler:"0.1.0",wgsl:`const N: u32 = 256u;
const HALF: u32 = 128u;
const PI: f32 = 3.14159265358979;
const GRAVITY: f32 = 9.81;
const CASCADES: u32 = 3u;

struct Cascade {
  length: f32,
  kLow: f32,
  kHigh: f32,
  choppy: f32,
}

struct Params {
  time: f32,
  dt: f32,
  wind: f32,
  windAngle: f32,
  fetch: f32,
  depth: f32,
  peakEnhancement: f32,
  foamThreshold: f32,
  foamGain: f32,
  activeDecay: f32,
  residualDecay: f32,
  foamSize: f32,
  single: vec4<f32>,
  @align(16) cascades: array<Cascade, 3>,
}

var<workgroup> tile: array<vec2<f32>, 256>;

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> h0: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> spec: array<vec2<f32>>;
@group(0) @binding(3) var disp: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var slope: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var foamPrev: texture_2d<f32>;
@group(0) @binding(6) var foamNext: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var dispIn: texture_2d_array<f32>;
@group(0) @binding(8) var slopeIn: texture_2d_array<f32>;
@group(0) @binding(9) var wrap: sampler;

fn cmul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(((a.x * b.x) - (a.y * b.y)), ((a.x * b.y) + (a.y * b.x)));
}

fn hash32(x: u32) -> u32 {
  let a = ((x ^ (x >> 16u)) * 2246822519u);
  let b = ((a ^ (a >> 13u)) * 3266489917u);
  return (b ^ (b >> 16u));
}

fn unit(h: u32) -> f32 {
  return ((f32((h >> 8u)) + 0.5) * 5.960464477539063e-8);
}

fn omegaOf(kl: f32) -> f32 {
  return sqrt(((GRAVITY * kl) * tanh(min((kl * P.depth), 20.0))));
}

fn wavevector(x: u32, y: u32, c: u32) -> vec2<f32> {
  let dk = ((2.0 * PI) / P.cascades[c].length);
  return vec2<f32>(((f32(x) - 128.0) * dk), ((f32(y) - 128.0) * dk));
}

fn h0At(x: u32, y: u32, c: u32) -> vec2<f32> {
  let seed = (((((c * N) + y) * N) + x) + 1u);
  let _i0_u1 = unit(hash32(seed));
  let _i0_u2 = unit(hash32((seed ^ 2654435769u)));
  let _i0_r = sqrt((-2.0 * log(_i0_u1)));
  let _cse0 = (2.0 * PI);
  let _lc0 = (_cse0 * _i0_u2);
  let _i0ret = vec2<f32>((_i0_r * cos(_lc0)), (_i0_r * sin(_lc0)));
  let _i4a0 = wavevector(x, y, c);
  var _i4ret: f32;
  let _i4_kl = length(_i4a0);
  let _i4_len = P.cascades[c].length;
  if ((((_i4_kl < P.cascades[c].kLow) || (_i4_kl >= P.cascades[c].kHigh)) || (_i4_kl < 0.00001))) {
    _i4ret = 0.0;
  } else {
    let _gv0 = omegaOf(_i4_kl);
    let _i4_u = P.wind;
    let _i4_alpha = (0.076 * pow(((_i4_u * _i4_u) / (P.fetch * GRAVITY)), 0.22));
    let _i4_wp = (22.0 * pow(((GRAVITY * GRAVITY) / (_i4_u * P.fetch)), 0.3333333333333333));
    let _i4_sigma = select(0.09, 0.07, (_gv0 <= _i4_wp));
    let _lc1 = (_gv0 - _i4_wp);
    let _i4_r = exp(((-(_lc1 * _lc1)) / ((((2.0 * _i4_sigma) * _i4_sigma) * _i4_wp) * _i4_wp)));
    let _gv1 = min((_i4_kl * P.depth), 20.0);
    let _gv2 = tanh(_gv1);
    let _lc2 = (2.0 * _gv1);
    let _gv3 = (_gv2 * _gv2);
    let _i4_ret = (_gv3 / (1.0 + (_lc2 / sinh(_lc2))));
    let _i4_s = ((((((_i4_alpha * GRAVITY) * GRAVITY) / pow(_gv0, 5.0)) * exp((-1.25 * pow((_i4_wp / _gv0), 4.0)))) * pow(P.peakEnhancement, _i4_r)) * _i4_ret);
    let _i4_a0 = (_gv0 / _i4_wp);
    let _i4_a1 = (atan2(_i4a0.y, _i4a0.x) - P.windAngle);
    let _i4_high = pow(10.0, (-0.4 + (0.8393 * exp((-0.567 * log((_i4_a0 * _i4_a0)))))));
    let _i4_beta = select(select(_i4_high, (2.28 * pow(_i4_a0, -1.3)), (_i4_a0 < 1.6)), (2.61 * pow(_i4_a0, 1.3)), (_i4_a0 < 0.95));
    let _i4_wrapped = (_i4_a1 - (_cse0 * floor(((_i4_a1 / _cse0) + 0.5))));
    let _i4_c = cosh(min((_i4_beta * abs(_i4_wrapped)), 30.0));
    let _i4_ret_ = (_i4_beta / (((2.0 * tanh((_i4_beta * PI))) * _i4_c) * _i4_c));
    let _i4_dk = (_cse0 / _i4_len);
    let _i4_ret__ = ((GRAVITY * (_gv2 + (_gv1 * (1.0 - _gv3)))) / (2.0 * _gv0));
    _i4ret = ((0.5 * sqrt(((_i4_s * _i4_ret_) * (_i4_ret__ / _i4_kl)))) * _i4_dk);
  }
  return (_i0ret * _i4ret);
}

@compute @workgroup_size(8, 8)
fn initSpectrum(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  let c = gid.z;
  let _cse0 = vec4<f32>(0.0, 0.0, 0.0, 0.0);
  var v: vec4<f32> = _cse0;
  if (((x > 0u) && (y > 0u))) {
    let a = h0At(x, y, c);
    let b = h0At((N - x), (N - y), c);
    v = vec4<f32>(a.x, a.y, b.x, (-b.y));
  }
  if ((P.single.w > 0.0)) {
    let hit = (((c == 0u) && (f32(x) == P.single.x)) && (f32(y) == P.single.y));
    v = select(_cse0, vec4<f32>(P.single.z, 0.0, 0.0, 0.0), hit);
  }
  h0[((((c * N) + y) * N) + x)] = v;
}

@compute @workgroup_size(8, 8)
fn evolve(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  let c = gid.z;
  let idx = ((((c * N) + y) * N) + x);
  let k = wavevector(x, y, c);
  let kl = max(length(k), 0.00001);
  let phase = ((-omegaOf(kl)) * P.time);
  let e = vec2<f32>(cos(phase), sin(phase));
  let seed = h0[idx];
  let hk = (cmul(seed.xy, e) + cmul(seed.zw, vec2<f32>(e.x, (-e.y))));
  let orbit = (1.0 / max(tanh(min((kl * P.depth), 20.0)), 0.05));
  let nx = ((k.x / kl) * orbit);
  let nz = ((k.y / kl) * orbit);
  let _gv0 = vec2<f32>((-hk.y), hk.x);
  let sDx = (_gv0 * (-nx));
  let sDz = (_gv0 * (-nz));
  let sSx = (_gv0 * k.x);
  let sSz = (_gv0 * k.y);
  let sDxx = (hk * (k.x * nx));
  let sDzz = (hk * (k.y * nz));
  let sDxz = (hk * (k.x * nz));
  let plane = (N * N);
  spec[((((c * 4u) * plane) + (y * N)) + x)] = (hk + vec2<f32>((-sDx.y), sDx.x));
  spec[(((((c * 4u) + 1u) * plane) + (y * N)) + x)] = (sDz + vec2<f32>((-sSx.y), sSx.x));
  spec[(((((c * 4u) + 2u) * plane) + (y * N)) + x)] = (sSz + vec2<f32>((-sDxx.y), sDxx.x));
  spec[(((((c * 4u) + 3u) * plane) + (y * N)) + x)] = (sDzz + vec2<f32>((-sDxz.y), sDxz.x));
}

fn fftLine(base: u32, stride: u32, t: u32) {
  tile[(reverseBits(t) >> 24u)] = spec[(base + (t * stride))];
  let _u1_i = (t + HALF);
  tile[(reverseBits(_u1_i) >> 24u)] = spec[(base + (_u1_i * stride))];
  workgroupBarrier();
  for (var s: u32 = 0u; (s < 8u); s = (s + 1u)) {
    let half = (1u << s);
    let pos = (t & (half - 1u));
    let i0 = (((t >> s) << (s + 1u)) + pos);
    let i1 = (i0 + half);
    let ang = ((PI * f32(pos)) / f32(half));
    let w = vec2<f32>(cos(ang), sin(ang));
    let a = tile[i0];
    let b = cmul(tile[i1], w);
    tile[i0] = (a + b);
    tile[i1] = (a - b);
    workgroupBarrier();
  }
  spec[(base + (t * stride))] = tile[t];
  let _u3_i_1 = (t + HALF);
  spec[(base + (_u3_i_1 * stride))] = tile[_u3_i_1];
}

@compute @workgroup_size(128)
fn fftRows(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  fftLine((((((wid.z * 4u) + wid.y) * N) + wid.x) * N), 1u, lid.x);
}

@compute @workgroup_size(128)
fn fftColumns(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  fftLine((((((wid.z * 4u) + wid.y) * N) * N) + wid.x), N, lid.x);
}

@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  let c = gid.z;
  let plane = (N * N);
  let at = ((y * N) + x);
  let f0 = spec[(((c * 4u) * plane) + at)];
  let f1 = spec[((((c * 4u) + 1u) * plane) + at)];
  let f2 = spec[((((c * 4u) + 2u) * plane) + at)];
  let f3 = spec[((((c * 4u) + 3u) * plane) + at)];
  let sgn = select(1.0, -1.0, (((x + y) & 1u) == 1u));
  let lam = (-P.cascades[c].choppy);
  let height = (f0.x * sgn);
  let dx = ((f0.y * sgn) * lam);
  let dz = ((f1.x * sgn) * lam);
  let sx = (f1.y * sgn);
  let sz = (f2.x * sgn);
  let dxx = ((f2.y * sgn) * lam);
  let dzz = ((f3.x * sgn) * lam);
  let dxz = ((f3.y * sgn) * lam);
  textureStore(disp, vec2<u32>(x, y), c, vec4<f32>(dx, height, dz, dxz));
  textureStore(slope, vec2<u32>(x, y), c, vec4<f32>(sx, sz, dxx, dzz));
}

@compute @workgroup_size(8, 8)
fn foam(@builtin(global_invocation_id) gid: vec3<u32>) {
  let at = vec2<u32>(gid.xy);
  let size = f32(textureDimensions(foamPrev).x);
  let label = (((vec2<f32>(f32(gid.x), f32(gid.y)) + 0.5) / size) * P.foamSize);
  var dxx: f32 = 0.0;
  var dzz: f32 = 0.0;
  var dxz: f32 = 0.0;
  for (var c: u32 = 0u; (c < 3u); c = (c + 1u)) {
    let uv = (label / P.cascades[c].length);
    let s = textureSampleLevel(slopeIn, wrap, uv, c, 0.0);
    dxx += s.z;
    dzz += s.w;
    dxz += textureSampleLevel(dispIn, wrap, uv, c, 0.0).w;
  }
  let jacobian = (((1.0 + dxx) * (1.0 + dzz)) - (dxz * dxz));
  let here = ((vec2<f32>(f32(gid.x), f32(gid.y)) + 0.5) / size);
  let h = (0.75 / size);
  let _lc0 = (-h);
  let spread = ((((textureSampleLevel(foamPrev, wrap, (here + vec2<f32>(h, h)), 0.0) + textureSampleLevel(foamPrev, wrap, (here + vec2<f32>(_lc0, h)), 0.0)) + textureSampleLevel(foamPrev, wrap, (here + vec2<f32>(h, _lc0)), 0.0)) + textureSampleLevel(foamPrev, wrap, (here + vec2<f32>(_lc0, _lc0)), 0.0)) * 0.25);
  let prev = mix(textureLoad(foamPrev, at, 0u), spread, 0.12);
  let breaking = clamp(((P.foamThreshold - jacobian) * P.foamGain), 0.0, 1.0);
  let active_ = max((prev.x * exp(((-P.dt) / P.activeDecay))), breaking);
  let residual = max((prev.y * exp(((-P.dt) / P.residualDecay))), breaking);
  textureStore(foamNext, at, vec4<f32>(active_, residual, jacobian, breaking));
}
`,bindings:[{name:"P",emitted:"P",emittedGlsl:"P",space:"uniform",group:0,binding:0,type:"struct:Params",resource:{resourceKind:"uniform-buffer",structName:"Params",structEmitted:"Params"},stages:["compute"],rule:"std140",layout:{kind:"struct",size:112,fields:[{name:"time",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"dt",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"wind",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"windAngle",offset:12,layout:{kind:"scalar",type:"f32"}},{name:"fetch",offset:16,layout:{kind:"scalar",type:"f32"}},{name:"depth",offset:20,layout:{kind:"scalar",type:"f32"}},{name:"peakEnhancement",offset:24,layout:{kind:"scalar",type:"f32"}},{name:"foamThreshold",offset:28,layout:{kind:"scalar",type:"f32"}},{name:"foamGain",offset:32,layout:{kind:"scalar",type:"f32"}},{name:"activeDecay",offset:36,layout:{kind:"scalar",type:"f32"}},{name:"residualDecay",offset:40,layout:{kind:"scalar",type:"f32"}},{name:"foamSize",offset:44,layout:{kind:"scalar",type:"f32"}},{name:"single",offset:48,layout:{kind:"vector",size:4,type:"f32"}},{name:"cascades",offset:64,layout:{kind:"array",length:3,stride:16,element:{kind:"struct",size:16,fields:[{name:"length",offset:0,layout:{kind:"scalar",type:"f32"}},{name:"kLow",offset:4,layout:{kind:"scalar",type:"f32"}},{name:"kHigh",offset:8,layout:{kind:"scalar",type:"f32"}},{name:"choppy",offset:12,layout:{kind:"scalar",type:"f32"}}]}}}]}},{name:"h0",emitted:"h0",emittedGlsl:"h0",space:"storage",group:0,binding:1,access:"read_write",type:"array<vec4<f32>>",resource:{resourceKind:"storage-buffer",glslDataTexture:"r32f"},stages:["compute"],rule:"std430",layout:{kind:"array",length:null,stride:16,element:{kind:"vector",size:4,type:"f32"}}},{name:"spec",emitted:"spec",emittedGlsl:"spec",space:"storage",group:0,binding:2,access:"read_write",type:"array<vec2<f32>>",resource:{resourceKind:"storage-buffer",glslDataTexture:"r32f"},stages:["compute"],rule:"std430",layout:{kind:"array",length:null,stride:8,element:{kind:"vector",size:2,type:"f32"}}},{name:"disp",emitted:"disp",emittedGlsl:"disp",space:"uniform",group:0,binding:3,type:"texture_storage_2d_array<rgba16float, write>",resource:{resourceKind:"storage-texture",textureDim:"2d-array",storageFormat:"rgba16float",storageAccess:"write-only"},stages:["compute"]},{name:"slope",emitted:"slope",emittedGlsl:"slope",space:"uniform",group:0,binding:4,type:"texture_storage_2d_array<rgba16float, write>",resource:{resourceKind:"storage-texture",textureDim:"2d-array",storageFormat:"rgba16float",storageAccess:"write-only"},stages:["compute"]},{name:"foamPrev",emitted:"foamPrev",emittedGlsl:"foamPrev",space:"uniform",group:0,binding:5,type:"texture_2d<f32>",resource:{resourceKind:"texture",textureDim:"2d",textureElem:"f32",sampleType:"float"},stages:["compute"]},{name:"foamNext",emitted:"foamNext",emittedGlsl:"foamNext",space:"uniform",group:0,binding:6,type:"texture_storage_2d<rgba16float, write>",resource:{resourceKind:"storage-texture",textureDim:"2d",storageFormat:"rgba16float",storageAccess:"write-only"},stages:["compute"]},{name:"dispIn",emitted:"dispIn",emittedGlsl:"dispIn",space:"uniform",group:0,binding:7,type:"texture_2d_array<f32>",resource:{resourceKind:"texture",textureDim:"2d-array",textureElem:"f32",sampleType:"float"},stages:["compute"]},{name:"slopeIn",emitted:"slopeIn",emittedGlsl:"slopeIn",space:"uniform",group:0,binding:8,type:"texture_2d_array<f32>",resource:{resourceKind:"texture",textureDim:"2d-array",textureElem:"f32",sampleType:"float"},stages:["compute"]},{name:"wrap",emitted:"wrap",space:"uniform",group:0,binding:9,type:"sampler",resource:{resourceKind:"sampler"},stages:["compute"]}],entries:[{name:"initSpectrum",emitted:"initSpectrum",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"P",writes:!1},{name:"h0",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sim.shade.ts",line:123}},{name:"evolve",emitted:"evolve",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"P",writes:!1},{name:"h0",writes:!1},{name:"spec",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sim.shade.ts",line:145}},{name:"fftRows",emitted:"fftRows",stage:"compute",workgroupSize:[128,1,1],inputs:[{name:"lid",emitted:"lid",type:"vec3<u32>",builtin:"local_invocation_id"},{name:"wid",emitted:"wid",type:"vec3<u32>",builtin:"workgroup_id"}],outputs:[],bindings:[{name:"spec",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sim.shade.ts",line:199}},{name:"fftColumns",emitted:"fftColumns",stage:"compute",workgroupSize:[128,1,1],inputs:[{name:"lid",emitted:"lid",type:"vec3<u32>",builtin:"local_invocation_id"},{name:"wid",emitted:"wid",type:"vec3<u32>",builtin:"workgroup_id"}],outputs:[],bindings:[{name:"spec",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sim.shade.ts",line:207}},{name:"resolve",emitted:"resolve",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"P",writes:!1},{name:"spec",writes:!1},{name:"disp",writes:!0},{name:"slope",writes:!0}],line:{file:"/home/user/typeshade/scratch/ocean/src/sim.shade.ts",line:215}},{name:"foam",emitted:"foam",stage:"compute",workgroupSize:[8,8,1],inputs:[{name:"gid",emitted:"gid",type:"vec3<u32>",builtin:"global_invocation_id"}],outputs:[],bindings:[{name:"P",writes:!1},{name:"foamPrev",writes:!1},{name:"foamNext",writes:!0},{name:"dispIn",writes:!1},{name:"slopeIn",writes:!1},{name:"wrap",writes:!1}],line:{file:"/home/user/typeshade/scratch/ocean/src/sim.shade.ts",line:240}}],structs:[{name:"Cascade",emitted:"Cascade",fields:[{name:"length",emitted:"length",type:"f32"},{name:"kLow",emitted:"kLow",type:"f32"},{name:"kHigh",emitted:"kHigh",type:"f32"},{name:"choppy",emitted:"choppy",type:"f32"}],uniform:{name:"Cascade",emitted:"Cascade",size:16,align:16,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"kLow",emitted:"kLow",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"kHigh",emitted:"kHigh",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"choppy",emitted:"choppy",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]},storage:{name:"Cascade",emitted:"Cascade",size:16,align:4,fields:[{name:"length",emitted:"length",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"kLow",emitted:"kLow",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"kHigh",emitted:"kHigh",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"choppy",emitted:"choppy",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}}]}},{name:"Params",emitted:"Params",fields:[{name:"time",emitted:"time",type:"f32"},{name:"dt",emitted:"dt",type:"f32"},{name:"wind",emitted:"wind",type:"f32"},{name:"windAngle",emitted:"windAngle",type:"f32"},{name:"fetch",emitted:"fetch",type:"f32"},{name:"depth",emitted:"depth",type:"f32"},{name:"peakEnhancement",emitted:"peakEnhancement",type:"f32"},{name:"foamThreshold",emitted:"foamThreshold",type:"f32"},{name:"foamGain",emitted:"foamGain",type:"f32"},{name:"activeDecay",emitted:"activeDecay",type:"f32"},{name:"residualDecay",emitted:"residualDecay",type:"f32"},{name:"foamSize",emitted:"foamSize",type:"f32"},{name:"single",emitted:"single",type:"vec4<f32>"},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>"}],uniform:{name:"Params",emitted:"Params",size:112,align:16,fields:[{name:"time",emitted:"time",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"wind",emitted:"wind",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fetch",emitted:"fetch",type:"f32",offset:16,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"depth",emitted:"depth",type:"f32",offset:20,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"peakEnhancement",emitted:"peakEnhancement",type:"f32",offset:24,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"foamThreshold",emitted:"foamThreshold",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"foamGain",emitted:"foamGain",type:"f32",offset:32,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"activeDecay",emitted:"activeDecay",type:"f32",offset:36,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"residualDecay",emitted:"residualDecay",type:"f32",offset:40,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"foamSize",emitted:"foamSize",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"single",emitted:"single",type:"vec4<f32>",offset:48,align:16,size:16,shape:{kind:"vector",type:"f32",size:4}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:64,align:16,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}}]},storage:{name:"Params",emitted:"Params",size:112,align:16,fields:[{name:"time",emitted:"time",type:"f32",offset:0,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"dt",emitted:"dt",type:"f32",offset:4,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"wind",emitted:"wind",type:"f32",offset:8,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"windAngle",emitted:"windAngle",type:"f32",offset:12,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"fetch",emitted:"fetch",type:"f32",offset:16,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"depth",emitted:"depth",type:"f32",offset:20,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"peakEnhancement",emitted:"peakEnhancement",type:"f32",offset:24,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"foamThreshold",emitted:"foamThreshold",type:"f32",offset:28,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"foamGain",emitted:"foamGain",type:"f32",offset:32,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"activeDecay",emitted:"activeDecay",type:"f32",offset:36,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"residualDecay",emitted:"residualDecay",type:"f32",offset:40,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"foamSize",emitted:"foamSize",type:"f32",offset:44,align:4,size:4,shape:{kind:"scalar",type:"f32"}},{name:"single",emitted:"single",type:"vec4<f32>",offset:48,align:16,size:16,shape:{kind:"vector",type:"f32",size:4}},{name:"cascades",emitted:"cascades",type:"array<struct:Cascade,3>",offset:64,align:4,size:48,shape:{kind:"array",element:{kind:"struct",name:"Cascade"},length:3,stride:16}}]}}],overrides:[],features:[],gl:{computes:{initSpectrum:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"},evolve:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"},fftRows:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"},fftColumns:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"},resolve:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"},foam:{none:"backend 'glsl-es300' cannot emit this module — missing capabilities: storageTexture"}}}},fr=[680,550,440],sh=1.33,ah=[.46543,.05746,.00885],oh=[.0505,.04111,.10963],ch=[.693,.64927,.67175],lh=t=>.00288*(500/t)**4.32,fh=.0183,uh=.924,ph=.33,dh=.55,Vc=[1.474,1.8504,1.91198];function hh(t,e){const n=t<2?.5*(Math.log10(t)-.3):0,i=fr.map(c=>.416*t**.766*(c/550)**n),r=fr.map(lh),s=fr.map((c,l)=>ah[l]+oh[l]*t**ch[l]),a=is(e).mss,o=Fa(e.wind);return{attenuation:s,index:sh,scattering:r.map((c,l)=>c+i[l]),particleG:uh,backscatter:r.map((c,l)=>.5*c+fh*i[l]),subgridSlope:Math.max(Fa(e.wind).total-a,.002),particleScattering:i,foamAlbedo:dh,white:Vc,reflectanceFactor:ph,upwindShare:o.upwind/(o.upwind+o.crosswind)}}function Fa(t){const e=t/.98;return{total:.003+.00512*e,upwind:.00316*e,crosswind:.003+.00192*e}}function Ia(t){return{rayleigh:[58e-7,136e-7,331e-7],rayleighHeight:8e3,ozone:[65e-11,188e-11,85e-12],mieHeight:1200,solar:Vc,mieScattering:4e-6,sunDir:t,mieExtinction:444e-8,mieG:.8,bottom:636e4,top:642e4,sunCosRadius:Math.cos(.004675),sunSolidAngle:Math.PI*.004675*.004675,observer:10,tile:[0,0]}}function Fr(t,e){let n=t*t/ad;for(let i=0;i<40;i++){const r=Ti(n,e)**2-t*t,s=2*Ti(n,e)*Ai(n,e);n=Math.max(n-r/s,1e-6)}return n}const _h=Math.SQRT2*.42,Da=32;function mh(t){const e=2*Math.PI*ns(t).peakFrequency,n=_c(t),i=Ai(Fr(e,t.depth),t.depth),r=[],s=[];for(let a=0;a<32;a++){const o=Math.max((a/31)**2*Da,.001),c=Math.min(Math.sqrt(i/Ai(Fr(e,o),o)),3),l=_h*o/n;r.push(a===0?0:Math.min(c,l)),s.push(Math.min(Math.max((c/l-.8)/.4,0),1))}return{shoal:r,breaking:s,shoalDepth:Da,hs:n,peakOmega:e}}function vh(t){const e=Fr(2*Math.PI*ns(t).peakFrequency,t.depth);return $i.map((n,i)=>{const r=Math.max(jn[i],2*Math.PI/n),s=jn[i+1];return{length:n,shortWave:2*Math.PI/s,longWave:2*Math.PI/(i===0?e:Math.sqrt(r*s)),variance:is(t,r,s).mss}})}const yh=(t,e)=>[t[0]-e[0],t[1]-e[1],t[2]-e[2]],Ba=(t,e)=>[t[1]*e[2]-t[2]*e[1],t[2]*e[0]-t[0]*e[2],t[0]*e[1]-t[1]*e[0]],Ra=t=>{const e=Math.hypot(t[0],t[1],t[2]);return[t[0]/e,t[1]/e,t[2]/e]};function gh(t,e,n,i){const r=1/Math.tan(t/2);return[r/e,0,0,0,0,r,0,0,0,0,i/(n-i),-1,0,0,i*n/(n-i),0]}function xh(t,e,n=[0,1,0]){const i=Ra(yh(t,e)),r=Ra(Ba(n,i)),s=Ba(i,r);return[r[0],s[0],i[0],0,r[1],s[1],i[1],0,r[2],s[2],i[2],0,-(r[0]*t[0]+r[1]*t[1]+r[2]*t[2]),-(s[0]*t[0]+s[1]*t[1]+s[2]*t[2]),-(i[0]*t[0]+i[1]*t[1]+i[2]*t[2]),1]}function wh(t,e){const n=new Array(16).fill(0);for(let i=0;i<4;i++)for(let r=0;r<4;r++)for(let s=0;s<4;s++)n[i*4+r]+=t[s*4+r]*e[i*4+s];return n}function bh(t){const e=new Array(16);e[0]=t[5]*t[10]*t[15]-t[5]*t[11]*t[14]-t[9]*t[6]*t[15]+t[9]*t[7]*t[14]+t[13]*t[6]*t[11]-t[13]*t[7]*t[10],e[4]=-t[4]*t[10]*t[15]+t[4]*t[11]*t[14]+t[8]*t[6]*t[15]-t[8]*t[7]*t[14]-t[12]*t[6]*t[11]+t[12]*t[7]*t[10],e[8]=t[4]*t[9]*t[15]-t[4]*t[11]*t[13]-t[8]*t[5]*t[15]+t[8]*t[7]*t[13]+t[12]*t[5]*t[11]-t[12]*t[7]*t[9],e[12]=-t[4]*t[9]*t[14]+t[4]*t[10]*t[13]+t[8]*t[5]*t[14]-t[8]*t[6]*t[13]-t[12]*t[5]*t[10]+t[12]*t[6]*t[9],e[1]=-t[1]*t[10]*t[15]+t[1]*t[11]*t[14]+t[9]*t[2]*t[15]-t[9]*t[3]*t[14]-t[13]*t[2]*t[11]+t[13]*t[3]*t[10],e[5]=t[0]*t[10]*t[15]-t[0]*t[11]*t[14]-t[8]*t[2]*t[15]+t[8]*t[3]*t[14]+t[12]*t[2]*t[11]-t[12]*t[3]*t[10],e[9]=-t[0]*t[9]*t[15]+t[0]*t[11]*t[13]+t[8]*t[1]*t[15]-t[8]*t[3]*t[13]-t[12]*t[1]*t[11]+t[12]*t[3]*t[9],e[13]=t[0]*t[9]*t[14]-t[0]*t[10]*t[13]-t[8]*t[1]*t[14]+t[8]*t[2]*t[13]+t[12]*t[1]*t[10]-t[12]*t[2]*t[9],e[2]=t[1]*t[6]*t[15]-t[1]*t[7]*t[14]-t[5]*t[2]*t[15]+t[5]*t[3]*t[14]+t[13]*t[2]*t[7]-t[13]*t[3]*t[6],e[6]=-t[0]*t[6]*t[15]+t[0]*t[7]*t[14]+t[4]*t[2]*t[15]-t[4]*t[3]*t[14]-t[12]*t[2]*t[7]+t[12]*t[3]*t[6],e[10]=t[0]*t[5]*t[15]-t[0]*t[7]*t[13]-t[4]*t[1]*t[15]+t[4]*t[3]*t[13]+t[12]*t[1]*t[7]-t[12]*t[3]*t[5],e[14]=-t[0]*t[5]*t[14]+t[0]*t[6]*t[13]+t[4]*t[1]*t[14]-t[4]*t[2]*t[13]-t[12]*t[1]*t[6]+t[12]*t[2]*t[5],e[3]=-t[1]*t[6]*t[11]+t[1]*t[7]*t[10]+t[5]*t[2]*t[11]-t[5]*t[3]*t[10]-t[9]*t[2]*t[7]+t[9]*t[3]*t[6],e[7]=t[0]*t[6]*t[11]-t[0]*t[7]*t[10]-t[4]*t[2]*t[11]+t[4]*t[3]*t[10]+t[8]*t[2]*t[7]-t[8]*t[3]*t[6],e[11]=-t[0]*t[5]*t[11]+t[0]*t[7]*t[9]+t[4]*t[1]*t[11]-t[4]*t[3]*t[9]-t[8]*t[1]*t[7]+t[8]*t[3]*t[5],e[15]=t[0]*t[5]*t[10]-t[0]*t[6]*t[9]-t[4]*t[1]*t[10]+t[4]*t[2]*t[9]+t[8]*t[1]*t[6]-t[8]*t[2]*t[5];const n=t[0]*e[0]+t[1]*e[4]+t[2]*e[8]+t[3]*e[12];return e.map(i=>i/n)}const ur=[320,180],pr=[384,384],kh=12e3,Pt=[256,128],li=64,Wa="rgba16float";async function zh(t,e,n,i,r,s){let a=i,o=r;const c=t.load(th),l=t.load(nh),f=t.load(ih),u=t.load(Jd),d=t.load(rh),p=[Wa,"r32float"],[m,x,S,v,T,w,F,E,B,me,J,j,he,ve,Se]=await Promise.all([u.compute("skyBake"),u.compute("sunProbe"),d.compute("initSpectrum"),d.compute("evolve"),d.compute("fftRows"),d.compute("fftColumns"),d.compute("resolve"),d.compute("foam"),f.compute("wetStep"),f.compute("wetInit"),l.compute("surfStep"),c.render({vertex:"skyVs",fragment:"skyFs",targets:p,depth:{format:"depth24plus",compare:"always",write:!1}}),c.render({vertex:"terrainVs",fragment:"terrainFs",targets:p,depth:{format:"depth24plus",compare:"less"}}),l.render({vertex:"screenVs",fragment:"blitFs",targets:[n],depth:{format:"depth24plus",compare:"always",write:!1}}),l.render({vertex:"vs",fragment:"fs",targets:[n],depth:{format:"depth24plus",compare:"less"}})]),Ce=t.texture({size:[ft,ft],format:"rgba16float",storage:!0});t.native.queue.writeTexture({texture:Ce.texture},s,{bytesPerRow:ft*8},[ft,ft]);const Ge=ir(Xt*lt*lt*4,"f32"),Fe=ir(Xt*4*lt*lt*2,"f32"),$e=()=>t.texture({size:[lt,lt,Xt],format:"rgba16float",storage:!0}),N=$e(),Te=$e(),Ie=[0,1].map(()=>t.texture({size:[ii,ii],format:"rgba16float",storage:!0})),De=t.sampler({filter:"linear",address:"repeat"});let je=0;const at=t.texture({size:Pt,format:"rgba16float",storage:!0}),kt=t.sampler({filter:"linear",address:"repeat"}),yt=t.sampler({filter:"linear",address:"repeat"}),qe=t.sampler({filter:"linear",address:"clamp"}),dt=ir(4,"f32"),Be=[0,1].map(()=>t.texture({size:[ft,ft],format:"rgba16float",storage:!0})),et=[0,1].map(()=>t.texture({size:[ft,ft],format:"rgba16float",storage:!0}));let Xe=0,tt=0;const Re=t.texture({size:[a,o],format:Wa}),O=t.texture({size:[a,o],format:"r32float"}),pe=t.texture({size:[a,o],format:"depth24plus"}),k=t.texture({size:[a,o],format:"depth24plus"}),Z={...ld,cell:Wn.cell},te=[ft/8,ft/8,1],Ae=z=>{let P="",L;return q=>{const ee=JSON.stringify(q);return ee!==P&&(P=ee,L=z(q)),L}},Pe=Ae(fd),le=Ae(vh),ne=Ae(([z,P])=>hh(z,P)),C=Ae(z=>{const{shoal:P,breaking:L,shoalDepth:q,hs:ee}=mh(z);return{shoal:P,breaking:L,shoalDepth:q,hs:ee}}),W=z=>[Math.cos(z.sunElevation)*Math.sin(z.sunAzimuth),Math.sin(z.sunElevation),Math.cos(z.sunElevation)*Math.cos(z.sunAzimuth)];let A={key:"",sun:[0,0,0],sky:[0,0,0]};async function b(z){const P=`${z.sunElevation},${z.sunAzimuth}`;if(A.key===P)return;const L=Ia(W(z));for(let fe=0;fe<Pt[1];fe+=li)for(let ae=0;ae<Pt[0];ae+=li){const we=t.frame();we.dispatch(m,{A:{...L,tile:[ae,fe]},skyOut:at},[li/8,li/8,1]),await we.submit()}const q=t.frame();q.dispatch(x,{A:L,sunOut:dt},[1,1,1]),await q.submit();const ee=await dt.read(),ke=await at.readFloats(),xe=[0,0,0];for(let fe=0;fe<Pt[1];fe++){const ae=fe/(Pt[1]-1),we=.5*Math.PI*ae*ae,ze=Math.sin(we)*Math.cos(we)*(Math.PI*ae/(Pt[1]-1))*(2*Math.PI/Pt[0])*(fe===0||fe===Pt[1]-1?.5:1);for(let Ve=0;Ve<Pt[0];Ve++)for(let h=0;h<3;h++)xe[h]+=ke[(fe*Pt[0]+Ve)*4+h]*ze}A={key:P,sun:L.solar.map((fe,ae)=>fe*ee[ae]),sky:xe}}function V(z,P,L,q,ee){const ke=[z.tx+Math.sin(z.azimuth)*Math.cos(z.elevation)*z.radius,z.height+Math.sin(z.elevation)*z.radius,z.tz+Math.cos(z.azimuth)*Math.cos(z.elevation)*z.radius],xe=[z.tx,z.height*.4,z.tz],fe=gh(z.fov,a/o,.5,kh),ae=wh(fe,xh(ke,xe)),we=[xe[0]-ke[0],xe[1]-ke[1],xe[2]-ke[2]],ze=Math.asin(we[1]/Math.hypot(...we)),Ve=Math.tan(-ze)/Math.tan(z.fov/2);return{viewProj:ae,invViewProj:bh(ae),camera:ke,time:q,sunDir:W(P),horizon:Math.min(1,Ve+.02),sunIrradiance:A.sun,exposure:P.exposure,skyIrradiance:A.sky,debug:0,grid:ur,screen:[a,o],terrainGrid:[ft,ft],terrainMesh:pr,terrainSize:ft*Wn.cell,dt:ee,...Pe(L),waterOff:0,fadeOff:0,windAngle:L.windAngle,cascades:le(L),...C(L),tile:[0,0]}}const K={azimuth:0,elevation:.3,radius:10,height:1,tx:0,tz:0,fov:.9};function se(z,P,L,q){const ee=wa(P,L,q);z.dispatch(v,{P:ee,h0:Ge,spec:Fe},[lt/8,lt/8,Xt]),z.dispatch(T,{spec:Fe},[lt,4,Xt]),z.dispatch(w,{spec:Fe},[lt,4,Xt]),z.dispatch(F,{P:ee,spec:Fe,disp:N,slope:Te},[lt/8,lt/8,Xt]),z.dispatch(E,{P:ee,dispIn:N,slopeIn:Te,wrap:De,foamPrev:Ie[je],foamNext:Ie[1-je]},[ii/8,ii/8,1]),je=1-je}function de(z,P){z.dispatch(J,{V:P,terrainTex:Ce,smp:yt,disp:N,slope:Te,surfPrev:et[tt],surfNext:et[1-tt]},te),tt=1-tt,z.dispatch(B,{V:P,terrainTex:Ce,wetPrev:Be[Xe],wetNext:Be[1-Xe]},te),Xe=1-Xe}return{resize(z,P){a=z,o=P;for(const L of[Re,O,pe,k])L.resize(a,o)},async bake(z){const P=t.frame();P.dispatch(S,{P:wa(z,0,0),h0:Ge},[lt/8,lt/8,Xt]),await P.submit()},setLight:b,async warm(z,P,L,q,ee){await b(P);const ke=V(K,P,z,0,q),xe=t.frame();xe.dispatch(me,{V:ke,wetNext:Be[Xe]},te),await xe.submit();const fe=Math.max(1,Math.round(L/q));let ae=0;for(let we=0;we<fe;we++){ae+=q;const ze=t.frame();se(ze,z,ae,q),de(ze,V(K,P,z,ae,q)),await ze.submit(),ee(we+1,fe)}return ae},frame(z,P,L,q,ee,ke){const xe=V(z,P,L,q,ee),fe=Ia(W(P)),ae=ne([P.chlorophyll,L]),we={V:xe,A:fe,O:ae,skyTex:at,skySmp:kt,terrainTex:Ce,clampSmp:qe,smp:yt},ze=t.frame();return se(ze,L,q,ee),ke&&de(ze,xe),ze.pass({color:[{target:Re,clear:[0,0,0,1]},{target:O,clear:[1,0,0,0]}],depth:{target:pe,clear:1}},Ve=>{Ve.draw(j,{V:xe,A:fe,skyTex:at,skySmp:kt},{count:3}),Ve.draw(he,{...we,M:Z,wetTex:Be[Xe],slope:Te},{count:pr[0]*pr[1]*6})}),ze.pass({color:[{target:e,clear:[0,0,0,1]}],depth:{target:k,clear:1}},Ve=>{Ve.draw(ve,{V:xe,O:ae,sceneColor:Re},{count:3}),Ve.draw(Se,{...we,disp:N,slope:Te,foam:Ie[je],M:Z,wetTex:Be[Xe],surfHist:et[tt],sceneColor:Re,sceneDepth:O},{count:ur[0]*ur[1]*6})}),ze}}}const Sh={tx:-484.54,tz:404.84,azimuth:.9727,elevation:.02,radius:20,height:3,fov:.9},dr={tx:-900,tz:-900,azimuth:4.114,elevation:.05,radius:20,height:3,fov:.9},hr={A:{wind:12,sunElevation:.5,sunAzimuth:2.9,cam:Sh,shore:!0},B:{wind:12,sunElevation:.5,sunAzimuth:2.9,cam:dr,shore:!1},C:{wind:18,sunElevation:1,sunAzimuth:2.9,cam:dr,shore:!1},D:{wind:8,sunElevation:.08,sunAzimuth:-2.169,cam:{...dr,elevation:0,height:2},shore:!1}},Oe=t=>document.getElementById(t),vn=new URLSearchParams(location.search),$h=1e3/60;function Fi(t){const e=Oe("notice");e.hidden=!1,e.textContent=t,Oe("stage").classList.add("is-failed")}function Th(t){Oe("stage").classList.add("is-fallback"),Oe("fallback-reason").textContent=t,console.warn(t)}const Ah=matchMedia("(pointer: coarse)").matches||innerWidth<600;let Cn=Ah?.5:.75;vn.has("scale")&&(Cn=Number(vn.get("scale")));async function Eh(){if(!("gpu"in navigator))throw Object.assign(new Error("navigator.gpu is missing"),{fallback:!0});if(!await navigator.gpu.requestAdapter())throw Object.assign(new Error("no WebGPU adapter"),{fallback:!0});const e=Oe("sea"),n=e.getContext("webgpu");if(!n)throw Object.assign(new Error("no WebGPU canvas context"),{fallback:!0});Oe("status").textContent="Starting the GPU";let i;try{i=await rd({prefer:["webgpu"]})}catch(O){throw Object.assign(new Error(`WebGPU device request failed: ${O.message}`),{fallback:!0})}const r=i.native,s=r.adapterInfo,a=s?[s.vendor,s.architecture,s.device||s.description].filter(Boolean).join(" "):"";r.addEventListener("uncapturederror",O=>console.error(`WebGPU: ${O.error.message}`)),r.lost.then(O=>console.error(`WebGPU device lost at ${performance.now().toFixed(0)}: ${O.reason} ${O.message}`));const o=navigator.gpu.getPreferredCanvasFormat();n.configure({device:r,format:o,alphaMode:"opaque"});const c=()=>{const O=e.getBoundingClientRect(),pe=Math.max(64,Math.round(O.width*devicePixelRatio*Cn)),k=Math.max(64,Math.round(O.height*devicePixelRatio*Cn));return[pe,k]};let[l,f]=c();e.width=l,e.height=f,Oe("status").textContent="Loading the sea floor";const u=await fetch("terrain.txt");if(!u.ok)throw new Error(`terrain.txt: HTTP ${u.status}`);const d=new Uint16Array(Uint8Array.from(atob(await u.text()),O=>O.charCodeAt(0)).buffer),p=await zh(i,n,o,l,f,d);let m={...sd},x={sunElevation:.5,sunAzimuth:2.9,exposure:4,chlorophyll:.2},S={...hr.A.cam},v=!0,T=0,w=!1;const F=O=>{const pe=hr[O];m={...m,wind:pe.wind},x={...x,sunElevation:pe.sunElevation,sunAzimuth:pe.sunAzimuth},S={...pe.cam},v=pe.shore,Oe("wind").value=String(pe.wind),Oe("sun").value=String(pe.sunElevation),j(),document.querySelectorAll("[data-scene]").forEach(k=>k.setAttribute("aria-pressed",String(k.dataset.scene===O))),B(!0)};let E=0;async function B(O){if(w){J=J||O,me=!0;return}w=!0;try{O&&await p.bake(m),await p.setLight(x)}finally{w=!1}if(me){const pe=J;me=!1,J=!1,B(pe)}}let me=!1,J=!1;const j=()=>{Oe("wind-out").textContent=`${m.wind.toFixed(0)} m/s`,Oe("sun-out").textContent=`${(x.sunElevation*180/Math.PI).toFixed(0)}°`};document.querySelectorAll("[data-scene]").forEach(O=>O.addEventListener("click",()=>F(O.dataset.scene))),Oe("wind").addEventListener("input",O=>{m={...m,wind:Number(O.target.value)},j(),clearTimeout(E),E=window.setTimeout(()=>{B(!0)},150)});let he=0;Oe("sun").addEventListener("input",O=>{x={...x,sunElevation:Math.round(Number(O.target.value)*50)/50},j(),clearTimeout(he),he=window.setTimeout(()=>{B(!1)},80)});let ve=matchMedia("(prefers-reduced-motion: reduce)").matches;const Se=Oe("pause"),Ce=()=>{Se.textContent=ve?"Play":"Pause",Se.setAttribute("aria-pressed",String(ve))};Se.addEventListener("click",()=>{ve=!ve,Ce()}),Ce();let Ge=!1;const Fe=Oe("cycle");Fe.addEventListener("click",()=>{Ge=!Ge,Fe.setAttribute("aria-pressed",String(Ge))}),document.querySelectorAll("[data-scale]").forEach(O=>O.addEventListener("click",()=>{Cn=Number(O.dataset.scale),N()}));const $e=()=>document.querySelectorAll("[data-scale]").forEach(O=>O.setAttribute("aria-pressed",String(Number(O.dataset.scale)===Cn))),N=()=>{const[O,pe]=c();if(O===l&&pe===f)return $e();l=O,f=pe,e.width=l,e.height=f,n.configure({device:r,format:o,alphaMode:"opaque"}),p.resize(l,f),$e(),Te.length=0},Te=[];new ResizeObserver(()=>N()).observe(e);let Ie=!1,De=0,je=0;e.addEventListener("pointerdown",O=>{Ie=!0,De=O.clientX,je=O.clientY,e.setPointerCapture(O.pointerId),Oe("stage").classList.add("has-moved")});const at=()=>Ie=!1;e.addEventListener("pointerup",at),e.addEventListener("pointercancel",at),e.addEventListener("pointermove",O=>{Ie&&(S.azimuth-=(O.clientX-De)*.006,O.pointerType!=="touch"&&(S.elevation=Math.max(-.02,Math.min(.9,S.elevation+(O.clientY-je)*.004))),De=O.clientX,je=O.clientY)}),e.addEventListener("wheel",O=>{O.preventDefault(),S.radius=Math.max(8,Math.min(60,S.radius*(1+O.deltaY*.001)))},{passive:!1}),Oe("status").textContent="Warming up the shore";const kt=Number(vn.get("warm")??10);T=await p.warm(m,x,kt,.25,(O,pe)=>{Oe("status").textContent=`Warming up the shore ${O} of ${pe}`}),F(hr[vn.get("scene")??""]?vn.get("scene"):"A"),vn.has("more")&&(Oe("more").open=!0),await B(!0),Oe("stage").classList.add("is-ready"),Oe("status").textContent="";let yt=!0;new IntersectionObserver(O=>{yt=O.some(pe=>pe.isIntersecting)}).observe(Oe("stage"));const qe=[];let dt=performance.now(),Be=0,et=!1,Xe=0;const tt=O=>{const pe=[...O].sort((k,Z)=>k-Z);return pe[Math.floor(pe.length/2)]??0};window.__demo={get frames(){return Xe},get gpuTimes(){return qe},size:()=>[l,f]};const Re=O=>{if(requestAnimationFrame(Re),document.hidden||!yt||et||w||O-dt<$h-1)return;const pe=Math.min(.05,(O-dt)/1e3);if(dt=O,Ge){const Z=O/1e3/40%1,te=Math.round((-.05+1.35*Math.sin(Math.PI*Z))*50)/50;if(te!==x.sunElevation){x={...x,sunElevation:te},Oe("sun").value=String(te),j(),B(!1);return}}ve||(T+=pe),et=!0;const k=performance.now();p.frame(S,x,m,T,ve?0:pe,v&&!ve).submit().then(()=>{qe.push(performance.now()-k),qe.length>90&&qe.shift(),Xe++,et=!1},Z=>{et=!1,console.error(Z.stack??String(Z)),Fi(`The GPU stopped drawing: ${Z.message}`)}),O-Be>500&&qe.length>0&&(Be=O,Oe("readout").textContent=`GPU ${tt(qe).toFixed(1)} ms · ${l}×${f} · ${a||"adapter name not exposed"}`)};$e(),requestAnimationFrame(Re)}Eh().catch(t=>{t.fallback?Th(t.message):Fi(`This page hit an error: ${t.message}`)});addEventListener("error",t=>Fi(`This page hit an error: ${t.message}`));addEventListener("unhandledrejection",t=>Fi(`This page hit an error: ${t.reason?.message??t.reason}`));export{Vh as $,Ph as A,xs as B,Fo as C,wl as D,ws as E,Cr as F,Ei as G,Qn as H,Fh as I,Ih as J,Ft as K,bs as L,vt as M,ri as N,si as O,Hh as P,ra as Q,Ur as R,ia as S,sn as T,Uh as U,Qa as V,Nh as W,Ci as X,Ju as Y,aa as Z,wr as _,Mh as a,Lp as a0,Sa as a1,Gp as a2,Gf as a3,Yp as a4,Qe as a5,qf as a6,Wf as a7,nu as a8,nf as a9,rf as aa,sf as ab,ru as ac,au as ad,_u as ae,af,Un as ag,Ke as ah,Bh as ai,mn as aj,vo as ak,wi as al,mf as am,iu as an,ti as ao,tu as ap,Dh as aq,Fs as ar,mo as as,Ql as at,$p as au,qh as av,Wr as aw,Fc as ax,Kf as ay,Jr as b,Yu as c,re as d,Va as e,Lh as f,Gh as g,Rh as h,zu as i,Nl as j,jh as k,Qo as l,Hn as m,hn as n,Go as o,po as p,ro as q,pt as r,Zt as s,Yh as t,Ch as u,gl as v,gi as w,mi as x,Wh as y,lo as z};
