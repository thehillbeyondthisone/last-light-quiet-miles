import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createQuestMiddleware} from '../tools/quest/devPlugin.mjs';

test('local Quest receiver saves an ordered capture and handles lost acknowledgments',async()=>{
  const outputDir=await mkdtemp(path.join(os.tmpdir(),'xr-quest-server-'));
  const handler=createQuestMiddleware({outputDir});
  const server=http.createServer((req,res)=>handler(req,res,()=>{res.writeHead(404);res.end();}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=(value,headers={})=>fetch(`${base}/__quest/profile`,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(value)});
  try{
    const status=await (await fetch(`${base}/__quest/status`)).json();
    assert.equal(status.app,'xr-lite-quest-dev');assert.match(status.revision,/^[a-f0-9]{16}$/);
    const header={schemaVersion:1,type:'header',id:'receiver-test',sequence:0,label:'test'};
    assert.equal((await post(header)).status,200);
    const retry=await post(header);assert.equal(retry.status,200);assert.equal((await retry.json()).duplicate,true);
    assert.equal((await post({...header,label:'collision'})).status,409);
    const chunk={schemaVersion:1,type:'chunk',id:header.id,sequence:1,samples:[{intervalMs:13.89}],events:[]};
    assert.equal((await post(chunk)).status,200);
    assert.equal((await post(chunk)).status,200);
    const end={schemaVersion:1,type:'end',id:header.id,sequence:2};
    assert.equal((await post(end)).status,200);assert.equal((await post(end)).status,200);
    assert.equal((await post({...chunk,sequence:3})).status,409);
    const saved=(await readFile(path.join(outputDir,'receiver-test.ndjson'),'utf8')).trim().split('\n').map(JSON.parse);
    assert.deepEqual(saved.map(r=>r.type),['header','chunk','end']);
    assert.match(saved[0].serverRevision,/^[a-f0-9]{16}$/);
    assert.equal((await post({...header,id:'../escape'})).status,400);
    assert.equal((await post({...header,id:'external'},{Origin:'https://example.com'})).status,403);
    const wrongHost=await new Promise((resolve,reject)=>{const request=http.request(`${base}/__quest/status`,{headers:{Host:'attacker.example'}},response=>{response.resume();response.on('end',()=>resolve(response.statusCode));});request.on('error',reject);request.end();});
    assert.equal(wrongHost,403);
    assert.equal((await post({...header,id:'wrong-type'},{'Content-Type':'text/plain'})).status,415);
    assert.equal((await post({...header,id:'big',label:'x'.repeat(513*1024)})).status,413);
    assert.equal((await post({...chunk,id:'unknown'})).status,409);
    const final=await (await fetch(`${base}/__quest/status`)).json();assert.equal(final.sessions[0].ended,true);assert.equal(final.sessions[0].records,3);
  }finally{await new Promise(resolve=>server.close(resolve));await rm(outputDir,{recursive:true,force:true});}
});
