/** node --test portable/tests/   Needs a built engine, or TUNECORE_WASM. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {worker,wasm} from './harness.mjs'
const s=(tune_id,meter,mode,dance,abc,contour)=>({tune_id,meter,mode,dance,abc,contour})
const line='ttttvvxxxxvvxxCCAAtttt'
const book={settings:{
 10:s('10','9/8','Eminor','slip jig','B2E G2E F3|\r\nB2E G2E FED|',line),11:s('10','9/8','Edorian','slip jig','|:B2E GFE F3:|',line+'xx'),
 7:s('7','6/8','Gmajor','jig','GAB|:GED|',line),8:s('300','4/4','Ddorian','reel','DEFG',line),9:s('4000','4/4','Dmajor','reel','ABCD',line)},
 aliases:{10:['butterfly, the',"barney's goat",'eitil im'],7:['kesh, the','the kesh jig','castle, the'],300:["cooley's",'ríl na tulaí'],4000:["butter market, the"]}}
test('catalogue worker',{skip:!existsSync(wasm)&&'engine not built'},async t=>{
 const w=await worker(book),{call,store,net}=w
 t.after(w.close)
 const fails=(p,message)=>assert.rejects(p,{message})
 assert.equal(await call('restore'),null)
 await fails(call('tune',{tid:'10'}),'sheet_missing')
 await t.test('practice tunes need no catalogue',async()=>{
  const v=await call('tune',{tid:'900001'},null,true)
  assert.equal(v.title,'Cooley’s Reel');assert.equal(v.settings[0].mode,'Eminor')
  assert.match(v.settings[0].abc,/^\|:EBBA/);assert.match(v.settings[0].abc,/\^c/)
  assert.equal((await call('query',{q:'kesh'},null,true))[0].tid,'900000')
 })
 await t.test('install keeps music and every name',async()=>{
  const info=await call('install')
  assert.equal(info.settings,5);assert.equal(info.sheets,true);assert.equal(net.progress.loaded,net.progress.total)
  const v=await call('tune',{tid:'10'})
  assert.deepEqual(v.aliases,["barney's goat",'eitil im']);assert.equal(v.title,'butterfly, the')
  assert.deepEqual(v.settings.map(x=>x.sid),['10','11'])
  assert.deepEqual(v.settings[0],{sid:'10',abc:'B2E G2E F3|\nB2E G2E FED|',meter:'9/8',mode:'Eminor',dance:'slip jig'})
  assert.equal((await call('tune',{tid:'4000'})).title,'butter market, the')
  await fails(call('tune',{tid:'5'}),'tid');await fails(call('tune',{tid:'99999'}),'tid')
 })
 await t.test('search',async()=>{
  const first=async q=>(await call('query',{q}))[0]
  assert.equal((await first('The Butterfly')).tid,'10');assert.equal((await first('the butterfly')).alias,undefined)
  assert.equal((await first('barneys')).alias,"barney's goat")
  assert.equal((await first('ril na tulai')).tid,'300')
  assert.equal((await first('butterfly slip jig')).tid,'10')
  assert.equal((await first("Cooley’s reel")).tid,'300')
  assert.equal((await first('goat barn')).tid,'10')
  assert.equal((await first('coolys')).tid,'300')
  assert.equal((await first('300')).tid,'300')
  assert.deepEqual((await call('query',{q:'butter'})).map(x=>x.tid),['4000','10'])
  assert.equal((await call('query',{q:'butter',limit:1})).length,1)
  assert.deepEqual(await call('query',{q:' '}),[]);assert.deepEqual(await call('query',{q:'zzzzzz'}),[])
 })
 await t.test('offline restart',async()=>{
  net.offline=true;await w.restart()
  assert.equal((await call('restore')).sheets,true);assert.equal((await call('tune',{tid:'7'})).title,'kesh, the')
 })
 await t.test('an installation from before sheets still works and can refresh',async()=>{
  store.delete([...store.keys()].find(k=>k.includes('sheets')))
  net.offline=true;await w.restart()
  const info=await call('restore')
  assert.equal(info.settings,5);assert.equal(info.sheets,false)
  assert.equal((await call('install')).sheets,false)
  await fails(call('tune',{tid:'10'}),'sheet_missing')
  assert.equal((await call('query',{q:'butterfly'}))[0].tid,'10')
  await fails(call('install',{refresh:true}),'catalogue_download')
  assert.equal((await call('find',{q:'kesh'})).length,1)
  net.offline=false
  assert.equal((await call('install',{refresh:true})).sheets,true)
  assert.equal((await call('query',{q:'goat'}))[0].alias,"barney's goat")
 })
 await t.test('a refresh is possible while a recording is being analysed',async()=>{
  await call('start');await call('install',{refresh:true});await call('push',{},new Float32Array(12000));await call('finish')
 })
 await t.test('a catalogue that arrives during a recording waits for its end',async()=>{
  await call('remove');await call('start');net.book=null
  assert.deepEqual(await call('install'),{pending:true});assert.equal(net.book,null)
  await call('push',{},new Float32Array(12000));await call('finish');await call('restore')
  assert.equal(net.book?.settings,5);assert.equal((await call('tune',{tid:'10'})).settings.length,2)
  // Removing it is refused while a recording holds it, and then nothing is lost.
  await call('start');await assert.rejects(call('remove'));assert(store.size>0);await call('cancel')
  assert.equal((await call('restore')).sheets,true);assert.equal((await call('tune',{tid:'10'})).settings.length,2)
 })
 await t.test('full storage and removal',async()=>{
  await call('remove');await fails(call('tune',{tid:'10'}),'sheet_missing')
  net.full=true
  assert.equal((await call('install')).sheets,true);assert.equal((await call('tune',{tid:'10'})).settings.length,2)
  net.full=false;await call('remove')
  net.bytes=Buffer.from('{}');await fails(call('install'),'catalogue_changed');assert.equal(await call('restore'),null)
 })
})
