import {readFileSync} from 'node:fs'
const a=JSON.parse(readFileSync(process.argv[2])),b=JSON.parse(readFileSync(process.argv[3]))
const st=(r)=>r.refused?'refused':r.crash?'crash':Object.keys(r).some(k=>/O[02]$/.test(k))?'wrong':'right'
const m={};a.rows.forEach((r,i)=>{const k=st(r)+' -> '+st(b.rows[i]);(m[k]??=[]).push(r.id)});for(const k in m)console.log(k,m[k].length,m[k].slice(0,5).join())
const l={};for(const r of a.rows)for(const k of Object.keys(r))if(/O[02]$/.test(k))l[k]=(l[k]??0)+1;console.log('main failures by check',l)
