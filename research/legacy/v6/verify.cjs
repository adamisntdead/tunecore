const abc=require('./abcjs-basic-min.js'),fs=require('fs'),p=process.argv[2];let ok=0
for(let f of fs.readdirSync(p).filter(x=>x.endsWith('.abc'))){
let r=abc.parseOnly(fs.readFileSync(p+'/'+f,'utf8'))[0];if(r.warnings?.length) console.log(f,r.warnings.slice(0,1));else if(r.setUpAudio().tracks[0].length>5)ok++
}
console.log(ok,'scores parsed')
