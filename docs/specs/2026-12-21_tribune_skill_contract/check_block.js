const fs=require('fs');const src=fs.readFileSync('gas/Publish.js','utf8');
eval(src.slice(src.indexOf('// BEGIN NAMES'),src.indexOf('// END NAMES')));
const d=JSON.parse(fs.readFileSync('data.json','utf8'));const names=d.pickem.map(p=>p.name);const idx=nameIndex(names,d.apodos);
function csv(t){const R=[];let r=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c=='"'&&t[i+1]=='"'){f+='"';i++}else if(c=='"')q=false;else f+=c}else if(c=='"')q=true;else if(c==','){r.push(f);f=''}else if(c=='\n'||c=='\r'){if(c=='\r'&&t[i+1]=='\n')i++;r.push(f);f='';if(r.some(x=>x))R.push(r);r=[]}else f+=c}r.push(f);if(r.some(x=>x))R.push(r);return R}
const rows=csv(fs.readFileSync(process.argv[2],'utf8')).slice(1);const last=(process.argv[3]||'Steel Man').split('|'),prot=['Andrea’s Picks','Juan1768'];
const F=[];const ADS=['SE VENDE','SE RENTA','SE BUSCA','SE REGALA','SE TRASPASA','Q.E.P.D.'];const SEC=['Portada','Columna','Clasificado','Dato','Edición','Firma'];
const sent=s=>s.split(/(?<=[.!?])\s+/).filter(Boolean);
if(new Set(rows.map(r=>r[0])).size!==1)F.push('BLOCK semana mixed');
rows.forEach((r,i)=>{const [w,s,p,t,x,o]=r;if(r.length!==6)F.push(`BLOCK row ${i+1} has ${r.length} fields`);if(!SEC.includes(s))F.push('BLOCK seccion '+s);
 if(p)p.split(',').map(z=>z.trim()).forEach(z=>{if(z!=='Todos'&&!names.includes(z))F.push(`BLOCK row ${i+1} Para not a call sign: ${z}`)});
 if(s==='Clasificado'&&!p)F.push(`BLOCK row ${i+1} clasificado no Para`);
 if(s==='Clasificado'&&!ADS.includes(t))F.push(`WARN row ${i+1} ad type ${t}`);
 if(s==='Portada'){if(t.length>45)F.push(`BLOCK row ${i+1} headline ${t.length}`);if(x.length>90)F.push(`BLOCK row ${i+1} deck ${x.length}`)}
 [t,x].forEach(z=>sent(z).forEach(q=>{if(q.length>80)F.push(`BLOCK row ${i+1} sentence ${q.length}: ${q}`)}));
 if(/[—;]/.test(t+x))F.push(`BLOCK row ${i+1} em dash or semicolon`);
 if(/\b(raya|rayas)\b/i.test(x))F.push(`WARN row ${i+1} raya`);
 if(/\b\d+\.5\b|[+-]\d/.test(x))F.push(`WARN row ${i+1} spread-like`);});
function who(r){const s=new Set();if(r[2])r[2].split(',').map(z=>z.trim()).filter(z=>z&&z!=='Todos').forEach(z=>s.add(z));[r[3],r[4]].forEach(z=>mentions(idx,z).forEach(m=>s.add(m.name)));return s}
const report={};
for(const opt of ['A','B','C']){
 const set=rows.filter(r=>(r[1]==='Portada'&&r[5]==='')||(r[1]!=='Portada'&&(r[5]===''||r[5]===opt)));
 const col=set.filter(r=>r[1]==='Columna');const words=col.reduce((a,r)=>a+r[4].trim().split(/\s+/).length,0);
 const per={};set.forEach(r=>who(r).forEach(n=>per[n]=(per[n]||0)+1));
 const lastRows=last.reduce((a,n)=>a+(per[n]||0),0);
 const colFig=col.map(r=>r[4]).join(' ').replace(new RegExp(names.map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g'),'').match(/\d+/g)||[];
 const bad=[];if(col.length<5||col.length>6)bad.push('paragraphs '+col.length);col.forEach((r,j)=>{if(sent(r[4]).length>3)bad.push(`p${j+1} ${sent(r[4]).length} sentences`)});
 if(words<150||words>180)bad.push('words '+words);if(!set.some(r=>r[1]==='Firma'))bad.push('no firma');
 Object.entries(per).forEach(([n,k])=>{if(k>2)bad.push(`${n} in ${k} rows`)});if(lastRows>1)bad.push('last place rows '+lastRows);
 set.forEach(r=>{const w=who(r);if(prot.some(p=>w.has(p)))report['protectedRows_'+opt]=(report['protectedRows_'+opt]||[]).concat([r[4].slice(0,50)])});
 const ads=set.filter(r=>r[1]==='Clasificado').length;if(ads<4||ads>6)bad.push('clasificados '+ads);
 report[opt]={paragraphs:col.length,words,distinct:Object.keys(per).length,maxRows:Math.max(...Object.values(per)),lastRows,columnaFigures:colFig.length,blocking:bad,per};}
console.log(F.length?F.join('\n'):'row checks: none');console.log(JSON.stringify(report,null,1));
