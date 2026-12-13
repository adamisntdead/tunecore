// A small, seeded landscape drawn in layers from the distant peaks forward.
export function landscape(){
let seed=1657
function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
const path=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>'
const line=(color,d,width=1)=>'<path fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" d="'+d+'"/>'
const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>'
function grass(x,y,w,n,c){let d='';for(let j=0;j<n;j++){
let a=x+w*rnd(),b=y+rnd()*18,h=1+9*rnd()
d+='M'+a+' '+b+'l'+(-2+4*rnd())+' -'+h+'l3 '+h
}return path(c,d)}
function woods(x,y,w,h,n,c){
let s=''
for(let i=0;i<n;i++){
 let a=x+rnd()*w,b=y+Math.sin((a-x)*0.07)*3+rnd()*8,r=h*(.2+.65*rnd())
 s+=dot(a,b,r,c)
}return s
}
function tree(x,y,h,c){
let s=line(c,'M0 0Q1 -22 -3 -48 M0 -13l12 -21M0 -19l-15 -15',3)
for(let j=0;j<20;j++){let a=rnd()*Math.PI*2,r=14*rnd();s+=dot(Math.cos(a)*r,Math.sin(a)*r*1.35-45,4+10*rnd(),c)}
return '<g transform="translate('+x+' '+y+') scale('+h/70+')">'+s+'</g>'
}
function house(x,y,k){
let s=path('#fff0c2','M0 0V-24L14 -44H80L96 -24V0Z')+path('#e5b884','M0 0V-24L14 -44L28 -24V0Z')
s+=path('#2b4033','M-4 -23L13 -47H82L99 -23H27L13 -42L1 -23M31 -37V-54H39V-37M75 -37V-52H82V-37')
s+=path('#233f32','M8 -19h8v9H8zM36 -18h8v10h-8zM75 -18h8v10h-8z')+path('#b94e30','M54 -20h11V0H54z')
return '<g transform="translate('+x+' '+y+') scale('+k+')">'+s+'</g>'
}
let s='<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#f8eaca"/><stop offset=".48" stop-color="#fce8b3"/><stop offset="1" stop-color="#ffc589"/></linearGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".67" numOctaves="3" stitchTiles="stitch"/></filter></defs>'
s+=path('url(#sky)','M0 0h1200v520H0z')
s+='<ellipse class="sun" cx="220" cy="192" rx="69" ry="69" fill="#f69a59"/>'
s+=path('#fff3d4','M0 98Q70 83 105 93Q136 67 179 95L324 105L0 108 M830 127L985 113Q1018 93 1056 109Q1116 79 1200 100V131 M134 156l188 -9 79 13 M773 178l121 -12 107 7')
s+=path('#e9c792','M0 215L78 178L167 222L225 210L319 245L417 204L545 255L730 244L843 219L934 173L966 178L991 163L1034 178L1107 144L1200 170V350H0')
s+=path('#a5b597','M0 191L72 208L135 193L191 228L304 232L385 257L480 240L609 282L757 262L833 243L888 217L940 226L981 212L1103 166L1200 149V355H0')
s+=path('#809d83','M0 202Q105 209 175 243L250 253L352 281L411 264L495 293L674 289L753 268L875 258L1007 217L1085 229L1200 165V364H0')
s+=path('#f2d89e','M0 285Q304 279 540 293T1200 276V470H0')
for(let i=0;i<78;i++){let x=rnd()*1200,y=292+rnd()*100;s+=line(i%2?'#ffebc1':'#c3ba86','M'+x+' '+y+'h'+(rnd()*63),1.2)}
s+=path('#548270','M0 219Q85 226 198 268Q252 279 368 298L400 304H0M1200 187L1090 228Q1010 235 868 283L781 300H1200')
s+=path('#b7bb72','M1200 225C1050 243 1002 289 910 301L700 340L1200 411 M0 247C132 252 195 302 325 319L500 384H0')
s+=path('#8f9e59','M0 258Q112 272 242 314L158 307L219 344L0 332M1200 260L1067 270L984 311L1200 283')
s+=path('#5e8253','M1200 271Q1128 282 1031 306Q931 316 814 350L1200 403M0 281L152 303L272 354H0')
s+=woods(970,295,115,13,48,'#396449')+tree(1095,292,60,'#235643')+tree(1126,296,88,'#17493b')+tree(1163,300,58,'#2d593e')
s+=house(958,307,.55)+house(1010,304,.80)
s+=path('#abb151','M1200 303Q1093 287 981 314L752 384L1200 431')
s+=path('#f4d296','M1037 303C972 319 1010 327 1052 335Q1130 348 990 391L1067 387Q1158 345 1067 333C1025 327 992 319 1043 303')
s+=woods(4,288,100,14,60,'#244d3b')+tree(96,308,80,'#295843')+tree(55,302,110,'#1c503e')+tree(140,321,56,'#396544')
s+=path('#3c744f','M0 303C100 292 211 354 376 347Q486 343 526 379H0M1200 319Q1087 337 976 367Q829 356 696 379H1200')
s+=path('#24563e','M0 334Q171 317 356 375L515 362L719 352L871 376Q958 399 1200 329V520H0')
s+=path('#133f35','M0 370Q126 348 250 372T476 376Q621 338 839 383T1200 347V520H0')
for(let i=0;i<6;i++)s+=woods(i*214,401+26*Math.sin(i),196,18,42,'#133f35')
s+=path('#0e352e','M0 418Q120 390 315 453T713 453Q1010 479 1200 396V520H0')
for(let i=0;i<5;i++){let x=[0,146,304,903,1080][i];s+=grass(x,418+19*Math.sin(i),151,76,'#214a35')}
for(let i=0;i<60;i++){let x=rnd()*286;if(i%2)x=1200-x;let y=430+rnd()*92;s+=line('#6d8145','M'+x+' '+y+'l-3 -18',1)+dot(x-3,y-18,1+rnd()*2.2,i%3?'#edb75f':'#e98b52')}
for(let [x,y,a] of [[964,69,1],[1005,44,.68],[1040,65,.5],[338,180,.43],[309,161,.62]])s+='<g transform="translate('+x+' '+y+') scale('+a+')">'+path('#294d41','M-17 -5Q-4 -5 0 1Q7 -7 18 -6Q6 -4 0 6Q-5 -2 -17 -5')+'</g>'
s+='<rect width="1200" height="520" filter="url(#grain)" opacity=".15" style="mix-blend-mode:multiply"/>'
return '<svg class="land" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 1200 520" preserveAspectRatio="none">'+s+'</svg>'
}
