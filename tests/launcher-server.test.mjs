import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createNightDriveServer} from '../serve.mjs';
import {createLauncherManager,runLauncherCommand,MAX_JOB_OUTPUT} from '../tools/launcher/jobs.mjs';
import {launchPath,probeServer} from '../launch.mjs';

async function fixture(t,runCommand=async()=>{}){
  const root=await mkdtemp(path.join(os.tmpdir(),'z31-launcher-'));
  const manager=createLauncherManager({root,runCommand});
  const server=createNightDriveServer({root,launcherManager:manager});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    await rm(root,{recursive:true,force:true});
  });
  const base=`http://127.0.0.1:${server.address().port}`;
  const status=async()=>await (await fetch(`${base}/api/launcher/status`)).json();
  const post=(value,headers={})=>fetch(`${base}/api/launcher/actions`,{
    method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(value),
  });
  return {root,base,manager,status,post};
}

async function settled(status){
  for(let attempt=0;attempt<100;attempt++){
    const result=await status();
    if(result.job?.state!=='running')return result.job;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.fail('Launcher action did not settle.');
}

test('launcher status works before a build and advertises the local API on file responses',async t=>{
  const {root,base,status}=await fixture(t);
  assert.deepEqual(await status(),{available:true,build:{builtAt:null},job:null});
  await mkdir(path.join(root,'dist'));
  await writeFile(path.join(root,'dist','index.html'),'<title>Z31</title>');
  const built=await status();assert.ok(Number.isFinite(Date.parse(built.build.builtAt)));
  const response=await fetch(`${base}/`);
  assert.equal(response.headers.get('X-Night-Drive'),'Midnight-Z31-upstream');
  assert.equal(response.headers.get('X-Z31-Launcher-API'),'1');
  assert.equal(await response.text(),'<title>Z31</title>');
  assert.equal(await probeServer(`${base}/`),true);
});

test('Quest Full executes build, connect and reload serially, with one bounded-output job',async t=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const commands=[];
  const {post,status,root}=await fixture(t,async(command,{cwd,onOutput})=>{
    assert.equal(cwd,root);commands.push(command.label);
    onOutput('a'.repeat(MAX_JOB_OUTPUT+100));
    if(commands.length===1)await gate;
  });
  const response=await post({action:'quest-full'});
  assert.equal(response.status,202);
  const {job}=await response.json();assert.equal(job.state,'running');assert.equal(job.action,'quest-full');
  assert.equal((await post({action:'build'})).status,409);
  const active=await status();assert.equal(active.job.id,job.id);assert.equal(active.job.state,'running');
  assert.ok(active.job.output.length<=MAX_JOB_OUTPUT);assert.deepEqual(commands,['npm run build']);
  release();
  const done=await settled(status);assert.equal(done.state,'succeeded');
  assert.deepEqual(commands,['npm run build','node tools/quest/full.mjs connect','node tools/quest/full.mjs reload']);
  assert.ok(done.output.length<=MAX_JOB_OUTPUT);assert.match(done.output,/Complete/);
});

test('failed connection stops the Quest sequence and a later action can recover',async t=>{
  const commands=[];
  const {post,status}=await fixture(t,async(command,{onOutput})=>{
    commands.push(command.label);onOutput(`Starting ${command.label}\n`);
    if(command.label==='node tools/quest/full.mjs connect')throw new Error('Quest USB debugging is awaiting authorization.');
  });
  assert.equal((await post({action:'quest-full'})).status,202);
  const failed=await settled(status);
  assert.equal(failed.state,'failed');assert.match(failed.error,/authorization/);assert.match(failed.output,/authorization/);
  assert.deepEqual(commands,['npm run build','node tools/quest/full.mjs connect']);
  assert.equal((await post({action:'quest-lite'})).status,202);
  assert.equal((await settled(status)).state,'succeeded');
  assert.equal(commands.at(-1),'node tools/quest/connect.mjs connect');
});

test('local launcher rejects cross-origin, rebound hosts, executable injection and malformed requests',async t=>{
  let executions=0;
  const {base,post,status}=await fixture(t,async()=>{executions++;});
  assert.equal((await post({action:'build'},{Origin:'https://example.com'})).status,403);
  assert.equal((await post({action:'build'},{Origin:'null'})).status,403);
  assert.equal((await post({action:'build'},{'Sec-Fetch-Site':'cross-site'})).status,403);
  const wrongHost=await new Promise((resolve,reject)=>{
    const request=http.request(`${base}/api/launcher/status`,{headers:{Host:'attacker.example'}},response=>{
      response.resume();response.on('end',()=>resolve(response.statusCode));
    });request.on('error',reject);request.end();
  });
  assert.equal(wrongHost,403);
  assert.equal((await post({action:'npm run anything'})).status,400);
  assert.equal((await post({action:'build',args:['--anything']})).status,400);
  assert.equal((await post(null)).status,400);
  assert.equal((await post({action:'build'},{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post({action:'x'.repeat(2000)})).status,413);
  const malformed=await fetch(`${base}/api/launcher/actions`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
  assert.equal(malformed.status,400);
  assert.equal((await fetch(`${base}/api/launcher/actions`)).status,405);
  assert.equal(executions,0);assert.equal((await status()).job,null);
  assert.equal((await post({action:'build'},{Origin:base})).status,202);
  assert.equal((await settled(status)).state,'succeeded');assert.equal(executions,1);
});

test('direct CLI destinations remain available and startup identifies older or unrelated servers',async t=>{
  assert.equal(launchPath([]),'launcher.html');
  assert.equal(launchPath(['--no-browser','--upstream']),'');
  assert.equal(launchPath(['--yokohama']),'?scene=yokohama');
  assert.equal(launchPath(['--journey']),'?scene=journey');
  assert.equal(launchPath(['--east-port']),'?scene=east-port');
  assert.equal(launchPath(['--nsane']),'?drive=nsane');
  assert.equal(launchPath(['--materials']),'materials.html');
  assert.throws(()=>launchPath(['--invalid']),/Unknown/);
  assert.throws(()=>launchPath(['--materials','--nsane']),/one scene/);
  let owned=false;
  const server=http.createServer((req,res)=>{
    if(owned)res.setHeader('X-Night-Drive','Midnight-Z31-upstream');
    res.end('Z31');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  await assert.rejects(probeServer(base),/another server/);
  owned=true;
  await assert.rejects(probeServer(base),/older Z31 server/);
});

test('command runner streams stdout and stderr and reports nonzero exit status',async()=>{
  let output='';
  await runLauncherCommand({file:process.execPath,args:['-e','process.stdout.write("out");process.stderr.write("err")'],label:'test command'},{onOutput:chunk=>{output+=chunk;}});
  assert.match(output,/out/);assert.match(output,/err/);
  await assert.rejects(runLauncherCommand({file:process.execPath,args:['-e','process.exit(7)'],label:'test command'}),/exited with code 7/);
});
