const abc=require('./abcjs-basic-min.js'),db=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8')).settings;
let out={};
for(const id of JSON.parse(require('fs').readFileSync(0,'utf8'))){
 try{
 const s=db[id],[a,b]=s.meter.split('/').map(Number),unit=Math.round(8*a/b)||8
 const t=abc.parseOnly('X:1\nM:'+s.meter+'\nL:1/8\nK:'+s.mode+'\n'+s.abc.replace(/\{[^}]*\}/g,''))[0]
 t.setUpAudio()
 const plain=abc.parseOnly('X:1\nM:'+s.meter+'\nL:1/8\nK:'+s.mode+'\n'+s.abc.replace(/\{[^}]*\}/g,'').replace(/:/g,'|').replace(/([|\]])[12]/g,'$1 '))[0]
 plain.setUpAudio()
 const backup=new Map(plain.lines.flatMap(l=>l.staff?.[0]?.voices?.[0]||[]).filter(n=>n.midiPitches?.length).map(n=>[n.startChar,n.midiPitches[0]]))
 let parts=[],bars=[],bar=[],skip=false
 function end(){
 if(!bars.length)return
 if(bars.length>=4){
 let n=bars.length<7?4:8
 for(let j=0;j<bars.length;j+=n){
 let v=bars.slice(j,j+n)
 if(v.length>=n-1){while(v.length<n)v.push(v.at(-1));parts.push(v.flat())}
 }}
 bars=[]
 }
 for(const e of [...t.lines.flatMap(l=>l.staff?.[0]?.voices?.[0]||[]),{el_type:'bar',type:'bar_right_repeat'}]){
 if(e.el_type==='note'&&!skip&&!e.midiPitches?.length&&backup.has(e.startChar))e.midiPitches=[backup.get(e.startChar)]
 if(e.el_type==='note'&&!skip)bar.push([e.midiPitches?.[0]?.pitch??bar.at(-1)?.[0]??62,8*(e.midiPitches?.[0]?.duration??e.duration)])
 if(e.el_type!=='bar')continue
 if(bar.length){
 let len=bar.reduce((v,n)=>v+n[1],0)
 if(bars.length||len>=.78*unit){
 let seq=[]
 for(let k=0;k<unit;k++){
 let x=k+.5
 seq.push((bar.find(([p,d])=>(x-=d)<1e-5)||bar.at(-1))[0])
 }
 bars.push(seq)
 }
 bar=[]
 }
 if(e.type!=='bar_thin' && bars.length>=4)end()
 if(e.type!=='bar_thin'||e.endEnding)skip=false
 if(e.startEnding)skip=String(e.startEnding).startsWith('2')
 }
 if(parts.length)out[id]={unit,parts,meter:s.meter,dance:s.dance}
 } catch(e){console.error(id,e.message)}
}
console.log(JSON.stringify(out))
