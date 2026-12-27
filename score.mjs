/** Sheet music: engraving, playback and editing of ABC text. The source text is always the document. */
import {esc,clock,icon} from './ui.mjs'
import {play,blip,unlock} from './synth.mjs'

let loading
/** The engraver is half a megabyte, so it loads once, on first use. A failed load can be retried. */
export const engraver=()=>loading??=new Promise((ok,no)=>{
 if(!document.querySelector('link[href*="score.css"]')){const l=document.createElement('link');l.rel='stylesheet';l.href=new URL('./score.css',import.meta.url);document.head.append(l)}
 if(globalThis.ABCJS)return ok(globalThis.ABCJS)
 const s=document.createElement('script');s.src=new URL('./abcjs-basic-min.js',import.meta.url)
 s.onload=()=>globalThis.ABCJS?ok(globalThis.ABCJS):no(Error('engraver'))
 s.onerror=()=>{s.remove();no(Error('engraver'))}
 document.head.append(s)
}).catch(e=>{loading=null;throw e})

/* Keys */
const letters='CDEFGAB',natural=[0,2,4,5,7,9,11],fifthsOf='FCGDAEB',mod=(a,b)=>((a%b)+b)%b
const modes=[['','major',0,'maj ion'],['dor','dorian',-2,''],['m','minor',-3,'min aeo'],['mix','mixolydian',-1,''],['phr','phrygian',-4,''],['lyd','lydian',1,''],['loc','locrian',-5,'']]
const alters={'^^':2,'^':1,'=':0,'_':-1,'__':-2},sign={2:'^^',1:'^',0:'=',[-1]:'_',[-2]:'__'}
/** Read `Edorian`, `Dmaj`, `F#m` or the text of a K: field. */
export function key(text){
 const src=String(text??'').trim(),m=src.match(/^([A-G])([#b]?)\s*([A-Za-z]*)(.*)$/),pipes=/^H[Pp]/.test(src)
 let word=(m?.[3]||'').toLowerCase().slice(0,3),mode=modes.find(x=>x[0]===word||(' '+x[3]+' ').includes(' '+word+' ')&&word||x[1].slice(0,3)===word)
 const extra=m?(mode?'':m[3])+m[4]:src
 mode??=modes[0]
 const sig=[0,0,0,0,0,0,0],fifths=pipes?2:m?fifthsOf.indexOf(m[1])-1+(m[2]==='#'?7:m[2]?-7:0)+mode[2]:0
 for(let i=0;i<Math.abs(fifths);i++)sig[letters.indexOf(fifthsOf[fifths>0?i%7:6-i%7])]+=Math.sign(fifths)
 if(m)for(const [,a,n] of extra.matchAll(/(\^\^?|__?|=)([A-Ga-g])(?![a-z=])/g))sig[letters.indexOf(n.toUpperCase())]=alters[a]
 const root=m?letters.indexOf(m[1]):0,tone=natural[root]+(m?.[2]==='#'?1:m?.[2]?-1:0)
 return {root,acc:m?.[2]||'',mode,fifths,sig,extra,none:!m,tone,pc:mod(tone,12)}
}
export const keyText=k=>k.none?'none':letters[k.root]+k.acc+k.mode[0]
/** As the engine and the catalogue write it, such as Edorian. */
export const keyWord=k=>k.none?'none':letters[k.root]+k.acc+k.mode[1]
const pretty=t=>t.replace('#','♯').replace(/^([A-G])b/,'$1♭')
const brief=k=>k.none?'No key':pretty(letters[k.root]+k.acc)+' '+k.mode[1].slice(0,3)
export const keyName=k=>k.none?'No key':pretty(letters[k.root]+k.acc)+' '+k.mode[1]
const tonics=['C','C#','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B']
/** The key `semis` away, in its simplest spelling. */
export function movedKey(k,semis){
 if(k.none)return k
 const pc=mod(k.pc+semis,12)
 return tonics.concat('G#','D#','Gb').map(t=>key(t+k.mode[0])).filter(x=>x.pc===pc).sort((a,b)=>Math.abs(a.fifths)-Math.abs(b.fifths)||b.fifths-a.fifths)[0]
}

/* Text */
// abcjs reads a lower-case letter and colon as a note before a repeat, apart from these fields.
const field=/^[A-Zmrsw]:/
const lexer=/(%[^\n]*)|"([^"\n]*)"|(![^!\n]*!|\+[a-z.()<>]+\+)|\[([A-Za-z]):([^\]\n]*)\]|(\{[^}\n]*\})|(\[(?=[^\d\]|:\n"])[^\]|:\n"]*\])([\d/]*)|((?:\^\^?|__?|=)?[A-Ga-g][,']*)([\d/]*)|([zxZX])([\d/]*)|([|\]:]+(?:\[?[1-9])?|\[[1-9|])/g
const pitchAt=/(\^\^?|__?|=)?([A-Ga-g])([,']*)/g
let lexed=['',[]]
/** Every token of the music with offsets: n(ote), r(est), c(hord), g(race), b(ar), s(ymbol), i(nline field), f(ield line). */
export function tokens(abc){
 if(lexed[0]===abc)return lexed[1]
 const list=[]
 let at=0,head=true
 for(const line of abc.split('\n')){
  if(field.test(line)||/^%/.test(line)){
   if(line[0]!=='%')list.push({k:'f',s:at,e:at+line.length,name:line[0],text:line.slice(2),head})
   if(/^K:/.test(line))head=false
  }else if(!head)for(const m of line.matchAll(lexer)){
   const s=at+m.index,t={s,e:s+m[0].length}
   if(m[9])Object.assign(t,{k:'n',pitch:m[9],len:m[10]})
   else if(m[11])Object.assign(t,{k:'r',pitch:m[11],len:m[12]})
   else if(m[7])Object.assign(t,{k:'c',pitch:m[7],len:m[8]})
   else if(m[6])Object.assign(t,{k:'g',pitch:m[6]})
   else if(m[13])t.k='b'
   else if(m[2]!=null)Object.assign(t,{k:'s',text:m[2]})
   else if(m[4])Object.assign(t,{k:'i',name:m[4],text:m[5]})
   else continue
   list.push(t)
  }
  at+=line.length+1
 }
 lexed=[abc,list];return list
}
const sounding=t=>t.k==='n'||t.k==='c'||t.k==='r'
const first=(list,p)=>{let a=0,b=list.length;while(a<b){const m=a+b>>1;p(list[m])?b=m:a=m+1}return a}
export function tokensIn(abc,s,e){
 const list=tokens(abc),out=[]
 for(let i=first(list,t=>t.e>s||t.e===s&&s===e);i<list.length&&(list[i].s<e||list[i].s===s&&s===e);i++)if(sounding(list[i]))out.push(list[i])
 return out
}
/** '3/2', '/', '//' or '' as [numerator, denominator]. */
export function length(text){const m=/^(\d*)(\/*)(\d*)/.exec(text||'');return [+(m[1]||1),m[2]?+(m[3]||2)*2**(m[2].length-1):1]}
const gcd=(a,b)=>b?gcd(b,a%b):a
const lengthText=(n,d)=>{const g=gcd(n,d);n/=g;d/=g;return (n===1?'':n)+(d===1?'':d===2?'/':'/'+d)}
export function header(abc,name){return tokens(abc).find(t=>t.k==='f'&&t.head&&t.name===name)}
/** The title as people read it. In ABC a percent sign needs a backslash. */
const titled=abc=>(header(abc,'T')?.text||'').replace(/\\%/g,'%').trim()
const metreOf=abc=>{const m=header(abc,'M')?.text.trim();return m==='C'?'4/4':m==='C|'?'2/2':m||'4/4'}
function unitOf(abc){
 const m=header(abc,'L')?.text.match(/(\d+)\s*\/\s*(\d+)/)
 if(m)return [+m[1],+m[2]]
 const [a,b]=metreOf(abc).split('/').map(Number)
 return a/b<.75?[1,16]:[1,8]
}
/** Edits that insert, replace or remove a header field. */
function setField(abc,name,value){
 const f=header(abc,name)
 if(f)return value==null?[[f.s,f.e-f.s+1,'']]:[[f.s+2,f.e-f.s-2,value]]
 if(value==null)return []
 const k=header(abc,'K'),list=tokens(abc).filter(t=>t.k==='f'&&t.head)
 if(name==='K'){const at=list.at(-1)?.e;return at==null?[[0,0,'X:1\nK:'+value+'\n']]:[[at,0,'\nK:'+value]]}
 const x=list.find(t=>t.name==='X'),at=name==='T'&&x?x.e+1:k?.s??0
 return [[Math.min(at,abc.length),0,(at>abc.length?'\n':'')+name+':'+value+'\n']]
}

/** Diatonic position, with middle C at 0, and back. */
const posOf=(ch,marks='')=>{const up=ch.toUpperCase();let o=ch===up?0:1;for(const x of marks)o+=x===','?-1:1;return letters.indexOf(up)+7*o}
const posText=p=>{const l=letters[mod(p,7)],o=Math.floor(p/7);return o>0?l.toLowerCase()+"'".repeat(o-1):l+','.repeat(-o)}
/** Edits that rewrite pitches. `semis` moves the sound. `to` replaces the first key; with semis 0 every note keeps its sound. */
export function rekey(abc,{semis=0,to}={}){
 const edits=[],heard=new Map(),written=new Map()
 let from=key('C'),into=from,shift=0,started=false,tied=false
 const swap=(t,at,len)=>{
  if(started&&!semis&&!t.head)return false
  from=key(t.text);into=!started&&to?key(to):movedKey(from,semis);started=true
  if(from.none){into=from}
  else{
   const name=keyText(into)
   shift=semis?into.root-from.root+7*Math.round((semis-into.tone+from.tone)/12):0
   if(name!==keyText(from)){const clef=from.extra.match(/\s*(?:clef|octave|middle|stafflines)=\S+/g)?.join('')||'';edits.push([at,len,name+clef])}
  }
  heard.clear();written.clear();return true
 }
 const note=(all,acc,ch,marks)=>{
  const pos=posOf(ch,marks),i=mod(pos,7)
  const alt=acc?alters[acc]:heard.get(pos)??from.sig[i]
  if(acc)heard.set(pos,alt)
  const midi=60+12*Math.floor(pos/7)+natural[i]+alt+semis
  let best,cost=99
  for(const p of [pos+shift,pos+shift-1,pos+shift+1]){
   const l=mod(p,7),a=midi-60-12*Math.floor(p/7)-natural[l],c=(a===into.sig[l]?0:Math.abs(a)<2?1:6)+(p===pos+shift?0:.5)
   if(c<cost&&Math.abs(a)<3){cost=c;best=[p,l,a]}
  }
  if(!best)return all
  const [p,l,a]=best
  let clash=false;for(let q=l-28;q<=l+35;q+=7)if(q!==p&&written.has(q)&&written.get(q)!==a)clash=true
  const mark=a!==(written.get(p)??into.sig[l])||clash?sign[a]:''
  if(mark)written.set(p,tied?NaN:a)
  return mark+posText(p)
 }
 for(const t of tokens(abc)){
  if((t.k==='f'||t.k==='i')&&t.name==='K'){const at=t.k==='f'?t.s+2:t.s+3;if(!swap(t,at,t.text.length))break}
  else if(t.k==='b'){heard.clear();written.clear()}
  else if(t.k==='n'||t.k==='c'||t.k==='g'){
   const s=t.pitch.replace(/![^!]*!/g,x=>'\0'.repeat(x.length)).replace(pitchAt,note)
   let next=s
   if(s.includes('\0')){const keep=t.pitch.match(/![^!]*!/g);let j=0;next=s.replace(/\0+/g,()=>keep[j++]??'')}
   if(next!==t.pitch)edits.push([t.s,t.pitch.length,next])
   if(t.k!=='g')tied=abc[t.e]==='-'
  }else if(t.k==='s'&&semis){
   const m=t.text.match(/^([A-G])([#b]?)((?:m|min|maj|dim|aug|sus|add|M|\+|[\d#b()°])*)(?:\/([A-G])([#b]?))?$/)
   if(m){
    const name=(l,a)=>{const r=mod(letters.indexOf(l)+shift,7),x=mod(natural[letters.indexOf(l)]+(a==='#'?1:a?-1:0)+semis-natural[r]+6,12)-6;return letters[r]+(Math.abs(x)<2?x>0?'#':x?'b':'':null)}
    let r=name(m[1],m[2]),b=m[4]&&name(m[4],m[5])
    if(/null/.test(r+b)){const pcs=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'],p=(l,a)=>pcs[mod(natural[letters.indexOf(l)]+(a==='#'?1:a?-1:0)+semis,12)];r=p(m[1],m[2]);b=b&&p(m[4],m[5])}
    edits.push([t.s+1,t.text.length,r+m[3]+(b?'/'+b:'')])
   }
  }
 }
 return edits
}

/* Notes map. Rows of [char start, char end, frame start, frame end, midi, unsure] in one Int32Array. */
const W=6
export const packNotes=rows=>{const a=new Int32Array((rows?.length||0)*W);rows?.forEach((r,i)=>{for(let j=0;j<W;j++)a[i*W+j]=r[j]||0});return a}
/** Rows that still belong to a written note. */
export function unpackNotes(a){const out=[];for(let i=0;i<a.length;i+=W)if(a[i+1]>a[i])out.push([...a.subarray(i,i+W)]);return out}
/** One edit [at, removed, inserted] that turns `a` into `b`. `caret` is where typing stopped, to place repeated letters. */
export function diff(a,b,caret){
 if(a===b)return []
 let s=0,e=0
 const least=Math.min(a.length,b.length),most=caret==null?least:Math.min(least,Math.max(0,b.length>a.length?caret-(b.length-a.length):caret))
 while(s<most&&a.charCodeAt(s)===b.charCodeAt(s))s++
 while(e<least-s&&a.charCodeAt(a.length-1-e)===b.charCodeAt(b.length-1-e))e++
 return [[s,a.length-e-s,b.slice(s,b.length-e)]]
}
/** Apply sorted edits. Times stay with untouched notes; a rewritten region shares its time out among its new notes. */
export function splice(abc,rows,edits){
 let text='',from=0
 const starts=[]
 for(const [at,del,ins] of edits){text+=abc.slice(from,at);starts.push(text.length);text+=ins;from=at+del}
 text+=abc.slice(from)
 const n=rows.length/W,out=new Int32Array(rows.length),extra=[]
 let i=0,j=0
 const shifted=j=>j?starts[j-1]+edits[j-1][2].length-edits[j-1][0]-edits[j-1][1]:0
 const put=(k,s,e)=>{out[k*W]=s;out[k*W+1]=e;for(let q=2;q<W;q++)out[k*W+q]=rows[k*W+q]}
 const point=(p,end)=>{
  const lo=first(edits,x=>x[0]+x[1]>p||end&&x[0]+x[1]===p&&!x[1])
  const x=edits[lo]
  if(x&&p>x[0])return starts[lo]+(end?0:x[2].length)
  return p+shifted(lo)
 }
 while(i<n){
  const s=rows[i*W],e=rows[i*W+1]
  while(j<edits.length&&(edits[j][0]+edits[j][1]<s||edits[j][0]+edits[j][1]===s&&(edits[j][1]||e>s)))j++
  const x=edits[j]
  if(x&&s>=x[0]&&e<=x[0]+x[1]&&(x[1]||e===s)){
   let last=i+1
   while(last<n&&rows[last*W]>=x[0]&&rows[last*W+1]<=x[0]+x[1])last++
   const a=starts[j],b=a+x[2].length,made=x[2]?tokensIn(text,a,b).filter(t=>t.k!=='r'):[]
   if(!made.length||made.length===last-i)for(let k=i;k<last;k++){const t=made[k-i];put(k,t?Math.max(a,t.s):a,t?Math.min(b,t.e):a)}
   else{
    const t0=rows[i*W+2],t1=Math.max(t0,rows[last*W-W+3]),lens=made.map(t=>{const [p,q]=length(t.len);return p/q}),sum=lens.reduce((v,x)=>v+x,0)
    let run=0
    made.forEach((t,k)=>{
     const old=Math.min(last-1,i+Math.floor(k*(last-i)/made.length)),row=[Math.max(a,t.s),Math.min(b,t.e),Math.round(t0+(t1-t0)*run/sum),Math.round(t0+(t1-t0)*(run+=lens[k])/sum),rows[old*W+4]]
     if(k<last-i)out.set(row,(i+k)*W);else extra.push(row)
    })
    for(let k=i+made.length;k<last;k++)out[k*W]=-1
   }
   i=last;continue
  }
  put(i,point(s,false),point(e,true));i++
 }
 if(!extra.length&&!out.some((v,k)=>k%W===0&&v<0))return {text,rows:out}
 const list=extra;for(let k=0;k<n;k++)if(out[k*W]>=0)list.push([...out.subarray(k*W,k*W+W)])
 return {text,rows:packNotes(list.sort((a,b)=>a[0]-b[0]||a[2]-b[2]))}
}

/* Engraving. The text is cut into parts of a few lines; each is drawn when it nears the screen and dropped when far away. */
const quiet=/^(?:[TCOSNGHRABDFZrWQ]:|%%(?!score|staves|propagate))/
/** Blank lines would end the tune, so join them to the line before. Same length, so offsets hold. */
const solid=abc=>abc.replace(/\r\n/g,' \n').replace(/\r/g,'\n').replace(/\n(?=[ \t]*\n)/g,' ')
function cut(abc,limit=28){
 const text=solid(abc),lines=text.split('\n'),shared=[],parts=[]
 let at=0,i=0,k,m='4/4',l,part
 for(;i<lines.length;i++){
  const line=lines[i]
  if(/^K:/.test(line)){k=line.slice(2);at+=line.length+1;i++;break}
  if(/^M:/.test(line))m=line.slice(2)
  else if(/^L:/.test(line))l=line.slice(2)
  else if(/^U:|^%%(?:score|staves|propagate)/.test(line))shared.push(line)
  at+=line.length+1
 }
 if(k==null)return []
 l??=(([a,b])=>a/b<.75?'1/16':'1/8')((/^\s*\d+\/\d+/.test(m)?m:'4/4').split('/').map(Number))
 if(/^(?:V|w):|\[V:/m.test(text)||/\bperc|tablature/.test(k)){
  const blank=text.split('\n').map(x=>quiet.test(x)?'% '+x.slice(2):x).join('\n')
  return [{at:0,head:'',text:blank,whole:true,last:true,key:blank}]
 }
 const close=()=>{if(part&&part.text.trim()){part.key=part.head+'\0'+part.text;parts.push(part)}part=null}
 for(let bars=0;i<lines.length;i++){
  const line=quiet.test(lines[i])?'% '+lines[i].slice(2):lines[i]
  if(/^X:/.test(line))break
  if(!part){part={at,text:'',lead:!parts.length,head:'X:1\n'+shared.map(x=>x+'\n').join('')+'L:'+l+'\nM:'+(parts.length?'none':m)+'\nK:'+k+'\n'};bars=0}
  part.text+=line+'\n'
  const f=field.exec(line)
  if(f){if(line[0]==='K')k=line.slice(2);if(line[0]==='M')m=line.slice(2);if(line[0]==='L')l=line.slice(2)}
  else{
   for(const [,n,v] of line.matchAll(/\[([KML]):([^\]]*)\]/g))n==='K'?k=v:n==='M'?m=v:l=v
   bars+=(line.match(/\|+/g)||[]).length
   if(bars>=limit&&(bars>=limit*1.6||/[|:][|\]:]\s*$/.test(line)))close()
  }
  at+=line.length+1
 }
 close()
 if(parts.length)parts.at(-1).last=true
 return parts
}
const fonts='%%gchordfont DM 14\n%%annotationfont DM 13\n%%partsfont DM 15\n%%tripletfont DM 12\n%%repeatfont DM 13\n%%vocalfont DM 14\n%%wordsfont DM 14\n%%graceslurs 0\n%%staffsep 46\n%%sysstaffsep 46\n%%musicspace 0\n'
const voices=tune=>tune.lines.filter(l=>l.staff).map(l=>l.staff.map(s=>s.voices.flat()))
/** Choose line ends: fill the width, prefer the ends of phrases, and never shrink the music. */
function wrap(bars,room){
 const n=bars.length,cost=[0],prev=[]
 for(let j=1;j<=n;j++){
  cost[j]=Infinity
  let w=0,inside=0
  for(let i=j-1;i>=0;i--){
   w+=bars[i].w
   const width=room-(i?0:bars.meter),r=w*1.5/width,b=bars[j-1]
   if(w*1.16>width&&i<j-1)break
   if(i<j-1&&bars[i].end)inside+=.22
   let c=cost[i]+.07+inside+(r>1?1.4:j===n?.25:1)*(1-r)**2+((j-i)%2&&j-i>1?.04:0)
   if(j<n)c-=b.end?.3:b.line?.18:b.volta?-.08:0
   if(c<cost[j]){cost[j]=c;prev[j]=i}
  }
 }
 const out=[];for(let j=n;j>0;j=prev[j])if(j<n)out.unshift(bars[j-1])
 return out
}
function measure(A,part,params){
 const flat=part.text.split('\n').map((l,i,all)=>{
  if(field.test(l)||l[0]==='%')return l+'\n'
  const c=l.search(/(?<!\\)%/);if(c>=0)l=l.slice(0,c)+' '.repeat(l.length-c)
  const next=all[i+1]
  return l.replace(/\\\s*$/,x=>' '.repeat(x.length))+(next===undefined?'':!next||field.test(next)||next[0]==='%'?'\n':' ')
 }).join('')
 const src=part.head+fonts+flat,off=part.head.length+fonts.length
 const tune=A.parseOnly(src)[0],{sections=[]}=A.tuneMetrics(src,params)[0]||{}
 const widths=sections.flatMap(s=>s.measureWidths),groups=voices(tune).map(st=>st[0].filter(e=>e.el_type==='bar')),bars=groups.flat()
 part.flat=flat;part.warnings=tune.warnings
 part.groups=null
 if(bars.length!==widths.length)return
 let i=0
 part.left=Math.max(40,sections[0]?.left||0)
 part.groups=groups.map(g=>g.map(b=>{
  const s=b.startChar-off,e=b.endChar-off
  return {s,e,w:widths[i++],line:/^[ \t\\]*\n/.test(part.text.slice(e)),volta:!!b.startEnding,end:!b.startEnding&&/right_repeat|dbl_repeat|thin_thick|thin_thin/.test(b.type)}
 }))
}
/** Places to break a bar that is wider than the page: gaps between beams, outside tuplets, as even as they come. */
function splits(text,from,to,n){
 const gaps=[],out=[],bare=text.slice(from,to).replace(/"[^"]*"|![^!]*!|\{[^}]*\}|\[[^\]]*\]/g,x=>'~'.repeat(x.length))
 if(/&|\\/.test(bare))return out
 for(const m of bare.matchAll(/[A-Ga-gz\d,'/]( +)(?=[^\s|:\]&])/g)){const t=/\((\d)[^(]*$/.exec(bare.slice(0,m.index+1));if(!t||(t[0].match(/[A-Ga-gz]/g)||[]).length>=+t[1])gaps.push(from+m.index+1+m[1].length)}
 for(let i=1;i<n;i++){const want=from+(to-from)*i/n,p=gaps.reduce((v,x)=>Math.abs(x-want)<Math.abs(v-want)?x:v,Infinity);if(p<Infinity&&!out.includes(p))out.push(p)}
 return out.sort((a,b)=>a-b)
}
/** The text to draw at this width, with a map back to source offsets. */
function layout(part,room){
 let out='',from=0
 const map=[]
 const copy=to=>{map.push([out.length,from]);out+=part.flat.slice(from,to);from=to}
 const put=(s,skip=0)=>{map.push([out.length,from,true]);out+=s;from+=skip}
 part.groups?.forEach((g,gi)=>{
  g.meter=!gi&&part.lead?28:0
  const full=room-part.left+(part.lead?28:0),ends=new Set(wrap(g,full))
  for(const b of g){
   if(b.w>full*1.3)for(const p of splits(part.flat,from,b.s,Math.ceil(b.w/full))){copy(p);put('\n')}
   if(!ends.has(b))continue
   const t=part.flat.slice(b.s,b.e),v=b.volta&&t.match(/^(.*?)(\[?)[1-9]/)
   if(v){copy(b.s+v[1].length);put(v[2]?'\n':'\n[')}
   else if(/^\s*:+[|\]]*:+\s*$/.test(t)){copy(b.s);put(':|\n|:',b.e-b.s)}
   else if(/:\s*$/.test(t)&&!/^\s*:/.test(t)){copy(b.s);put(/[|\]]\s*$/.test(out)?'\n':'|\n')}
   else{copy(b.e);put('\n')}
  }
 })
 copy(part.flat.length)
 return {out,src:p=>{let i=first(map,x=>x[0]>p)-1;const m=map[Math.max(0,i)],next=map[i+1];return m[2]?m[1]:Math.min(next?.[1]??Infinity,m[1]+p-m[0])}}
}
/** Draw one part into `el` and list its notes and bars with offsets into the part. */
function draw(A,part,el,width,more){
 const pad=6,params={staffwidth:width-2*pad,paddingleft:pad,paddingright:pad,paddingtop:0,paddingbottom:0,add_classes:true,ariaLabel:'',...more}
 let tune,off,src
 if(!part.whole&&!('groups' in part))measure(A,part,params)
 if(!part.groups){
  // Several voices, or bars that could not be measured. Let the engraver wrap the lines.
  const head=part.whole?'':part.head+fonts
  off=head.length;src=p=>p
  tune=A.renderAbc(el,head+(part.whole?part.text:part.flat),{...params,wrap:{minSpacing:1.7,maxSpacing:2.6,preferredMeasuresPerLine:4}})[0]
  part.warnings=tune.warnings
 }else{
  const l=layout(part,width-2*pad),head=part.head+fonts+(part.last?'':'%%stretchlast 1\n')
  off=head.length;src=l.src
  tune=A.renderAbc(el,head+l.out,params)[0]
 }
 // The engraver lets a crowded line run past the edge. Scale the drawing to fit.
 for(const svg of el.querySelectorAll('svg')){
  const box=svg.getBoundingClientRect(),past=q=>[...svg.querySelectorAll(q)].reduce((v,x)=>Math.max(v,x.getBoundingClientRect().right-box.left),0)-width
  const over=Math.max(past('.abcjs-staff,.abcjs-note,.abcjs-bar'),Math.min(60,past('text')))
  if(over>2){const h=+svg.getAttribute('height'),k=width/(width+over);svg.setAttribute('viewBox','0 0 '+(width+over)+' '+h);svg.setAttribute('width',width);svg.setAttribute('height',h*k)}
 }
 const items=[],bars=[]
 let run=0,from=null,times=1
 voices(tune).forEach((staffs,line)=>staffs.forEach((v,i)=>v.forEach(e=>{
  if(!i&&e.el_type==='note'){if(e.startTriplet)times=e.tripletMultiplier||1;run+=(e.duration||0)*times;from??=src(e.startChar-off);if(e.endTriplet)times=1}
  if(!i&&e.el_type==='bar'){if(run)bars.push([from,src(e.startChar-off),run]);run=0;from=null}
  const node=e.abselem?.elemset?.[0]
  if(node&&(e.el_type==='note'||e.el_type==='bar'))items.push({s:src(e.startChar-off),e:src(e.endChar-off),node,line,note:e.el_type==='note',rest:!!e.rest,bar:e.el_type==='bar'})
 })))
 part.items=items.sort((a,b)=>a.s-b.s);part.bars=bars
 return tune
}
/** abcjs reports by line and column in HTML. Give {at, text} in part offsets instead. */
function problems(part){
 const lines=(part.whole?part.text:part.head+fonts+part.flat).split('\n'),off=part.whole?0:part.head.length+fonts.length
 const out=[]
 for(const w of part.warnings||[]){
  const m=w.match(/^Music Line:(\d+):(\d+): ([^:]+)/)
  if(!m)continue
  let at=+m[2]-1-off;for(let i=0;i<m[1]-1;i++)at+=(lines[i]?.length??0)+1
  const last=out.at(-1)
  if(last&&at<=last.end)last.end=Math.max(last.end,at+1);else if(at>=0)out.push({at,end:at+1,text:m[3]})
 }
 return out
}

function sheet(box,{root=null,onpick,stamp,unsure,ondraw}={}){
 box.classList.add('sc-parts')
 let A,parts=[],width=0,tall=1,dead=false,cost=0
 const cursor=document.createElement('i');cursor.className='sc-cursor';cursor.hidden=true
 const seen=new IntersectionObserver(list=>{for(const x of list){const p=x.target.piece;if(p){p.near=x.isIntersecting;p.near?paint(p):drop(p)}}},{root,rootMargin:'700px 0px'})
 const resize=new ResizeObserver(()=>{const w=Math.floor(box.clientWidth);if(w>120&&Math.abs(w-width)>2){width=w;for(const p of parts){p.items=null;p.el.style.minHeight=guess(p)+'px';if(p.near)paint(p)}}})
 resize.observe(box)
 const guess=p=>Math.max(80,Math.round((p.size??=(p.text.match(/[A-Ga-gz]/g)||[]).length)*26/Math.max(1,width-60)*110*tall))
 const reserve=()=>{for(const p of parts)if(!p.items)p.el.style.minHeight=guess(p)+'px'}
 function drop(p){if(!p.items)return;p.el.style.minHeight=p.el.offsetHeight+'px';p.items=null;p.el.querySelector('.sc-svg').innerHTML='';p.marks=null}
 function paint(p){
  if(p.items||!A||!width||dead||!p.el.isConnected)return
  const t0=performance.now(),host=p.el.querySelector('.sc-svg')
  try{draw(A,p,host,width)}catch(e){console.error(e);p.items=[];host.innerHTML='<p class="sc-raw">'+esc(p.text)+'</p>'}
  host.removeAttribute('style')
  const svg=host.querySelector('svg')
  if(svg){svg.removeAttribute('aria-label');svg.setAttribute('aria-hidden','true');svg.querySelector('title')?.remove()}
  p.el.style.minHeight='';stamps(p);cost=performance.now()-t0;ondraw?.(p)
 }
 function staffs(p){return p.staffs??=[...p.el.querySelectorAll('.abcjs-staff')]}
 function stamps(p){
  p.staffs=null;p.el.querySelectorAll('.sc-stamp,.sc-ask').forEach(x=>x.remove())
  if(unsure){
   const at=p.el.getBoundingClientRect(),marks=p.items.filter(x=>x.note&&!x.rest&&unsure(p.at+x.s,p.at+x.e)).map(x=>{const n=x.node.getBoundingClientRect(),h=(x.node.querySelector('.abcjs-notehead')||x.node).getBoundingClientRect(),st=staffs(p)[x.line]?.getBoundingClientRect()||n;return [h.left+h.width/2-at.left,Math.min(n.top,st.top)-at.top]})
   for(const [x,y] of marks){const i=document.createElement('span');i.className='sc-ask';i.textContent='?';i.style.left=x+'px';i.style.top=y+'px';p.el.append(i)}
  }
  if(!stamp)return
  const top=p.el.getBoundingClientRect().top
  let line=-1,last=null
  for(const x of p.items)if(x.note&&!x.rest&&x.line!==line){
   line=x.line
   const t=stamp(p.at+x.s,p.at+x.e),at=staffs(p)[line]
   if(t==null||!at||clock(t)===last)continue
   const i=document.createElement('span');i.className='sc-stamp';i.textContent=last=clock(t);i.style.top=at.getBoundingClientRect().top-top-33+'px';p.el.append(i)
  }
 }
 function find(s,e){
  const out=[]
  for(let i=Math.max(0,first(parts,p=>p.at>s)-1);i<parts.length&&parts[i].at<e;i++){
   const p=parts[i];if(!p.items)continue
   for(const x of p.items)if(x.note&&p.at+x.s<e&&p.at+x.e>s)out.push({p,x})
  }
  return out
 }
 const partAt=c=>parts[Math.max(0,first(parts,p=>p.at>c)-1)]
 const lit={}
 function mark(name,s,e){
  lit[name]?.forEach(n=>n.classList.remove(name))
  lit[name]=s==null?[]:find(s,e).map(({x})=>x.node)
  lit[name].forEach(n=>n.classList.add(name))
  return lit[name][0]
 }
 /** Bring the note at `c` on screen, drawing its part if needed. */
 function show(c,smooth=true){
  const p=partAt(c);if(!p||!A)return
  if(!p.items){if(root)root.scrollTop+=p.el.getBoundingClientRect().top-root.getBoundingClientRect().top-40;else p.el.scrollIntoView();p.near=true;paint(p)}
  const x=find(c,c+1)[0];if(!x)return
  const at=(staffs(p)[x.x.line]||x.x.node).getBoundingClientRect(),view=root?root.getBoundingClientRect():{top:70,bottom:innerHeight-90}
  if(at.top<view.top+26||at.bottom>view.bottom-46){
   const by=at.top-view.top-Math.min(90,(view.bottom-view.top)*.25)
   ;(root||document.scrollingElement).scrollBy({top:by,behavior:smooth&&Math.abs(by)<900&&!matchMedia('(prefers-reduced-motion:reduce)').matches?'smooth':'instant'})
  }
 }
 function point(c){
  if(c==null){cursor.hidden=true;return}
  const f=find(c,c+1)[0];if(!f){cursor.hidden=true;return}
  const a=f.p.el.getBoundingClientRect(),n=(f.x.node.querySelector('.abcjs-notehead')||f.x.node).getBoundingClientRect(),st=staffs(f.p)[f.x.line]?.getBoundingClientRect()||n
  if(cursor.parentNode!==f.p.el)f.p.el.append(cursor)
  cursor.hidden=false;cursor.style.cssText='left:'+(n.left-a.left+n.width/2)+'px;top:'+(st.top-a.top-12)+'px;height:'+(st.height+24)+'px'
 }
 box.addEventListener('click',e=>{
  const p=e.target.closest('.sc-part')?.piece;if(!p?.items||!onpick||getSelection()?.toString())return
  let best,far=80
  const rows=staffs(p).map(s=>{const r=s.getBoundingClientRect();return Math.max(0,r.top-e.clientY,e.clientY-r.bottom)}),line=rows.indexOf(Math.min(...rows))
  for(const x of p.items)if(x.note&&(x.line===line||line<0)){
   const r=(x.node.querySelector('.abcjs-notehead')||x.node).getBoundingClientRect(),d=Math.abs(e.clientX-r.left-r.width/2)
   if(d<far){far=d;best=x}
  }
  onpick(best?p.at+best.s:null,best?p.at+best.e:null,e)
 })
 return {
  set(abc){
   const old=new Map();for(const p of parts)old.has(p.key)?old.get(p.key).push(p):old.set(p.key,[p])
   const next=cut(abc),live=new Set()
   parts=next.map(n=>{const p=old.get(n.key)?.find(o=>!live.has(o)&&!!o.last===!!n.last);if(p){p.at=n.at;live.add(p);return p}return n})
   // Redraw in place where possible so that the page does not jump.
   const spare=[...box.children].map(el=>el.piece).filter(p=>p&&!live.has(p))
   let after=null
   for(const p of parts){
    if(!p.el){
     const o=spare.shift()
     if(o){p.el=o.el;p.near=o.near;o.el=null;drop({...p,items:o.items})}
     else{p.near=!after;p.el=document.createElement('div');p.el.className='sc-part';p.el.innerHTML='<div class="sc-svg"></div>';p.el.style.minHeight=guess(p)+'px'}
     p.el.piece=p
    }
    const want=after?after.nextSibling:box.firstChild
    if(want!==p.el)box.insertBefore(p.el,want)
    after=p.el;seen.unobserve(p.el);seen.observe(p.el)
   }
   for(const o of spare){seen.unobserve(o.el);o.el.remove()}
   for(const p of parts)if(p.near)paint(p)
  },
  start(engine){
   if(A)return
   A=engine;const w=Math.floor(box.clientWidth);if(w>120)width=w
   reserve();for(const p of parts)if(p.near)paint(p)
   // Learn from the first drawing how much room the rest will need, so that the scroll bar is honest.
   const p=parts.find(p=>p.items&&p.size>40);if(p){tall=p.el.offsetHeight/guess(p);reserve()}
  },
  find,mark,show,point,stamps:()=>parts.forEach(p=>p.items&&stamps(p)),get parts(){return parts},get cost(){return cost},
  clear(){point(null);for(const k in lit)mark(k)},
  /** Check parts that have not been drawn, a little at a time. False when nothing is left to do. */
  check(ms=12){
   const t=performance.now()
   for(const p of parts)if(A&&width&&!p.whole&&!('groups' in p)){try{measure(A,p,{staffwidth:width-12})}catch(e){p.groups=null}if(performance.now()-t>ms)return true}
   return false
  },
  problems(){return parts.flatMap(p=>(p.warnings===undefined&&!('groups' in p)?[]:p.wrong??=problems(p)).map(x=>({...x,at:p.at+x.at,end:p.at+x.end})))},
  barAt(c){const p=partAt(c),b=p?.bars?.find(b=>p.at+b[0]<=c&&p.at+b[1]>c);return b&&{s:p.at+b[0],e:p.at+b[1],sum:b[2]}},
  destroy(){dead=true;seen.disconnect();resize.disconnect();parts=[];box.innerHTML=''}
 }
}

/* Playback */
const compound=m=>/^(?:3|6|9|12)\/8/.test(m),beat=m=>compound(m)?3/8:1/4
const paces={reel:184,hornpipe:150,barndance:150,strathspey:130,march:120,polka:130,waltz:130,mazurka:140,'three-two':190,jig:112,'slip jig':115,slide:130}
/** Beats a minute: written, or usual for the dance. */
function pace(abc){
 const m=metreOf(abc),q=header(abc,'Q')?.text||'',t=q.match(/(\d+)\s*\/\s*(\d+)\s*=\s*(\d+)/),n=t?t[1]/t[2]*t[3]/beat(m):+(q.match(/^\s*(?:"[^"]*"\s*)?(\d+)\s*$/)?.[1]||0)
 const named=paces[header(abc,'R')?.text.trim().toLowerCase()]
 return Math.round(Math.min(300,Math.max(30,n||(named>0&&named)||(compound(m)?/^(?:12)/.test(m)?130:112:m==='3/4'?130:m==='2/4'?130:180))))
}
let timed=['']
/** Every sounding note in playing order, with repeats and tuplets worked out by the engraver. */
function timeline(A,abc){
 if(timed[0]===abc)return timed[1]
 const tracks=A.parseOnly(solid(abc))[0]?.setUpAudio({chordsOff:true}).tracks||[]
 const list=tracks.flat().filter(e=>e.cmd==='note').map(e=>({midi:e.pitch,t:e.start,d:e.duration,vol:e.volume/105,s:e.startChar,e:e.endChar})).sort((a,b)=>a.t-b.t)
 timed=[abc,list];return list
}
function performer({onnote,onstate}){
 let h=null,frame,run=0
 const rate=(bpm,abc)=>bpm*beat(metreOf(abc))/60
 const end=()=>{cancelAnimationFrame(frame);if(!h)return;h=null;onnote(null);onstate()}
 return {
  get on(){return !!h},
  /** `from` is where to start in the text. With `to`, stop there. */
  async play(abc,bpm,from,to){
   const ready=unlock(),turn=++run,A=await engraver();await ready
   if(turn!==run)return
   let list=timeline(A,abc),i=from==null?0:Math.max(0,list.findIndex(e=>e.e>from&&e.s!=null))
   if(to!=null){let j=i;while(j<list.length&&!(list[j].s>=to||list[j].s<list[i].s))j++;list=list.slice(0,j)}
   if(!list.length)return
   const start=list[i].t
   h=play(list,{from:start,rate:rate(bpm,abc),onend:end});h.abc=abc;onstate()
   let last=-1
   const tick=()=>{
    if(!h)return
    const t=h.position+.002;let j=i
    while(j+1<list.length&&list[j+1].t<=t)j++
    i=j;while(j>0&&list[j].s==null)j--
    if(j!==last&&list[j].s!=null){last=j;onnote(list[j].s,list[j].e)}
    frame=requestAnimationFrame(tick)
   }
   tick()
  },
  stop(){run++;const x=h;if(x){x.stop();end()}},
  set bpm(v){if(h)h.rate=rate(v,h.abc)}
 }
}
const beatName=m=>'<svg width="17" height="24" viewBox="0 0 17 24" fill="currentColor"><ellipse cx="5" cy="19" rx="4.4" ry="3.2" transform="rotate(-22 5 19)"/><path d="M8 3h1.4v15H8z"/>'+(compound(m)?'<circle cx="14.6" cy="18.4" r="1.7"/>':'')+'</svg>'
const tempo=(abc,bpm)=>'<label class="sc-tempo"><span class="sc-beat" aria-hidden="true">'+beatName(metreOf(abc))+'</span><input type="range" min="'+Math.min(40,bpm)+'" max="'+Math.max(280,bpm)+'" value="'+bpm+'" aria-label="Tempo in beats a minute"><output>'+bpm+'</output></label>'
const failed='<div class="sc-fail"><p>The notation could not be drawn. This usually means that the app is not fully downloaded yet.</p><button type="button" class="sc-b" data-do="retry">Try again</button></div>'

/** A complete ABC document for one catalogue setting, with the oddities of the catalogue's text tidied. */
export function tuneAbc({title='',meter,mode,abc='',dance}){
 const k=key(mode),clean=t=>String(t??'').replace(/[\r\n]+/g,' ').replace(/%/g,'\\%').trim()
 const body=String(abc).replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g,'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ')
  .split('\n').filter(l=>l.trim()&&!/^(?:X:|I:\s*linebreak)/.test(l)).map(l=>l.replace(/^\s+(?=[A-Zmrsw]:)/,'').replace(/^(?=[A-G]:[|:\]])/,' ')
   .replace(/^(?![A-Zmrsw]:|%).*/,x=>x.replace(/\$/g,' ').replace(/:\|:\|/g,':|').replace(/:\|:(?!\|)/g,'::').replace(/\|:\|:/g,'|:').replace(/^\s*:(?![|:])/,'|:').replace(/(:\|+)\s+:(?![|:])/g,'$1 |:').replace(/\[M:\d+\/\]/g,'').replace(/(\|)\s+([12])(?=\s*[ (\[{~"])/g,'$1$2').replace(/(^|[^["\w])([MKL]):\s*([\w#/]+)/g,'$1[$2:$3]'))).join('\n')
 return 'X:1\n'+(title?'T:'+clean(title)+'\n':'')+(dance?'R:'+clean(dance)+'\n':'')+'M:'+clean(meter||'4/4')+'\nL:1/8\nK:'+keyText(k)+'\n'+body+'\n'
}
const patch=(abc,edits)=>{let out='',from=0;for(const [at,del,ins] of edits){out+=abc.slice(from,at)+ins;from=at+del}return out+abc.slice(from)}

/** Read-only sheet music with playback. Tap a note to hear the tune from there. */
export function createViewer(el,{abc='',transpose=0,title}={}){
 const base=abc.replace(/\r\n?/g,'\n'),box=document.createElement('section')
 let text=transpose?patch(base,rekey(base,{semis:transpose})):base,bpm=pace(base),dead=false,from=null,held=0
 const name=title||titled(base)
 box.className='score sc-view'
 box.innerHTML='<div class="sc-bar"><button type="button" class="sc-b sc-go" data-do="play"></button>'+tempo(base,bpm)+'</div><div class="sc-pages" role="img" aria-label="Sheet music'+(name?' for '+esc(name):'')+'"></div>'
 el.append(box)
 const q=s=>box.querySelector(s),pages=q('.sc-pages')
 const face=()=>{const b=q('.sc-go');b.innerHTML=icon(perf.on?'stop':'play',18)+'<span>'+(perf.on?'Stop':'Play')+'</span>';b.classList.toggle('sc-live',perf.on)}
 const perf=performer({onstate:face,onnote(s,e){view.mark('sc-now',s,e);view.point(s);if(s!=null&&performance.now()>held)view.show(s)}})
 const view=sheet(pages,{onpick(s,e){if(s==null)return pick(null);pick([s,e]);if(perf.on)start();else{const t=tokensIn(text,s,e)[0];if(t&&t.k!=='r')blip(sound(text,t))}},ondraw(){view?.mark('sc-on',...(from||[]))}})
 const pick=r=>{from=r;view.mark('sc-on',...(r||[]))}
 const start=()=>perf.play(text,bpm,from?.[0]).catch(()=>{q('.sc-tempo').insertAdjacentHTML('afterend','<small class="sc-note">Playback is not available in this browser.</small>')})
 const hold=()=>held=performance.now()+4000
 async function load(){
  try{const A=await engraver();if(!dead)view.start(A)}
  catch{if(!dead&&!q('.sc-fail'))pages.insertAdjacentHTML('beforebegin',failed+'<pre class="sc-raw">'+esc(text)+'</pre>')}
 }
 box.addEventListener('click',e=>{
  const k=e.target.closest('[data-do]')?.dataset.do
  if(k==='play')perf.on?perf.stop():start()
  if(k==='retry'){box.querySelectorAll('.sc-fail,.sc-raw').forEach(x=>x.remove());load()}
 })
 q('.sc-tempo input').addEventListener('input',e=>{bpm=+e.target.value;q('output').textContent=bpm;perf.bpm=bpm})
 addEventListener('wheel',hold,{passive:true});addEventListener('touchmove',hold,{passive:true})
 face();view.set(text)
 if(globalThis.ABCJS)view.start(globalThis.ABCJS)
 load()
 return {
  play:()=>start(),stop:()=>perf.stop(),
  setTranspose(n){perf.stop();pick(null);text=n?patch(base,rekey(base,{semis:n})):base;view.set(text);box.querySelector('.sc-raw')?.replaceChildren(text)},
  get abc(){return text},
  destroy(){dead=true;perf.stop();view.destroy();removeEventListener('wheel',hold);removeEventListener('touchmove',hold);box.remove()}
 }
}
/** The MIDI number a written token sounds, from its key and any accidental earlier in the bar. */
function sound(abc,t){for(const [x,v] of pitches(abc))if(x.s===t.s)return v}
/** Every sounding token with its pitch, or the top pitch of a chord. */
function* pitches(abc){
 let k=key('C'),heard=new Map()
 const read=x=>{let m,top;pitchAt.lastIndex=0;while((m=pitchAt.exec(x.pitch.replace(/![^!]*!/g,'')))){
  const pos=posOf(m[2],m[3]);if(m[1])heard.set(pos,alters[m[1]])
  const v=60+12*Math.floor(pos/7)+natural[mod(pos,7)]+(heard.get(pos)??k.sig[mod(pos,7)]);top=Math.max(top??0,v)}return top}
 for(const x of tokens(abc)){
  if(sounding(x))yield [x,x.k==='r'?0:read(x)]
  if((x.k==='f'||x.k==='i')&&x.name==='K'){k=key(x.text);heard=new Map()}
  else if(x.k==='b')heard=new Map()
  else if(x.k==='n'||x.k==='c'||x.k==='g')read(x)
 }
}
/** The notes as they are written now: [first frame, last frame, pitch, length], tied notes as one. Frames are null for a note that was never played. */
export function sounded(abc,rows){
 const at=rows.filter(r=>r[1]>r[0]).sort((a,b)=>a[0]-b[0]),out=[]
 let tied=false
 for(const [t,midi] of pitches(abc)){
  // The row of a roll starts at its ~ sign.
  const near=at[first(at,r=>r[0]>t.s)-1],r=near?.[1]>t.s?near:null,[n,d]=length(t.len),last=out.at(-1)
  if(t.k==='r'){tied=false;continue}
  if(tied&&last?.[2]===midi){last[1]=r?.[3]??last[1];last[3]+=n/d}
  else out.push([r?.[2]??null,r?.[3]??null,midi,n/d])
  tied=abc[t.e]==='-'
 }
 return out
}

/* Export */
const rest=()=>new Promise(ok=>setTimeout(ok))
async function engraved(A,abc,width,each,more){
 const host=document.createElement('div');host.className='sc-off';host.style.width=width+'px';document.body.append(host)
 let t=performance.now()
 try{for(const p of cut(abc)){draw(A,p,host,width,more);host.querySelectorAll('svg').forEach(each);if(performance.now()-t>40){await rest();t=performance.now()}}}
 finally{host.remove()}
}
const caption=abc=>[keyName(key(header(abc,'K')?.text)),metreOf(abc)].join(' · ')
async function picture(abc){
 const A=await engraver(),w=760,name=titled(abc),out=[]
 let y=name?84:16
 await engraved(A,abc,w-40,s=>{const h=Math.ceil(+s.getAttribute('height')||s.getBoundingClientRect().height);s.setAttribute('x',20);s.setAttribute('y',y);s.removeAttribute('style');out.push(new XMLSerializer().serializeToString(s));y+=h})
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+(y+16)+'" viewBox="0 0 '+w+' '+(y+16)+'" color="#111"><rect width="100%" height="100%" fill="#fff"/>'+
 (name?'<title>'+esc(name)+'</title><text x="'+w/2+'" y="40" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="26" fill="#111">'+esc(name)+'</text><text x="'+w/2+'" y="64" text-anchor="middle" font-family="DM, sans-serif" font-size="14" fill="#555">'+esc(caption(abc))+'</text>':'')+out.join('').replace(/font-family="[^"]*DM[^"]*"/g,'font-family="DM, sans-serif"')+'</svg>'
}
async function paper(abc){
 const A=await engraver(),page=document.createElement('div'),name=header(abc,'T')?.text.trim()
 page.className='score-print'
 page.innerHTML=(name?'<h1>'+esc(name)+'</h1>':'')+'<p>'+esc(caption(abc))+'</p>'
 await engraved(A,abc,700,s=>{const d=document.createElement('div');s.removeAttribute('style');d.append(s);page.append(d)},{oneSvgPerLine:true})
 document.querySelectorAll('.score-print').forEach(x=>x.remove())
 document.body.append(page);document.body.classList.add('score-printing')
 const done=()=>{page.remove();document.body.classList.remove('score-printing')}
 addEventListener('afterprint',done,{once:true})
 await document.fonts?.ready
 print()
}
function save(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}

/* Editor */
const paths={undo:'M8 5L3 10l5 5M3 10h11a6 6 0 010 12h-3',redo:'M16 5l5 5-5 5M21 10H10a6 6 0 000 12h3',up:'M12 20V5M6 11l6-6 6 6',lower:'M12 4v15M6 13l6 6 6-6',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',add:'M12 5v14M5 12h14',bin:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',text:'M4 6h16M4 12h10M4 18h13'}
const glyph=k=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
const tool=(k,label,inner,cls='')=>'<button type="button" class="sc-b '+cls+'" data-do="'+k+'" aria-label="'+label+'" title="'+label+'">'+inner+'</button>'
const spans=[1/4,1/2,3/4,1,3/2,2,3,4,6,8,12,16],values={1:'semibreve',2:'minim',4:'crotchet',8:'quaver',16:'semiquaver',32:'demisemiquaver'}
function valueName(whole){
 for(const n in values){if(Math.abs(whole*n-1)<1e-6)return values[n];if(Math.abs(whole*n-1.5)<1e-6)return 'dotted '+values[n]}
 return +(whole*8).toFixed(2)+' quavers'
}
const metres=['4/4','2/4','3/4','2/2','3/2','6/8','9/8','12/8','3/8']
const same=t=>t.replace(/^C\|$/,'2/2').replace(/^C$/,'4/4')
const swift=()=>!matchMedia('(hover:none)').matches
const canLight=()=>!!(globalThis.CSS?.highlights&&globalThis.Highlight)
const names=['sc-field','sc-barline','sc-sel','sc-now','sc-err']

/** The notation editor. The ABC text is the document; the staves follow it. `notes` ties the text to the recording. */
export function createEditor(el,{abc='',notes=[],audio,title,onchange,onexport,onrenotate,made,guesses}={}){
 const box=document.createElement('section')
 let text,rows,sel=null,anchor=null,past,step=0,origin,bpm,dead=false,panel='',typedAt=0,wrote,moved,held=0,snip=null,order,A=null,note=''
 function open(abc,notes,made){
  text=abc.replace(/\r(?!\n)/g,'\n');rows=packNotes(notes)
  const cr=[...text.matchAll(/\r/g)].map(m=>[m.index,1,''])
  if(cr.length)({text,rows}=splice(text,rows,cr))
  if(title&&!header(text,'T'))({text,rows}=splice(text,rows,setField(text,'T',plain(title))))
  sel=anchor=null;order=null;origin=made?{...made,rows:packNotes(made.notes)}:{abc:text,rows};past=[{text,rows,sel,origin}];step=0;bpm=played()||pace(text)
 }
 const plain=t=>t.replace(/[\r\n]+/g,' ').replace(/%/g,'\\%')
 /** The speed of the recording, so that notation and recording start out alike. */
 function played(){
  if(header(text,'Q')||rows.length<W*12)return 0
  const [a,b]=unitOf(text),list=tokens(text).filter(t=>t.k==='n'),at=[],out=[]
  let sum=0,j=0
  for(const t of list){while(j<rows.length/W&&rows[j*W]<t.s)j++;if(rows[j*W]===t.s)at.push([sum,rows[j*W+2]]);const [n,d]=length(t.len);sum+=n/d*a/b}
  for(let i=8;i<at.length;i+=4)if(at[i][1]>at[i-8][1])out.push((at[i][0]-at[i-8][0])/(at[i][1]-at[i-8][1])*200*60)
  const v=out.sort((a,b)=>a-b)[out.length>>1];return v?Math.min(300,Math.max(30,Math.round(v/beat(metreOf(text))))):0
 }
 open(abc,notes,made)
 box.className='score sc-editor'
 box.innerHTML='<div class="sc-bar"><div class="sc-group sc-transport"><button type="button" class="sc-b sc-go" data-do="play"></button>'+(audio?'<button type="button" class="sc-b sc-go" data-do="record"></button>':'')+tempo(text,bpm)+'</div>'+
 '<div class="sc-group sc-tools">'+tool('undo','Undo',glyph('undo'),'sc-i')+tool('redo','Redo',glyph('redo'),'sc-i')+
 '<button type="button" class="sc-b" data-do="panel:key" aria-expanded="false"></button><button type="button" class="sc-b" data-do="panel:metre" aria-expanded="false"></button>'+
 '<button type="button" class="sc-b" data-do="panel:export" aria-expanded="false" aria-label="Export">'+icon('down',17)+'<span class="sc-wide">Export</span></button></div></div>'+
 '<div class="sc-panel" hidden></div>'+
 '<div class="sc-body"><div class="sc-main"><div class="sc-scroll"><input class="sc-title" aria-label="Title" placeholder="Untitled" maxlength="160" autocomplete="off" spellcheck="false"><div class="sc-pages" tabindex="0" role="application" aria-label="Notation. Left and right move between notes, up and down change the pitch, space plays."></div></div>'+
 '<div class="sc-notes" role="toolbar" aria-label="Selected note"><p class="sc-read" aria-live="polite"></p><div class="sc-keys">'+
 tool('prev','Previous note',glyph('prev'),'sc-i')+tool('up','Up a step',glyph('up'),'sc-i')+tool('flat','Flat','♭','sc-i sc-acc')+tool('natural','Natural','♮','sc-i sc-acc')+tool('sharp','Sharp','♯','sc-i sc-acc')+tool('insert','Add a note after this',glyph('add'),'sc-i')+
 tool('next','Next note',glyph('next'),'sc-i')+tool('down','Down a step',glyph('lower'),'sc-i')+tool('shorter','Shorter','<span>½</span>','sc-i')+tool('longer','Longer','<span>×2</span>','sc-i')+tool('rest','Rest','<span>Rest</span>','sc-i')+tool('delete','Delete',glyph('bin'),'sc-i')+
 '</div></div></div>'+
 '<div class="sc-source"><div class="sc-code"><pre aria-hidden="true"></pre><textarea aria-label="ABC text" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="soft"></textarea></div></div></div><p class="sc-status" role="status"></p>'
 el.append(box)
 const q=s=>box.querySelector(s),area=q('textarea'),pre=q('pre'),pages=q('.sc-pages'),scroll=q('.sc-scroll'),mirror=document.createTextNode('')
 pre.append(mirror)
 const rich=canLight()&&swift();box.classList.toggle('sc-rich',rich)
 const light=(name,list)=>{if(!canLight())return;const r=[];for(const [s,e] of list)if(e>s&&e<=mirror.length)r.push(new StaticRange({startContainer:mirror,startOffset:s,endContainer:mirror,endOffset:e}));r.length?CSS.highlights.set(name,new Highlight(...r)):CSS.highlights.delete(name)}

 /* Recording and notation playback */
 const seconds=(s,e)=>{const n=rows.length/W;let a=0,b=n;while(a<b){const m=a+b>>1;rows[m*W+1]>s?b=m:a=m+1}for(;a<n&&rows[a*W]<e;a++)if(rows[a*W+1]>Math.max(s,rows[a*W]))return a*W;return -1}
 const stamp=(s,e)=>{const i=seconds(s,e);return i<0?null:rows[i+2]/200}
 /* Notes the engine was unsure of, until someone changes them or says they are right. */
 const unsure=(s,e)=>{const i=seconds(s,e);return i>=0&&!!rows[i+5]}
 const trust=(s,e)=>{for(let i=0;i<rows.length;i+=W)if(rows[i]<e&&rows[i+1]>s)rows[i+5]=0}
 const doubts=()=>{const v=[];for(let i=0;i<rows.length;i+=W)if(rows[i+5]&&rows[i+1]>rows[i])v.push(rows[i]);return v}
 function rowAt(frame){
  if(!order){order=[];for(let i=0;i<rows.length;i+=W)if(rows[i+1]>rows[i])order.push(i);order.sort((a,b)=>rows[a+2]-rows[b+2])}
  const i=first(order,x=>rows[x+2]>frame)-1;return i<0?-1:order[i]
 }
 let shown=null
 function now(s,e,follow=true){
  if(s===shown)return
  shown=s;view.mark('sc-now',s,e);view.point(s);light('sc-now',s==null?[]:[[s,e]])
  if(s==null||!follow||performance.now()<held)return
  view.show(s);if(document.activeElement!==area)reveal(s)
 }
 const perf=performer({onstate:faces,onnote:(s,e)=>now(s??null,e)})
 function faces(){
  const set=(k,on,label)=>{const b=q('[data-do='+k+']');if(!b)return;b.innerHTML=icon(on?k==='play'?'stop':'pause':'play',17)+'<span class="sc-full">'+label+'</span><span class="sc-slim">'+(on?'Stop':'Play')+'</span>';b.setAttribute('aria-label',(on?k==='play'?'Stop':'Pause':'Play')+' the '+label.toLowerCase());b.classList.toggle('sc-live',on)}
  box.classList.toggle('sc-playing',perf.on);set('play',perf.on,'Notation');set('record',!!audio&&!audio.paused&&!snip,'Recording')
 }
 let frame
 function follow(){
  cancelAnimationFrame(frame);if(dead||perf.on)return
  if(snip&&audio.currentTime>=snip.end){const t=snip.back;audio.pause();snip=null;audio.currentTime=t;return}
  const i=rowAt(audio.currentTime*200+2);i<0?now(null):now(rows[i],rows[i+1])
  if(!audio.paused)frame=requestAnimationFrame(follow)
 }
 const listening={play(){if(!snip)perf.stop();faces();follow()},pause(){if(snip&&audio.currentTime<snip.end-.02)snip=null;faces()},ended(){snip=null;faces()},seeked(){if(!audio.paused||!perf.on)follow()}}
 if(audio)for(const k in listening)audio.addEventListener(k,listening[k])
 const begin=()=>{
  audio?.pause();snip=null
  const list=chosen(),many=list.length>1
  return perf.play(text,bpm,list[0]?.s,many?list.at(-1).e:undefined).catch(e=>{console.warn(e);say('Playback is not available in this browser.')})
 }
 const listen=()=>{if(!audio.paused&&!snip)return audio.pause();perf.stop();snip=null;audio.play().catch(()=>say('The recording did not start. Tap again.'))}
 /** Hear one moment of the recording, or the written note if it was never played. */
 function hear(s,e,only){
  const i=audio?seconds(s,e):-1
  if(perf.on){if(!only)begin();return}
  if(i<0){const t=tokensIn(text,s,e)[0];if(t&&t.k!=='r'&&(!audio||audio.paused))blip(sound(text,t));return}
  let end=rows[i+3];for(let j=i;j<rows.length&&rows[j]<e;j+=W)if(rows[j+1]>rows[j])end=Math.max(end,rows[j+3])
  const t=rows[i+2]/200
  if(!audio.paused&&!snip){audio.currentTime=t;return}
  snip={back:t,end:Math.max(t+.35,end/200)};audio.currentTime=t;audio.play().then(faces,()=>{snip=null})
 }

 /* Selection */
 function chosen(){
  if(!sel)return []
  const list=tokensIn(text,sel.s,sel.e)
  if(sel.e>sel.s||list.length<2)return list
  return [list.find(t=>t.s<sel.s&&t.e>sel.s)||list[0]]
 }
 function marks(){
  const list=chosen()
  list.length?view.mark('sc-on',list[0].s,list.at(-1).e):view.mark('sc-on')
  light('sc-sel',list.map(t=>[t.s,t.e]))
  box.classList.toggle('sc-has',!!list.length)
  q('.sc-keys').querySelectorAll('button').forEach(b=>b.disabled=!list.length&&!['next','prev'].includes(b.dataset.do))
  const t=list[0],acc=t?.k==='n'&&/^[\^_=]+/.exec(t.pitch)?.[0]
  for(const [k,v] of [['flat','_'],['natural','='],['sharp','^']])q('[data-do='+k+']').setAttribute('aria-pressed',acc===v)
  q('[data-do=rest]').setAttribute('aria-pressed',t?.k==='r')
  read(list)
 }
 function read(list){
  const out=q('.sc-read'),t=list[0],left=doubts().length
  box.classList.toggle('sc-asks',!!left)
  if(!t&&left){out.innerHTML='<span>'+(left===1?'The note marked ? may be wrong.':left+' notes marked ? may be wrong.')+'</span><button type="button" class="sc-b" data-do="doubt">Check '+(left===1?'it':'them')+'</button>';return}
  if(!t){out.innerHTML=swift()?'<span>Click a note to select it. Type in the ABC to change anything.</span>':'<span>Tap a note to hear and change it.</span>';return}
  const [a,b]=unitOf(text),[n,d]=length(t.len),s=stamp(t.s,t.e),[bar,name]=barOf(t),full=view.barAt(t.s),m=metreAt(t.s),want=m&&m[0]/m[1]
  const pitch=t.k==='r'?'Rest':list.length>1?list.length+' notes':t.k==='c'?'Chord':pretty(t.pitch.replace(/^(\^\^?|__?|=)?([A-Ga-g]).*/,(_,x,l)=>l.toUpperCase()+({'^':'♯','^^':'𝄪','_':'♭','__':'𝄫','=':'♮'}[x]||(({1:'♯',[-1]:'♭'})[keyAt(t.s).sig[letters.indexOf(l.toUpperCase())]]||''))))
  const odd=full&&want&&bar>0&&Math.abs(full.sum-want)>.004&&t.e<=full.e?m[1]>=8||(full.sum*4)%1?+(full.sum*8).toFixed(2)+' of '+want*8+' quavers':full.sum*4+' of '+want*4+' crotchets':''
  out.innerHTML='<b>'+esc(pitch)+'</b><span>'+[list.length>1?'':valueName(n/d*a/b),name,s==null?'':clock(s)].filter(Boolean).join(' · ')+'</span>'+(odd?'<span class="sc-odd">Bar has '+odd+'</span>':'')+(list.length===1&&unsure(t.s,t.e)?'<span class="sc-odd">May be wrong</span><button type="button" class="sc-b" data-do="sure">It’s right</button>':left?'<button type="button" class="sc-b" data-do="doubt">Next ?</button>':'')
 }
 const keyAt=c=>{let k;for(const t of tokens(text)){if(t.s>=c&&k)break;if((t.k==='f'||t.k==='i')&&t.name==='K')k=key(t.text)}return k||key('C')}
 const metreAt=c=>{let m;for(const t of tokens(text)){if(t.s>=c&&!t.head)break;if((t.k==='f'||t.k==='i')&&t.name==='M')m=t.text.trim()}m=same(m||'').match(/^(\d+)\/(\d+)/);return m&&[+m[1],+m[2]]}
 let counted=['']
 /** Bar number of a token. A short first bar is a pick-up. */
 function barOf(t){
  if(counted[0]!==text){
   const at=[],[a,b]=unitOf(text),m=metreAt(0);let any=false,sum=0,pick=0
   for(const x of tokens(text)){if(sounding(x)){if(!any)at.push(x.s);any=true;if(at.length===1){const [n,d]=length(x.len);sum+=n/d*a/b}}else if(x.k==='b'){if(any&&at.length===1&&m&&sum<m[0]/m[1]-.01)pick=1;any=false}}
   counted=[text,at,pick]
  }
  const n=first(counted[1],s=>s>t.s)-counted[2];return [n,n?'bar '+n:'pick-up']
 }
 /** Quavers before the first bar line, or 0 when the first bar is full. */
 function upbeat(){
  const [a,b]=unitOf(text),m=metreAt(0);let sum=0
  for(const x of tokens(text)){if(sounding(x)){const [n,d]=length(x.len);sum+=n/d*a/b}else if(x.k==='b'&&sum)break}
  return m&&sum<m[0]/m[1]-.01?Math.round(sum*8):0
 }
 let quietly=false
 function select(s,e,{sound:play=false,reveals=true}={}){
  sel=s==null?null:{s,e}
  if(sel&&(document.activeElement===area||swift())){quietly=true;area.setSelectionRange(s,e);quietly=false}
  marks()
  if(sel&&reveals){view.show(s);if(document.activeElement!==area)reveal(s)}
  if(sel&&play)hear(s,e)
 }
 /** Keep the text pane level with the staves. */
 function reveal(c){
  if(!area.offsetParent||c>mirror.length)return
  const r=document.createRange();r.setStart(mirror,c);r.setEnd(mirror,Math.min(mirror.length,c+1))
  const y=r.getBoundingClientRect().top-pre.getBoundingClientRect().top+pre.scrollTop
  if(y<area.scrollTop+20||y>area.scrollTop+area.clientHeight-50){area.scrollTop=y-area.clientHeight*.3;pre.scrollTop=area.scrollTop}
 }
 const view=sheet(pages,{root:scroll,stamp:audio&&stamp,unsure,ondraw(){moved??=requestAnimationFrame(()=>{moved=null;if(dead)return;marks();if(shown!=null){const s=shown;shown=null;const i=seconds(s,s+1);now(s,perf.on||i<0?s+1:rows[i+1],false)}})},
  onpick(s,e,ev){
   const t=s==null?null:tokensIn(text,s,e)[0];pages.focus({preventScroll:true})
   if(!t)return select(null)
   if(ev.shiftKey&&anchor!=null)return select(Math.min(anchor.s,t.s),Math.max(anchor.e,t.e))
   anchor=t;select(t.s,t.e,{sound:true})
  }})
 function walk(d,extend){
  const list=tokens(text),here=chosen()
  let i
  if(!here.length)i=d>0?-1:list.length
  else i=list.indexOf(extend&&anchor&&here[0].s<anchor.s?here[0]:extend&&here.length>1?here.at(-1):d>0?here.at(-1):here[0])
  do i+=d;while(list[i]&&!sounding(list[i]))
  const t=list[i];if(!t)return
  if(extend){const a=anchor||here[0]||t;anchor=a;select(Math.min(a.s,t.s),Math.max(a.e,t.e))}
  else{anchor=t;select(t.s,t.e,{sound:true})}
 }

 /* Changes. Every one goes through here, so undo covers them all. */
 function commit(next,times,{kind='',to=sel}={}){
  const t=performance.now(),join=kind&&past[step].kind===kind&&t-typedAt<800
  typedAt=t;if(kind!=='typing')perf.stop();else if(perf.on)perf.stop()
  if(!join)past.length=++step+1
  text=next;rows=times;order=null;sel=to
  past[step]={text,rows,sel,kind,origin}
  let cost=0;for(let i=past.length-1;i>0;i--){cost+=past[i].rows.byteLength;if(past.length-i>300||cost>6e7){past.splice(0,i);step-=i;break}}
  refresh()
 }
 function change(edits,opt){
  edits=edits.filter(([,del,ins])=>del||ins);if(!edits.length)return null
  const move=p=>edits.reduce((v,[at,del,ins])=>at+del<=p?v+ins.length-del:v,p)
  if(opt?.to===undefined)opt={...opt,to:sel&&{s:move(sel.s),e:move(sel.e)}}
  const r=splice(text,rows,edits),grown=edits.reduce((v,[,del,ins])=>v+ins.length-del,0),last=edits.at(-1)
  commit(r.text,r.rows,opt)
  return [edits[0][0],last[0]+last[1]+grown]
 }
 function travel(d){
  const to=past[step+d];if(!to)return
  step+=d;perf.stop()
  const [x]=diff(text,to.text);text=to.text;rows=to.rows;origin=to.origin;order=null;typedAt=0
  sel=x?{s:x[0],e:x[0]+x[2].length}:to.sel
  refresh();if(sel&&sel.e-sel.s<400)select(sel.s,sel.e);else select(null)
 }
 let queued
 function refresh(){
  if(area.value!==text){const top=area.scrollTop;area.value=text;area.scrollTop=top;if(sel&&(document.activeElement===area)){quietly=true;area.setSelectionRange(sel.s,sel.e);quietly=false}}
  mirror.data=text+'\n';pre.scrollTop=area.scrollTop
  labels();queued??=requestAnimationFrame(render)
  clearTimeout(wrote);if(text!==past[0].text||step)wrote=setTimeout(tell,300)
 }
 function render(){
  queued=null;if(dead)return
  view.set(text);marks()
  if(rich){const f=[],b=[],list=tokens(text);if(list.length<4e4)for(const t of list)if(t.k==='f'||t.k==='i')f.push([t.s,t.e]);else if(t.k==='b')b.push([t.s,t.e]);light('sc-field',f);light('sc-barline',b)}
  clearTimeout(checking);checking=setTimeout(check,650)
 }
 let checking
 function check(){
  if(dead)return
  const list=header(text,'K')?view.problems():null,line=q('.sc-status')
  light('sc-err',(list||[]).map(x=>[x.at,x.end]))
  if(!list)line.innerHTML='The text needs a key line, such as <code>K:D</code>, before the notes.'
  else if(list.length){
   const x=list[0],what=text.slice(x.at,x.end).trim(),[,bar]=barOf({s:x.at})
   line.innerHTML='<span>'+(/^Unknown char/.test(x.text)&&what?'Skipped “'+esc(what.slice(0,12))+'”':esc(x.text))+' in '+(bar==='pick-up'?'the pick-up':bar)+(list.length>1?', and '+(list.length-1)+' more':'')+'.</span><button type="button" class="sc-b" data-do="show">Show</button>'
  }else if(note)line.innerHTML=note
  else{
   const x=uneven();line.innerHTML=x?'<span>'+x.name[0].toUpperCase()+x.name.slice(1)+' has '+x.has+'; '+x.metre+' needs '+x.needs+(x.more?'. '+x.more+' more like this':'')+'.</span><button type="button" class="sc-b" data-do="show:'+x.s+':'+x.e+'">Show</button>':''
  }
  if(A&&view.check())checking=setTimeout(check,30)
 }
 /** The first bar with too many or too few beats. Pick-ups, last bars and bars split by a repeat are left alone. */
 function uneven(){
  const list=tokens(text),bars=[]
  let bar=null,sided=true
  for(const t of list){
   if(sounding(t)){bar??={s:t.s,open:sided};bar.e=t.e}
   else if(t.k==='b'&&bar){const mark=text.slice(t.s,t.e);sided=/[:\]]|\|\||[12]/.test(mark);bars.push({...bar,open:bar.open||sided});bar=null}
   else if(t.k==='f'&&!t.head)sided=true
  }
  const out=bars.filter(b=>{
   const m=metreAt(b.s),v=m&&view.barAt(b.s);if(!v||v.sum==null)return false
   b.m=m;b.off=v.sum-m[0]/m[1];b.sum=v.sum;return b.off>.004||b.off<-.004&&!b.open
  }),x=out[0]
  if(!x)return null
  const eighths=x.m[1]>=8||(x.sum*4)%1,say=n=>+(n*(eighths?8:4)).toFixed(2)
  return {s:x.s,e:x.e,name:barOf(x)[1],has:say(x.sum)+(eighths?' quaver':' crotchet')+(say(x.sum)===1?'':'s'),metre:x.m.join('/'),needs:say(x.m[0]/x.m[1]),more:out.length-1}
 }
 const say=(t,undo)=>{const line=note='<span>'+esc(t)+'</span>'+(undo?'<button type="button" class="sc-b" data-do="undo">Undo</button>':'');q('.sc-status').innerHTML=line;setTimeout(()=>{if(note===line){note='';if(!dead)check()}},undo?12000:6000)}
 const tell=()=>{clearTimeout(wrote);wrote=null;const k=key(header(text,'K')?.text);onchange?.({abc:text,notes:unpackNotes(rows),title:titled(text),...onrenotate&&{made:{abc:origin.abc,notes:unpackNotes(origin.rows),fixes:origin.fixes}},guesses,meter:metreOf(text),mode:keyWord(k)})}
 /** The key is a guess until someone picks or keeps it. */
 const unsettled=()=>guesses?.[0]?.[1]<.7&&keyText(key(guesses[0][0]))===keyText(key(header(text,'K')?.text))
 function labels(){
  const k=key(header(text,'K')?.text),m=metreOf(text),t=q('.sc-title')
  q('[data-do="panel:key"]').innerHTML='<span class="sr">Key: </span>'+'<span class="sc-full">'+esc(keyName(k))+'</span><span class="sc-slim">'+esc(brief(k))+'</span>'+(unsettled()?'<b class="sc-odd">?<span class="sr"> A guess</span></b>':'')+icon('open',15);q('[data-do="panel:metre"]').innerHTML='<span class="sr">Metre: </span>'+'<span class="sc-time">'+esc(m)+'</span>'+icon('open',15)
  if(document.activeElement!==t)t.value=titled(text)
  q('[data-do=undo]').disabled=!step;q('[data-do=redo]').disabled=step>=past.length-1
  q('.sc-beat').innerHTML=beatName(m)
 }

 /* Notes */
 const parts=t=>/^(\^\^?|__?|=)?([A-Ga-g])([,']*)/.exec(t.pitch)
 function edit(what,arg){
  const list=chosen();if(!list.length)return
  const near=()=>{const all=tokens(text);let i=all.indexOf(list[0]);while(i>=0&&all[i].k!=='n')i--;const m=i>=0&&parts(all[i]);return m?posOf(m[2],m[3]):6}
  let edits=[],go
  const pitch=f=>{for(const t of list){if(t.k==='r'){if(what==='letter')edits.push([t.s,t.pitch.length,f('',near())]);continue}edits.push([t.s,t.pitch.length,t.pitch.replace(pitchAt,(_,a,l,o)=>f(a||'',posOf(l,o)))])}}
  if(what==='step')pitch((_,p)=>posText(p+arg))
  else if(what==='letter')pitch((_,p)=>{const d=mod(letters.indexOf(arg)-p,7);return posText(p+(d>3?d-7:d))})
  else if(what==='acc'){const off=list.every(t=>t.k==='r'||parts(t)?.[1]===arg);pitch((_,p)=>(off?'':arg)+posText(p))}
  else if(what==='rest')for(const t of list)edits.push([t.s,t.pitch.length,t.k==='r'?posText(near()):'z'])
  else if(what==='length'||what==='span')for(const t of list){
   if(/^[ZX]/.test(t.pitch))continue
   const [n,d]=length(t.len),v=n/d
   let next=what==='length'?arg:arg==='dot'?(Math.abs(Math.log2(v)%1)<1e-6?v*1.5:v/1.5):arg==='half'?v/2:arg==='double'?v*2:arg>0?spans.find(x=>x>v+1e-6)??v:spans.findLast(x=>x<v-1e-6)??v
   if(next>=1/8&&next<=64){let q=1;while(next*q%1&&q<64)q*=2;if(next*q%1)q=d*2;edits.push([t.s+t.pitch.length,t.len.length,lengthText(Math.round(next*q),q)])}
  }
  else if(what==='insert'){const t=list.at(-1);go=change([[t.e,0,(t.k==='r'?posText(near()):t.pitch)+t.len]],{to:sel});if(go)go=[t.e,go[1]]}
  else if(what==='delete')for(const t of list){
   const s=t.s-(/(?:![^!\n]*!|\{[^}\n]*\}|"[^"\n]*"|[~.uvT])+$/.exec(text.slice(Math.max(0,t.s-60),t.s))?.[0].length||0),e=t.e+(text[t.e]==='-'?1:0)
   edits.push([s,e-s,''])
  }
  if(what!=='insert')go=change(edits)
  if(!go)return
  if(what==='delete'){const all=tokens(text).filter(sounding),i=Math.min(all.length-1,first(all,t=>t.s>=edits[0][0])),t=all[i];anchor=t;return t?select(t.s,t.e):select(null)}
  const now=tokensIn(text,go[0],go[1]).filter(t=>t.s>=go[0]||t.e<=go[1]);if(!now.length)return
  trust(now[0].s,now.at(-1).e);anchor=now[0];select(now[0].s,now.at(-1).e)
  if(now.length===1&&now[0].k!=='r'&&(!audio||audio.paused))blip(sound(text,now[0]))
 }
 const rewrite=(edits,msg)=>{if(change(edits)){select(null);if(msg)say(msg)}}

 /* Panels */
 function draw(){
  const host=q('.sc-panel'),k=key(header(text,'K')?.text);host.hidden=!panel
  box.querySelectorAll('[data-do^="panel:"]').forEach(b=>b.setAttribute('aria-expanded',b.dataset.do==='panel:'+panel))
  const act=(d,t,s,cls='')=>'<button type="button" class="sc-act '+cls+'" data-do="'+d+'"><b>'+t+'</b><small>'+s+'</small></button>',pick=(id,label,list,v)=>'<label>'+label+'<select data-pick="'+id+'">'+list.map(([a,b])=>'<option value="'+esc(a)+'"'+(a===v?' selected':'')+'>'+esc(b)+'</option>').join('')+'</select></label>'
  if(panel==='key'){
   const root=letters[k.root]+k.acc
   // Alternatives that share most of their notes. The right key is nearly always among them.
   const likely=unsettled()?[...new Map([...guesses,[letters[k.root]+k.acc+(k.mode[1]==='major'?'mixolydian':'')]].map(g=>{const k=key(g[0]);return [keyText(k),k]})).entries()]:[]
   host.innerHTML=(likely.length?'<div class="sc-likely"><p>This key is a guess. Which note does the tune come home to?</p>'+likely.map(([t,k],i)=>'<button type="button" class="sc-b" data-do="likely:'+esc(t)+'">'+(i?'':'Keep ')+esc(keyName(k))+'</button>').join('')+'</div>':'')+'<div class="sc-picks">'+pick('root','Key',[...new Set([...tonics,root])].map(t=>[t,pretty(t)]),root)+pick('mode','Mode',modes.map(m=>[m[0],m[1]]),k.mode[0])+'</div><p class="sc-tip">Choose a key or mode. You can then write the same notes in it, or move the tune to it.</p><div class="sc-acts">'+act('respell','','')+act('move','','')+'</div>'+
   '<div class="sc-shift" role="group" aria-label="Transpose"><span>Move all notes</span>'+tool('shift:-12','Down an octave','−8ve')+tool('shift:-1','Down a semitone','−1')+tool('shift:1','Up a semitone','+1')+tool('shift:12','Up an octave','+8ve')+'</div>'
   aim()
  }
  if(panel==='metre'){
   const m=same(metreOf(text)),edited=origin.fixes?.length||text!==origin.abc
   host.innerHTML='<div class="sc-picks">'+pick('metre','Metre',[...new Set([...metres,m])].map(x=>[x,x]),m)+'</div><div class="sc-acts">'+
   (onrenotate?act('rebar','Write out again','Bar lines are worked out afresh from the recording.'+(edited?' Notes you changed, added or deleted stay that way. Lengths you changed are worked out again.':''),'sc-main-act'):'')+act('meter','Change the signature only','Notes and bar lines stay where they are')+'</div>'+
   (onrenotate?'<div class="sc-shift" role="group" aria-label="Move every bar line by a quaver"><span>Bar lines in the wrong place? Move them a quaver</span>'+tool('slide:-1','Bar lines a quaver earlier',glyph('prev')+'Earlier')+tool('slide:1','Bar lines a quaver later','Later'+glyph('next'))+'</div>':'')
  }
  if(panel==='export')host.innerHTML='<div class="sc-acts sc-files">'+act('file:abc','ABC file','For other music apps')+act('file:copy','Copy ABC','Paste it anywhere')+act('file:midi','MIDI','To play or arrange')+act('file:svg','Picture','Sheet music as SVG')+act('file:print','Print','Or save as PDF')+'</div>'
 }
 const picked=id=>q('[data-pick='+id+']')?.value
 const aimed=()=>key(picked('root')+picked('mode'))
 function aim(){
  if(panel!=='key')return
  const from=key(header(text,'K')?.text),to=aimed(),same=keyText(to)===keyText(from),n=mod(to.pc-from.pc+5,12)-5,set=(d,t,s,off)=>{const b=q('[data-do='+d+']');b.innerHTML='<b>'+esc(t)+'</b><small>'+esc(s)+'</small>';b.disabled=off}
  q('.sc-acts').hidden=same;q('.sc-tip').hidden=!same
  set('respell','Write in '+keyName(to),'Every note sounds the same. Only the signature and accidentals change.',same)
  set('move','Transpose to '+keyName(to),n?'Every note moves '+(n>0?'up ':'down ')+Math.abs(n)+(Math.abs(n)===1?' semitone.':' semitones.'):'Choose another key note to move the tune.',!n)
 }
 const deeds={
  play:()=>perf.on?perf.stop():begin(),record:listen,undo:()=>travel(-1),redo:()=>travel(1),
  prev:()=>walk(-1),next:()=>walk(1),up:()=>edit('step',1),down:()=>edit('step',-1),
  flat:()=>edit('acc','_'),natural:()=>edit('acc','='),sharp:()=>edit('acc','^'),
  shorter:()=>edit('span','half'),longer:()=>edit('span','double'),rest:()=>edit('rest'),insert:()=>edit('insert'),delete:()=>edit('delete'),
  panel(k){panel=panel===k?'':k;draw()},
  respell(){const k=aimed();rewrite(rekey(text,{to:keyText(k)}),'Written in '+keyName(k)+'. It sounds the same.');draw()},
  move(){const from=key(header(text,'K')?.text),k=aimed(),n=mod(k.pc-from.pc+5,12)-5;rewrite(rekey(text,{semis:n,to:keyText(k)}),'Transposed to '+keyName(k)+'.');draw()},
  likely(t){const k=key(t),now=key(header(text,'K')?.text);guesses=null;if(keyText(k)===keyText(now)){tell();panel='';labels();draw()}else{panel='';rewrite(rekey(text,{to:keyText(k)}),'Written in '+keyName(k)+'. It sounds the same.');draw()}},
  shift(n){const at=scroll.scrollTop;rewrite(rekey(text,{semis:+n}));scroll.scrollTop=at;draw()},
  meter(){const v=picked('metre');rewrite(setField(text,'M',v),'Marked '+v+'. The bar lines have not moved.');draw()},
  rebar(){
   const v=picked('metre'),b=q('[data-do=rebar]');b.classList.add('sc-busy');b.querySelector('b').textContent='Writing it out in '+v+'…'
   return deeds.again({meter:v},'Written out in '+v+'.')
  },
  slide(d){
   const m=metreAt(0),bar=m&&Math.round(8*m[0]/m[1]);if(!bar)return
   return deeds.again({meter:m.join('/'),pickup:mod(upbeat()+ +d,bar)},'Every bar line is a quaver '+(d>0?'later.':'earlier.'),'metre')
  },
  async again(o,msg,stay=''){
   const k=key(header(text,'K')?.text)
   q('.sc-panel').querySelectorAll('button').forEach(b=>b.disabled=true)
   const seen=text
   try{
    const r=await onrenotate({...o,mode:k.none?undefined:keyWord(k),abc:text,notes:unpackNotes(rows),made:origin&&{abc:origin.abc,notes:unpackNotes(origin.rows),fixes:origin.fixes}})
    if(dead)return
    if(text!==seen)return draw()
    if(!r?.abc)throw Error('notate')
    const name=header(text,'T')?.text,edited=text!==origin.abc||r.fixes?.length,t=splice(r.abc,packNotes(r.notes),[...name!=null?setField(r.abc,'T',name):[],...o.meter!==r.meter?setField(r.abc,'M',o.meter):[]])
    // Notes that were checked by hand stay checked.
    const right=new Set();for(let i=0;i<rows.length;i+=W)if(!rows[i+5])right.add(rows[i+2]+':'+rows[i+4])
    for(let i=0;i<t.rows.length;i+=W)if(right.has(t.rows[i+2]+':'+t.rows[i+4]))t.rows[i+5]=0
    panel=stay;sel=null;origin={abc:t.text,rows:t.rows,fixes:r.fixes};commit(t.text,t.rows,{to:null});draw()
    say(msg+(r.lost?' '+(r.lost===1?'One change of yours':r.lost+' of your changes')+' could not be kept.':edited&&r.fixes?.length?' Your changes to the notes were kept.':''),true)
   }catch(e){if(!dead){console.warn(e);draw();say('It could not be written out like that. Nothing has changed.')}}
  },
  file:k=>send(k),
  show(s,e){
   if(s){const t=tokensIn(text,+s,+s+1)[0];anchor=t;select(+s,+e);return void view.find(+s,+e)[0]?.x.node.scrollIntoView({block:'center'})}
   const x=view.problems()[0];if(x){area.focus();area.setSelectionRange(x.at,x.end);reveal(x.at);sel={s:x.at,e:x.end};view.show(x.at)}},
  doubt(){
   const v=doubts(),c=sel?.s??-1,at=v.find(s=>s>c)??v[0],t=at!=null&&tokensIn(text,at,at+1).find(sounding);if(!t)return
   anchor=t;select(t.s,t.e,{sound:true})
   view.find(t.s,t.e)[0]?.x.node.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
  },
  sure(){const t=chosen()[0];trust(t.s,t.e);view.stamps();tell();doubts().length?deeds.doubt():marks()},
  retry(){q('.sc-fail').remove();load()}
 }
 const slug=()=>titled(text).replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,60)||'tune'
 async function send(k){
  const out=(blob,ext)=>{const name=slug()+'.'+ext;if(onexport?.(ext,blob,name)!==true)save(blob,name)}
  try{
   if(k==='abc')out(new Blob([text],{type:'text/vnd.abc'}),'abc')
   if(k==='copy'){
    try{await navigator.clipboard.writeText(text)}catch{area.focus();area.select();if(!document.execCommand('copy'))throw Error('copy')}
    say('ABC copied.')
   }
   if(k==='midi'){
    const A=await engraver(),src=solid(header(text,'Q')?text:patch(text,setField(text,'Q',(compound(metreOf(text))?'3/8':'1/4')+'='+bpm)))
    const [bytes]=[A.synth.getMidiFile(src,{midiOutputType:'binary',chordsOff:true})].flat();out(new Blob([bytes],{type:'audio/midi'}),'mid')
   }
   if(k==='svg')out(new Blob([await picture(text)],{type:'image/svg+xml'}),'svg')
   if(k==='print')await paper(text)
  }catch(e){console.warn(e);say(k==='copy'?'Copying is blocked here. Select the text and copy it yourself.':'That could not be made. Try again.')}
 }

 /* Input */
 box.addEventListener('click',e=>{
  const b=e.target.closest('[data-do]');if(!b)return
  const [k,...v]=b.dataset.do.split(':');deeds[k](...v)
 })
 // Keep the keyboard on the notes while their buttons are used.
 q('.sc-notes').addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault()})
 box.addEventListener('change',e=>{const p=e.target.dataset.pick;if(p==='metre'){const b=q('[data-do=rebar]');if(b)b.disabled=e.target.value==='3/8'}else if(p)aim()})
 q('.sc-tempo input').addEventListener('input',e=>{bpm=+e.target.value;q('.sc-tempo output').textContent=bpm;perf.bpm=bpm})
 q('.sc-title').addEventListener('input',e=>change(setField(text,'T',plain(e.target.value)||null),{kind:'title'}))
 q('.sc-title').addEventListener('blur',labels)
 q('.sc-title').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur()})
 area.addEventListener('input',()=>{
  const [x]=diff(text,area.value,area.selectionEnd);if(!x)return
  const r=splice(text,rows,[x]);commit(r.text,r.rows,{kind:'typing',to:{s:area.selectionStart,e:area.selectionEnd}});trust(x[0],x[0]+x[2].length)
 })
 area.addEventListener('beforeinput',e=>{if(/^history/.test(e.inputType)){e.preventDefault();travel(e.inputType==='historyUndo'?-1:1)}})
 area.addEventListener('scroll',()=>pre.scrollTop=area.scrollTop,{passive:true})
 const caret=()=>{
  if(quietly||document.activeElement!==area||sel&&sel.s===area.selectionStart&&sel.e===area.selectionEnd)return
  sel={s:area.selectionStart,e:area.selectionEnd};marks();const t=chosen()[0];anchor=t;if(t&&!perf.on&&(!audio||audio.paused))view.show(t.s)
 }
 document.addEventListener('selectionchange',caret);area.addEventListener('selectionchange',caret);area.addEventListener('keyup',caret);area.addEventListener('pointerup',()=>setTimeout(caret))
 box.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&!e.altKey&&/^[zy]$/i.test(e.key)){e.preventDefault();travel(e.shiftKey||e.key==='y'?1:-1)}
 })
 pages.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const k=e.key,on={ArrowLeft:()=>walk(-1,e.shiftKey),ArrowRight:()=>walk(1,e.shiftKey),ArrowUp:()=>edit('step',e.shiftKey?7:1),ArrowDown:()=>edit('step',e.shiftKey?-7:-1),
   Delete:()=>edit('delete'),Backspace:()=>edit('delete'),Enter:()=>edit('insert'),i:()=>edit('insert'),z:()=>edit('rest'),r:()=>edit('rest'),'.':()=>edit('span','dot'),'/':()=>edit('span','half'),'*':()=>edit('span','double'),
   '+':()=>edit('span',1),'-':()=>edit('span',-1),'^':()=>edit('acc','^'),'#':()=>edit('acc','^'),_:()=>edit('acc','_'),'=':()=>edit('acc','='),
   ' ':()=>audio&&!perf.on?listen():deeds.play(),Escape:()=>perf.on?perf.stop():select(null),
   Home:()=>{sel=null;walk(1)},End:()=>{sel=null;walk(-1)}}[k]||(/^[a-g]$/i.test(k)?()=>edit('letter',k.toUpperCase()):/^[1-9]$/.test(k)?()=>edit('length',+k):null)
  if(!on)return
  e.preventDefault();on()
 })
 const hold=()=>held=performance.now()+4000
 scroll.addEventListener('wheel',hold,{passive:true});scroll.addEventListener('touchmove',hold,{passive:true})
 async function load(){
  try{A=await engraver();if(dead)return;box.classList.remove('sc-off-line');view.start(A);clearTimeout(checking);checking=setTimeout(check,300)}
  catch{if(!dead&&!q('.sc-fail'))pages.insertAdjacentHTML('beforebegin',failed)}
 }
 area.value=text;faces();refresh();cancelAnimationFrame(queued);render()
 if(globalThis.ABCJS)view.start(globalThis.ABCJS)
 load()
 return {
  get abc(){return text},get notes(){return unpackNotes(rows)},
  set({abc,notes=[],made}){perf.stop();open(abc,notes,made);panel='';draw();refresh();view.clear();view.set(text);marks();requestAnimationFrame(()=>view.stamps())},
  play:begin,stop(){perf.stop();if(snip)audio.pause()},
  svg:()=>picture(text),print:()=>paper(text),
  /** Report changes that are still waiting to be reported. */
  flush(){if(wrote)tell()},
  destroy(){
   if(dead)return
   if(wrote)tell()
   dead=true;perf.stop();if(snip)audio.pause();cancelAnimationFrame(frame);clearTimeout(checking);view.destroy()
   if(audio)for(const k in listening)audio.removeEventListener(k,listening[k])
   document.removeEventListener('selectionchange',caret);if(canLight())names.forEach(n=>CSS.highlights.delete(n));box.remove()
  }
 }
}
