const abc=require('./abcjs-basic-min.js'),db=require(require('path').resolve(process.argv[2])).settings;
let out={};
for(let id of JSON.parse(require('fs').readFileSync(0,'utf8'))){
 try{
 const s=db[id],unit=evalMeter(s.meter),t=abc.parseOnly('X:1\nM:'+s.meter+'\nL:1/8\nK:'+s.mode+'\n'+s.abc.replace(/\{[^}]*\}/g,''))[0]
 const notes=t.setUpAudio().tracks[0].filter(n=>n.cmd=='note');
 let pickup=Math.round(t.getPickupLength()*8); let first=0; for(let el of t.lines.flatMap(l=>l.staff?.[0]?.voices?.[0]||[])){if(el.el_type==='bar'&&first>0)break;if(el.el_type==='note')first+=el.duration*8*(el.startTriplet?el.tripletMultiplier:1)} if(!pickup&&Math.round(first)<unit)pickup=Math.round(first);
 let grid=[];
 for(let i=pickup+.5;i<8*(notes.at(-1).start+notes.at(-1).duration)+.001;i++){
 let n=notes.find(x=>8*x.start<=i+.0001 && 8*(x.start+x.duration)>i+.0001)
 grid.push(n?.pitch??(grid.at(-1)||62))
 }
 out[id]={unit,pickup,grid,meter:s.meter,dance:s.dance}
 } catch(e){console.error(id,e.message)}
}
function evalMeter(m){const [a,b]=m.split('/').map(Number);return Math.round(8*a/b)||8}
console.log(JSON.stringify(out))
