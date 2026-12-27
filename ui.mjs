/** Shared formatting and dialog helpers. */
export const $=s=>document.querySelector(s), dialog=$('dialog')
export const esc=v=>String(v??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';')
export const cap=v=>v.replace(/(^|\s)\p{L}/gu,s=>s.toUpperCase()).replace(/\bO['’]\p{L}/gu,s=>s.toUpperCase())
export const tuneName=t=>cap(t.replace(/^(.+), (The|A|An)$/i,'$2 $1'))
export const mode=m=>m?.replace(/^([A-G][#b]?)(major|minor|dorian|mixolydian)$/i,(_,k,n)=>k.replace('#','♯').replace('b','♭')+' '+n.toLowerCase())
/** Dance and key, such as Slip jig · E minor. */
export const facts=t=>[t.dance&&t.dance[0].toUpperCase()+t.dance.slice(1),mode(t.mode)].filter(Boolean).join(' · ')
export const clock=s=>{s=Math.max(0,Math.floor(s));const h=Math.floor(s/3600),m=Math.floor(s/60)%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s%60).padStart(2,'0')}
export const when=d=>new Date(d).toLocaleString('en-IE',{day:'numeric',month:'short',year:new Date(d).getFullYear()===new Date().getFullYear()?undefined:'numeric',hour:'2-digit',minute:'2-digit'})
export const pitch=m=>[['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][(m%12+12)%12],Math.floor(m/12)-1]
export const signed=n=>(n>0?'+':n<0?'−':'')+Math.abs(n)
export const plural=(n,one,many=one+'s')=>n.toLocaleString('en-IE')+' '+(n===1?one:many)
const icons={
 listen:'M3 10v4m4-8v12M12 3v18m5-15v12m4-8v4',
 sessions:'M3 5a2 2 0 012-2h5l3 3h6a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z M3 10h18',
 tunes:'M9 17V6l12-3v12M9 10l12-3M9 17a3.5 3 0 11-7 0 3.5 3 0 017 0M21 15a3.5 3 0 11-7 0 3.5 3 0 017 0',
 settings:'M3 6h4m4 0h10M3 18h10m4 0h4M7 6a2 2 0 104 0 2 2 0 10-4 0m6 12a2 2 0 104 0 2 2 0 10-4 0M3 12h12m4 0h2m-6 0a2 2 0 104 0 2 2 0 10-4 0',
 mic:'M8 6a4 4 0 018 0v6a4 4 0 01-8 0zM5 11v1a7 7 0 0014 0v-1M12 19v3M9 22h6',
 upload:'M12 16V3M7 8l5-5 5 5M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4',
 play:'M7 4L20 12 7 20Z',stop:'M5 5h14v14H5Z',x:'M6 6l12 12M6 18L18 6',
 back:'M20 12H4M10 6l-6 6 6 6',right:'M9 5l7 7-7 7',lock:'M6 10h12v11H6zM8 10V7a4 4 0 018 0v3M12 14v3',
 tick:'M4 13l5 5L20 6',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
 search:'M18 10a8 8 0 11-16 0 8 8 0 0116 0m-2 6 6 6',mark:'M6 3h12v18l-6-4-6 4z',
 down:'M12 3v13m-5-5l5 5 5-5M4 17v4h16v-4',
 pause:'M8 5v14M16 5v14',edit:'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4',bin:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
 open:'M6 9l6 6 6-6',plus:'M12 5v14M5 12h14',minus:'M5 12h14',warn:'M12 3L22 20H2zM12 10v4M12 17v.1',
 loop:'M4 11V9a3 3 0 013-3h12m-4-4l4 4-4 4M20 13v2a3 3 0 01-3 3H5m4 4l-4-4 4-4',
 score:'M3 5h18M3 9h18M3 13h18M3 17h18M9 17a2.5 2 0 11-5 0 2.5 2 0 015 0V3'}
export function icon(k,n=20){return '<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="'+(['play','stop'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'}
export const btn=(a,t,i='',cls='btn')=>'<button class="'+cls+'" data-act="'+a+'">'+(i?icon(i):'')+t+'</button>'
/** Confidence as a word and a bar. Never show a number. */
export const sure=c=>'<span class="sure '+esc((c.label||'Weak').toLowerCase())+'"><b>'+esc(c.label||'Weak')+'</b><i aria-hidden="true"><i style="width:'+Math.round(Math.max(.05,Math.min(1,c.confidence||0))*100)+'%"></i></i></span>'
/** Handlers for data-act="name:argument:…". Views add their own. */
export const acts={}
/** Mark the section of the app that is open. */
export const lit=k=>document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+k)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')})
export const go=hash=>{if(location.hash===hash)dispatchEvent(new Event('hashchange'));else location.hash=hash}
export const close=()=>dialog.close()
export function modal(t,s){dialog.innerHTML='<div class="row"><h2>'+esc(t)+'</h2><button class="icon" data-act="close" aria-label="Close">'+icon('x')+'</button></div>'+s;if(!dialog.open)dialog.showModal()}
let timer
export function notice(msg){let n=$('.notice');n.textContent=msg;n.hidden=false;clearTimeout(timer);timer=setTimeout(()=>n.hidden=true,4800)}
