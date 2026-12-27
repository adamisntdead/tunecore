/** Settings dialog: catalogue, appearance, storage and credits. */
import {call} from './client.mjs'
import {erase} from './store.mjs'
import {$,acts,btn,esc,modal,notice} from './ui.mjs'
import {book,booted,offer} from './views-catalogue.mjs'
const looks={auto:'Match device',light:'Light',dark:'Dark'}
const look=()=>{try{return localStorage.getItem('tunecore-look')||'auto'}catch{return 'auto'}}
export function dress(){
 const v=look();if(v==='auto')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=v
 const dark=v==='dark'||v==='auto'&&matchMedia('(prefers-color-scheme:dark)').matches
 $('meta[name=theme-color]').content=dark?'#10201b':'#faf9f2'
 dispatchEvent(new Event('look'))
}
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',dress)
const cat=()=>book.info?'<p>'+book.info.settings.toLocaleString('en-IE')+' settings on this device. Works offline.</p>'+btn('uninstall','Remove catalogue','','quiet'):offer('Needed to name tunes. Samples and transcription work without it.')
acts.prefs=async()=>{
 await booted.catch(()=>{})
 const [space,info]=await Promise.all([navigator.storage?.estimate?.().catch(()=>null),call('info').catch(()=>null)])
 modal('Settings','<section><h3>Tune catalogue</h3><div id="cat">'+cat()+'</div></section>'+
 '<section><h3>Appearance</h3><fieldset class="switch small"><legend class="sr">Appearance</legend>'+Object.entries(looks).map(([v,t])=>'<label><input type="radio" name="look" value="'+v+'"'+(look()===v?' checked':'')+'><span>'+t+'</span></label>').join('')+'</fieldset></section>'+
 '<section><h3>Your data</h3><p>Recordings are analysed in this browser and never uploaded. Saved sessions and repertoire stay on this device'+(space?.usage?', using about '+Math.max(1,Math.round(space.usage/1e6))+' MB'+(book.info?' with the catalogue':''):'')+'. Clearing site data removes them. Ask before you record other people.</p>'+btn('erase','Erase everything','bin','quiet danger')+'</section>'+
 '<section class="credits"><h3>Credits</h3><p>TuneCore'+(info?.version?' '+esc(info.version):'')+' · <a href="https://github.com/adamisntdead/tunecore/tree/delivery">Source</a></p>'+
 '<p>Catalogue from <a href="https://github.com/TomWyllie/folkfriend">FolkFriend</a>, using <a href="https://github.com/adactio/TheSession-data">The Session contributors</a>. <a href="https://github.com/adactio/TheSession-data/blob/main/LICENSE.md">Contents terms and ODbL</a>. <a href="https://folkfriend-app-data.web.app/folkfriend-non-user-data.json">Source data</a>.</p>'+
 '<p>Notation by <a href="https://www.abcjs.net">abcjs</a>, © Paul Rosen and Gregory Dyke, <a href="./ABCJS-LICENSE">MIT licence</a>. Type: <a href="./fonts/fraunces-LICENSE.txt">Fraunces</a> and <a href="./fonts/dm-sans-LICENSE.txt">DM Sans</a>, SIL Open Font Licence.</p></section>')
}
book.addEventListener('change',()=>{const el=$('#cat');if(el)el.innerHTML=cat()})
document.addEventListener('change',e=>{if(e.target.name==='look'){try{localStorage.setItem('tunecore-look',e.target.value)}catch{};dress()}})
acts.erase=async()=>{
 if(!confirm('Erase every recording, your repertoire and the catalogue from this device? This cannot be undone.'))return
 try{await erase();try{localStorage.clear()}catch{};location.hash='#listen';location.reload()}catch(e){console.error(e);notice('Could not erase everything. Try again.')}
}
