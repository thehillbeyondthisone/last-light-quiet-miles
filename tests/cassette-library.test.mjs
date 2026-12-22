import test from 'node:test';
import assert from 'node:assert/strict';
import {createCassetteLibrary,cassetteFileId} from '../src/z31/cassetteLibrary.js';

function disk(){const rows=new Map();return{rows,all:async()=>[...rows.values()],put:async row=>rows.set(row.id,row),remove:async id=>rows.delete(id)};}
const tape=(text='music')=>new Blob([text],{type:'audio/wav'});
test('cassette identity follows audio bytes rather than a reused filename',async()=>{
  assert.equal(await cassetteFileId(tape()),await cassetteFileId(tape()));
  assert.notEqual(await cassetteFileId(tape()),await cassetteFileId(tape('other music')));
});
test('saved audio reloads, duplicate imports keep one card, and removal deletes the saved file',async()=>{
  const backend=disk(),first=createCassetteLibrary({backend});
  const a=await first.add(tape(),'Midnight.wav'),again=await first.add(tape(),'Renamed.wav');
  assert.equal(a.id,again.id);assert.equal(first.snapshot().entries.length,1);assert.equal(a.saved,true);
  const next=createCassetteLibrary({backend});await next.ready;
  assert.equal(await next.get(a.id).blob.text(),'music');assert.equal(next.snapshot().entries[0].title,'Midnight.wav');
  await next.remove(a.id);assert.equal(backend.rows.size,0);
});
test('quota and unavailable storage preserve playable session tapes without pretending they are saved',async()=>{
  const backend=disk(),kit=createCassetteLibrary({backend,maxBytes:6,maxSaved:1});
  assert.equal((await kit.add(tape('first'),'First')).saved,true);
  const second=await kit.add(tape('second'),'Second');assert.equal(second.saved,false);assert.equal(await kit.get(second.id).blob.text(),'second');
  await kit.remove(kit.snapshot().entries.find(entry=>entry.saved).id);
  assert.equal((await kit.add(tape('second'),'Second')).saved,true,'re-importing a session tape can save it once space is free');
  const denied=createCassetteLibrary({backend:{all:async()=>{throw Error('denied');},put:async()=>{throw Error('quota');}}});
  assert.equal((await denied.add(tape(),'Here tonight')).saved,false);assert.match(denied.snapshot().error,/session/);
});
test('invalid saved rows and simultaneous imports cannot exceed the saved wallet budget',async()=>{
  const backend=disk();backend.rows.set('bad',{id:'bad',title:'broken',blob:tape()});
  const kit=createCassetteLibrary({backend,maxSaved:1,maxBytes:20});
  const result=await Promise.all([kit.add(tape('one'),'One'),kit.add(tape('two'),'Two')]);
  assert.equal(result.filter(tape=>tape.saved).length,1);assert.equal(kit.snapshot().entries.length,2);
  await assert.rejects(kit.add(new Blob(),''),/audio file/);
});

test('restoring older saved tapes never hides a valid file merely because the current budget is lower',async()=>{
  const backend=disk(),first=tape('one'),second=tape('two');
  await backend.put({id:await cassetteFileId(first),title:'Previously saved A',blob:first,addedAt:1});
  await backend.put({id:await cassetteFileId(second),title:'Previously saved B',blob:second,addedAt:2});
  const kit=createCassetteLibrary({backend,maxSaved:1,maxBytes:4});await kit.ready;
  const entries=kit.snapshot().entries;
  assert.deepEqual(entries.map(entry=>entry.title).sort(),['Previously saved A','Previously saved B']);
  assert.ok(entries.every(entry=>entry.saved&&entry.available));
  assert.equal(await kit.get(entries[1].id).blob.text(),'two');
  const added=await kit.add(tape('three'),'New session tape');
  assert.equal(added.saved,false);assert.equal(await kit.get(added.id).blob.text(),'three');
  assert.equal(backend.rows.size,2,'preserve earlier files without adding another over-budget saved row');
});

test('refreshed byte accounting uses actual blobs when older metadata has no size field',async()=>{
  const backend=disk(),first=tape('one');
  await backend.put({id:await cassetteFileId(first),title:'Older tape',blob:first,addedAt:1});
  const kit=createCassetteLibrary({backend,maxSaved:2,maxBytes:6});await kit.ready;
  const second=await kit.add(tape('two'),'New tape');
  assert.equal(second.saved,true,'both three-byte files fit the shared six-byte budget');
  assert.equal(backend.rows.size,2);
});

for(const budget of [{maxSaved:1,maxBytes:20},{maxSaved:8,maxBytes:5}])test(`separate wallet instances refresh saved count/bytes before adding (${JSON.stringify(budget)})`,async()=>{
  const backend=disk(),a=createCassetteLibrary({backend,...budget}),b=createCassetteLibrary({backend,...budget});
  await Promise.all([a.ready,b.ready]);
  const first=await a.add(tape('one'),'Tab A');assert.equal(first.saved,true);
  const duplicate=await b.add(tape('one'),'A renamed in Tab B');
  assert.equal(duplicate.id,first.id);assert.equal(duplicate.saved,true);
  assert.equal(duplicate.title,'Tab A','a duplicate discovered in storage keeps its original J-card identity');
  const second=await b.add(tape('two'),'Tab B');
  assert.equal(second.saved,false,'a stale open tab must not promise persistence beyond the shared budget');
  assert.equal(await b.get(second.id).blob.text(),'two','the unsaved tape remains usable in this session');
  assert.equal(backend.rows.size,1);
  const reload=createCassetteLibrary({backend,...budget});await reload.ready;
  assert.deepEqual(reload.snapshot().entries.map(entry=>entry.id),[first.id]);
});
