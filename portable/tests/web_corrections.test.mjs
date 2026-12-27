/** Hand corrections that must survive writing a recording out again. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {fixes,corrected} from '../../web/corrections.mjs'
// Eight even notes, as [first frame, last frame, pitch, length].
const tune=[62,64,66,67,69,71,73,74].map((m,i)=>[i*40,i*40+38,m,1]),events=tune.map(n=>n.slice(0,3)),edit=(i,...put)=>tune.toSpliced(i,1,...put)
const after=now=>corrected(events,[],fixes(tune,now)).events
test('an untouched sheet asks for nothing',()=>{assert.deepEqual(fixes(tune,tune.map(n=>[...n])),[]);assert.deepEqual(after(tune),events)})
test('a changed pitch keeps its time',()=>assert.deepEqual(after(edit(3,[120,158,68,1])),events.toSpliced(3,1,[120,158,68])))
test('a deleted note leaves a gap',()=>assert.deepEqual(after(edit(3)),events.toSpliced(3,1)))
test('a note added by hand gets time of its own',()=>{
 const got=after([...tune.slice(0,4),[null,null,76,1],...tune.slice(4)])
 assert.deepEqual(got.map(e=>e[2]),[62,64,66,67,76,69,71,73,74])
 assert(got.every((e,i)=>e[1]-e[0]>=20&&(!i||e[0]>=got[i-1][1])),JSON.stringify(got))
})
test('a repeat of the same pitch is marked as struck again',()=>{
 const r=corrected(events,[],fixes(tune,edit(3,[120,158,66,1])))
 assert(r.strikes.some(([t])=>Math.abs(t-120)<6));assert.equal(r.events.length,8)
})
