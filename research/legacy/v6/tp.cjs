const vm=require('vm'),fs=require('fs'),cp=require('child_process');
const app=process.argv[2]+'/app/';
const read=f=>fs.readFileSync(app+f,'utf8');
let src=read('lib/dsp.js/dsp.js')+'\nArray.prototype.last=function(){return this[this.length-1]};\n';
src+=read('scripts/utils/TranscriberUtils.es6lib').replace('export default TranscriberUtils;','')+'\nconst Utils={transcriber:TranscriberUtils,createEnum:n=>Object.fromEntries(n.map((s,i)=>[s,i+1]))};\n';
for(let f of ['PitchSpeller','PitchDetector','FuzzyHistogram','Transcriber'])src+=read('scripts/transcription/'+f+'.es6lib').replace(/^import .*$/gm,'').replace('export default class','class')+'\n';
let ctx=vm.createContext({console:{log:()=>{}},Float32Array,Float64Array,Int32Array,Uint32Array});
vm.runInContext(src+'this.tp=new Transcriber({sampleTime:10,blankTime:0,inputSampleRate:22050})',ctx);
for(let f of process.argv.slice(3)){
 let buf=cp.execFileSync('ffmpeg',['-v','error','-i',f,'-ar','22050','-ac','1','-f','f32le','-'],{maxBuffer:5e7});
 let x=new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4);
 for(let i=0;i+220500<=x.length;i+=220500)console.log(JSON.stringify([require('path').basename(f),i/22050,ctx.tp.transcribe(x.slice(i,i+220500))]))
}
