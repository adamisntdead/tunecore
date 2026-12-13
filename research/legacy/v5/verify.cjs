let abc=require('./abcjs-basic-min.js'),n=0;
for(let r of JSON.parse(require('fs').readFileSync(process.argv[2]))){
 for(let [key,ev] of [['abc','events'],['ref','revents']]){
 let t=abc.parseOnly(r[key])[0],notes=t.setUpAudio().tracks[0].filter(x=>x.cmd=='note');
 if(t.warnings || notes.length!=r[ev].length||notes.some((x,i)=>x.pitch!=r[ev][i][2]||Math.round(x.duration*8)!=r[ev][i][1]))console.log(r.name,t.warnings,notes.length,r[ev].length);else n++
 }}
console.log(n)
