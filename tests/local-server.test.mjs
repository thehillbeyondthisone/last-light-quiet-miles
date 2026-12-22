import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createNightDriveServer} from '../serve.mjs';

test('local game server streams ranges and reuses unchanged assets',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'z31-local-server-'));
  const audio=Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz');
  const authoredModel=Buffer.from('glTF-authored-cabin-v2');
  for(const dir of ['dist/assets','dist/models','local-audio','local-reference-assets/models'])await mkdir(path.join(root,dir),{recursive:true});
  await writeFile(path.join(root,'dist/index.html'),'<title>Test drive</title>');
  await writeFile(path.join(root,'dist/assets/game-12345678.js'),'console.log("test");');
  await writeFile(path.join(root,'local-audio/nsane-redux.mp3'),audio);
  await writeFile(path.join(root,'local-reference-assets/models/test.glb'),audio);
  await writeFile(path.join(root,'dist/models/z31-master.glb'),authoredModel);
  await writeFile(path.join(root,'local-reference-assets/models/z31-master.glb'),'outdated reference sidecar');
  const server=createNightDriveServer({root});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
    await t.test('cassette initial, open-ended and suffix byte requests are exact',async()=>{
      for(const [range,start,end] of [['bytes=0-5',0,5],['bytes=7-',7,35],['bytes=-4',32,35],['bytes=30-999',30,35],['bytes=-999',0,35]]){
        const response=await fetch(`${base}/local-tape.mp3`,{headers:{Range:range}});
        assert.equal(response.status,206,range);
        assert.equal(response.headers.get('content-range'),`bytes ${start}-${end}/36`);
        assert.equal(Number(response.headers.get('content-length')),end-start+1);
        assert.equal(response.headers.get('content-type'),'audio/mpeg');
        assert.deepEqual(Buffer.from(await response.arrayBuffer()),audio.subarray(start,end+1));
      }
      for(const range of ['bytes=36-','bytes=20-10','bytes=-0','bytes=-','bytes=9007199254740992-']){
        const response=await fetch(`${base}/local-tape.mp3`,{headers:{Range:range}});
        assert.equal(response.status,416,range);assert.equal(response.headers.get('content-range'),'bytes */36');
        assert.equal((await response.arrayBuffer()).byteLength,0);
      }
    });
    await t.test('HEAD sends metadata only and reference models also support ranges',async()=>{
      const head=await fetch(`${base}/local-tape.mp3`,{method:'HEAD',headers:{Range:'bytes=0-5'}});
      assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),'36');
      assert.equal(head.headers.get('accept-ranges'),'bytes');assert.equal((await head.arrayBuffer()).byteLength,0);
      const model=await fetch(`${base}/models/test.glb`,{headers:{Range:'bytes=2-4'}});
      assert.equal(model.status,206);assert.equal(await model.text(),'234');
      const full=await fetch(`${base}/local-tape.mp3`,{headers:{Range:'bytes=0-1,3-4'}});
      assert.equal(full.status,200);assert.deepEqual(Buffer.from(await full.arrayBuffer()),audio);
    });
    await t.test('conditional cassette/static requests avoid retransferring unchanged files',async()=>{
      const first=await fetch(`${base}/local-tape.mp3`);await first.arrayBuffer();
      const etag=first.headers.get('etag'),modified=first.headers.get('last-modified');
      assert.ok(etag);assert.ok(modified);assert.match(first.headers.get('cache-control'),/^private/);
      for(const headers of [{'If-None-Match':etag},{'If-Modified-Since':modified}]){
        const cached=await fetch(`${base}/local-tape.mp3`,{headers});
        assert.equal(cached.status,304);assert.equal((await cached.arrayBuffer()).byteLength,0);
      }
      const stale=await fetch(`${base}/local-tape.mp3`,{headers:{Range:'bytes=2-4','If-Range':'Thu, 01 Jan 1970 00:00:00 GMT'}});
      assert.equal(stale.status,200);assert.deepEqual(Buffer.from(await stale.arrayBuffer()),audio);
      const current=await fetch(`${base}/local-tape.mp3`,{headers:{Range:'bytes=2-4','If-Range':modified}});
      assert.equal(current.status,206);assert.equal(await current.text(),'234');
      const changed=Buffer.concat([audio,Buffer.from('new')]);
      await writeFile(path.join(root,'local-audio/nsane-redux.mp3'),changed);
      const replacement=await fetch(`${base}/local-tape.mp3`,{headers:{'If-None-Match':etag}});
      assert.equal(replacement.status,200);assert.notEqual(replacement.headers.get('etag'),etag);
      assert.deepEqual(Buffer.from(await replacement.arrayBuffer()),changed);
      const built=await fetch(`${base}/assets/game-12345678.js`);await built.text();
      assert.match(built.headers.get('cache-control'),/immutable/);
      const entry=await fetch(`${base}/`);assert.match(await entry.text(),/Test drive/);
      assert.equal(entry.headers.get('x-night-drive'),'Midnight-Z31-upstream');assert.doesNotMatch(entry.headers.get('cache-control'),/immutable/);
    });
    await t.test('packaged authored models take precedence over reference sidecars',async()=>{
      const model=await fetch(`${base}/models/z31-master.glb`);
      assert.equal(model.status,200);
      assert.deepEqual(Buffer.from(await model.arrayBuffer()),authoredModel);
      const head=await fetch(`${base}/models/z31-master.glb`,{method:'HEAD'});
      assert.equal(head.status,200);
      assert.equal(Number(head.headers.get('content-length')),authoredModel.length);
      assert.equal((await head.arrayBuffer()).byteLength,0);
      const partial=await fetch(`${base}/models/z31-master.glb`,{headers:{Range:'bytes=4-10'}});
      assert.equal(partial.status,206);
      assert.equal(partial.headers.get('content-range'),`bytes 4-10/${authoredModel.length}`);
      assert.deepEqual(Buffer.from(await partial.arrayBuffer()),authoredModel.subarray(4,11));
      const unchanged=await fetch(`${base}/models/z31-master.glb`,{headers:{'If-None-Match':model.headers.get('etag')}});
      assert.equal(unchanged.status,304);
      assert.equal((await fetch(`${base}/models/absent.glb`)).status,404);
      assert.equal((await fetch(`${base}/models/%2e%2e%2f%2e%2e%2flocal-audio/nsane-redux.mp3`)).status,403);
    });
    await t.test('session logging and route boundaries remain intact',async()=>{
      const posted=await fetch(`${base}/session-log?id=stream-test`,{method:'POST',body:JSON.stringify({type:'chunk',frames:[]})});
      assert.equal(posted.status,204);
      assert.deepEqual(JSON.parse(await readFile(path.join(root,'evidence/quest3-sessions/stream-test.ndjson'),'utf8')),{type:'chunk',frames:[]});
      assert.equal((await fetch(`${base}/session-log?id=../escape`,{method:'POST',body:'{}'})).status,400);
      assert.equal((await fetch(`${base}/missing.glb`)).status,404);
      assert.equal((await fetch(`${base}/local-tape.mp3`,{method:'POST'})).status,405);
      assert.equal((await fetch(`${base}/%2e%2e%2flocal-audio/nsane-redux.mp3`)).status,403);
    });
  }finally{
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
    // Delete only this test's fresh, verified temporary fixture directory.
    assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));
    assert.match(path.basename(root),/^z31-local-server-/);await rm(root,{recursive:true,force:true});
  }
});
