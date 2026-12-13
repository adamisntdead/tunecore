// Short arrangements of traditional tunes. Hyphens extend the last pitch.
export const tunes=[
 ["The Kesh Jig","Jig","G major","6/8", "G-GGAB A-AA Bd edd gdd edB dBA G-GGAB A-AA Bd edd gdB AGF G--","B-BdBd ege dBA B-BdBd ege g-a bgb aga bgb gdd edd gdB AGF G--"],
 ["Cooley’s Reel","Reel","E minor","4/4","EBBA B-EB B-E B AGFD EBBA Bdef gfed B-AF EBBA B-EB B-E B AGFD E-EF GABc d-B A GFE D","B-ce f-ef gfaf ef d- B-ce f-ef gfed B-AF B-ce f-ef gfaf e-fg afec dBAF G-BA GFED"],
 ["The Silver Spear","Reel","D major","4/4","FA-A BAFA dfed B-Ad FA-A BAFA dfed B-AF G-BG F-AF GBAG F-Ad FA-A BAFA dfed B-AF","d-fa afbf afef dB-A d-fa afbf afed B-AF d-fa afbf afef dB-A G-BG F-AF dfed B-AF"]
]
const notes={D:62,E:64,F:66,G:67,A:69,B:71,c:73,d:74,e:76,f:78,g:79,a:81,b:83}
export function phrases(i){
 return tunes[i].slice(4).map(s=>Array.from(s.replaceAll(' ',''),x=>notes[x]||0))
}
export function demo(i){
 const parts=phrases(i),step=i===0?.178:.159
 const pcm=new Float32Array(Math.ceil(12000*step*parts[0].length*2))
 let j=0
 for(const part of parts){
 for(let k=0;k<part.length;k++,j++){
  if(!part[k])continue
  let n=1;while(part[k+n]===0)n++
  const start=Math.round(12000*step*j),len=Math.round(12000*step*n)
  const f=440*2**((part[k]-69)/12)
  for(let l=0;l<len;l++){
   let t=l/12000,p=2*Math.PI*f*t+.08*Math.sin(32*t)
   let wave=Math.sin(p)+.37*Math.sin(2*p)+.19*Math.sin(3*p)+.11*Math.sin(4*p)
   pcm[start+l]=.33*wave*Math.min(1,l/126,(len-l)/146)*Math.exp(-1.15*t)
  }
 }}
 return pcm
}
