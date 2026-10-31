import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDevices,selectDevice,shellQuote,parseDevtoolsSockets,parseForwards,findAdb} from '../tools/quest/adb.mjs';
import {matchingPages,validateAppUrl,CDP} from '../tools/quest/cdp.mjs';
import {parseArgs,validateServerStatus,parseMetricsFiles,profileIntegrity,finishProfile,beginHardwareCapture,endHardwareCapture,ensureUsbRoute,METRICS_DIR} from '../tools/quest/connect.mjs';

test('ADB parsing preserves authorization and device metadata',()=>{
  const devices=parseDevices('* daemon started successfully\nList of devices attached\nQUEST1 unauthorized usb:1-1 transport_id:2\nQUEST2 device product:eureka model:Quest_3 device:eureka transport_id:3\n');
  assert.equal(devices.length,2);assert.equal(devices[1].model,'Quest_3');assert.equal(devices[1].serial,'QUEST2');
  assert.throws(()=>selectDevice(devices),/Multiple ADB devices/);
  assert.throws(()=>selectDevice(devices,'QUEST1'),/Allow USB debugging/);
  assert.equal(selectDevice(devices,'QUEST2').model,'Quest_3');
  assert.throws(()=>selectDevice([]),/No ADB device/);
  assert.throws(()=>selectDevice([{serial:'QUEST',status:'offline'}]),/offline/);
});

test('ADB shell arguments quote URLs and apostrophes without shell interpretation',()=>{
  assert.equal(shellQuote('http://localhost:5197/xr-lite.html?profile=1&route=city'),"'http://localhost:5197/xr-lite.html?profile=1&route=city'");
  assert.equal(shellQuote("a'b"),"'a'\\''b'");assert.throws(()=>shellQuote('a\0b'),/NUL/);
});

test('devtools socket discovery ignores unrelated services and invalid names',()=>{
  assert.deepEqual(parseDevtoolsSockets('000: @chrome_devtools_remote\n001: @other_service\n002: @chrome_devtools_remote\n003: @webview_devtools_remote_42\n004: @com.oculus.browser_devtools_remote\n005: @chrome_devtools_remote;evil'),['chrome_devtools_remote','com.oculus.browser_devtools_remote']);
  assert.deepEqual(parseForwards('QUEST tcp:9223 localabstract:chrome_devtools_remote\n'),[{serial:'QUEST',local:'tcp:9223',remote:'localabstract:chrome_devtools_remote'}]);
});

test('remote debugger scope is restricted to the selected XR Lite origin and path',()=>{
  const pages=[{id:'good',type:'page',url:'http://localhost:5197/xr-lite.html?profile=1',webSocketDebuggerUrl:'ws://localhost:9223/devtools/page/good'},
    {id:'wrong-app',type:'page',url:'http://localhost:5197/index.html',webSocketDebuggerUrl:'ws://localhost:9223/devtools/page/bad'},
    {id:'other-origin',type:'page',url:'https://example.com/xr-lite.html',webSocketDebuggerUrl:'ws://localhost:9223/devtools/page/other'},
    {id:'extension',type:'background_page',url:'http://localhost:5197/xr-lite.html',webSocketDebuggerUrl:'ws://localhost:9223/devtools/page/ext'}];
  assert.deepEqual(matchingPages(pages,'http://localhost:5197/xr-lite.html').map(p=>p.id),['good']);
  assert.deepEqual(matchingPages(pages,'https://example.com/xr-lite.html').map(p=>p.id),['other-origin']);
  assert.throws(()=>validateAppUrl('file:///xr-lite.html'),/http/);assert.throws(()=>validateAppUrl('https://user:pass@example.com/xr-lite.html'),/credentials/);
  assert.throws(()=>validateAppUrl('https://example.com/index.html'),/xr-lite/);
});

test('CLI validates duration, detail and route and supports JSON',()=>{
  assert.deepEqual(parseArgs(['record','--seconds','20','--warmup=0','--json']),{command:'record',seconds:20,warmup:0,json:true});
  assert.equal(parseArgs([]).command,'connect');
  assert.equal(parseArgs(['record','--hardware']).hardware,true);
  for(const args of [['record','--seconds','NaN'],['record','--seconds','0'],['record','--seconds','99999'],['benchmark','--detail','ultra'],['benchmark','--route','unknown'],['benchmark','--route','mixed'],['connect','--unknown'],['start','--label'],['record','--hardware=false']])assert.throws(()=>parseArgs(args));
});

test('USB connector rejects older or unrelated servers on its port',()=>{
  assert.equal(validateServerStatus({app:'xr-lite-quest-dev',schemaVersion:1,revision:'test'}).revision,'test');
  assert.throws(()=>validateServerStatus({app:'other',schemaVersion:1}),/profiling plugin/);
  assert.throws(()=>validateServerStatus({app:'xr-lite-quest-dev',schemaVersion:2}),/profiling plugin/);
  assert.match(METRICS_DIR,/^\/sdcard\/Android\/data\/com\.oculus\.ovrmonitormetricsservice\/files\/CapturedMetrics\/$/);
});

test('metrics pulls consider only safe CSV basenames and keep capture change metadata',()=>{
  assert.deepEqual(parseMetricsFiles('total 4\n-rw-rw---- 1 10100 10100 1234 2026-10-26 12:34 browser run.csv\n-rw-rw---- 1 10100 10100 22 2026-10-26 12:34 ../bad.csv\n-rw-rw---- 1 10100 10100 44 2026-10-26 12:34 photo.png\n'),[{name:'browser run.csv',size:1234,modified:'2026-10-26 12:34'}]);
});

test('CDP handles successful replies, JS errors, and disconnects without pending requests',async()=>{
  class FakeSocket extends EventTarget{send(value){this.last=JSON.parse(value);}close(){this.dispatchEvent(new Event('close'));}reply(value){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(value)}));}}
  const socket=new FakeSocket(),cdp=new CDP(socket);
  const evaluation=cdp.evaluate('1+1');socket.reply({id:socket.last.id,result:{result:{value:2}}});assert.equal(await evaluation,2);
  const error=cdp.evaluate('bad()');socket.reply({id:socket.last.id,result:{exceptionDetails:{text:'bad',exception:{description:'ReferenceError: bad'}}}});await assert.rejects(error,/ReferenceError/);
  const disconnected=cdp.send('Runtime.evaluate');socket.close();await assert.rejects(disconnected,/disconnected/);assert.equal(cdp.pending.size,0);
});

test('profile completion requires stopped recorder, drained queue, and complete saved frame coverage',()=>{
  const report={coverage:{complete:true}};
  assert.equal(profileIntegrity({recording:false,queuedRecords:0,droppedRecords:0},report).complete,true);
  assert.equal(profileIntegrity({recording:false,queuedRecords:1,droppedRecords:0},report).complete,false);
  assert.equal(profileIntegrity({recording:false,queuedRecords:0,droppedRecords:1},report).complete,false);
  assert.equal(profileIntegrity({recording:true,queuedRecords:0,droppedRecords:0},report).complete,false);
  assert.equal(profileIntegrity({recording:false,queuedRecords:0,droppedRecords:0},{coverage:{complete:false}}).complete,false);
});

test('CLI stop retries pending uploads with flush before generating the offline report',async()=>{
  const expressions=[],status={id:'capture-test',label:'fresh label',recording:false,queuedRecords:0,droppedRecords:0};
  const responses=[{id:'capture-test'},status,status];
  const client={async evaluate(expression){expressions.push(expression);return responses.shift();}};
  const result=await finishProfile(client,{outputDir:'captures',writeReport:async file=>({report:{id:'capture-test',label:'fresh label',coverage:{complete:true},errors:[]},jsonFile:`${file}.json`,markdownFile:`${file}.md`})});
  assert.equal(result.ok,true);assert.match(expressions[0],/profiling\.stop/);assert.match(expressions[1],/profiling\.flush/);assert.match(expressions[2],/profiling\.status/);assert.match(result.rawFile,/capture-test\.ndjson$/);
});

test('CLI stop reports incomplete captures without claiming successful disk coverage',async()=>{
  const responses=[{id:'capture-test'},{},{id:'capture-test',recording:false,queuedRecords:2,droppedRecords:0}];
  const result=await finishProfile({evaluate:async()=>responses.shift()},{writeReport:async()=>{throw new Error('partial file');}});
  assert.equal(result.ok,false);assert.match(result.integrity.problems.join(' '),/remain queued/);assert.match(result.integrity.problems.join(' '),/partial file/);
});

test('optional hardware capture preserves active manual capture and tolerates unavailable tools',async()=>{
  let calls=0;
  const busy=await beginHardwareCapture({}, {label:'test',owner:'capture-test'}, {readBaseline:async()=>({active:true,owner:'manual'}),metricsFn:async()=>{calls++;}});
  assert.equal(busy.status,'unavailable');assert.equal(busy.ownsCapture,false);assert.equal(calls,0);
  const absent=await beginHardwareCapture({}, {label:'test',owner:'capture-test'}, {readBaseline:async()=>null,metricsFn:async()=>{throw Error('not installed');}});
  assert.equal(absent.status,'unavailable');assert.match(absent.reason,/not installed/);
});

test('hardware finally stops and pulls only the capture it owns',async()=>{
  const calls=[],hardware={status:'recording',ownsCapture:true,owner:'capture-test'};
  const preserved=await endHardwareCapture({},hardware,{readBaseline:async()=>({owner:'manual'}),metricsFn:async command=>calls.push(command)});
  assert.equal(preserved.status,'incomplete');assert.equal(calls.length,0);
  const ended=await endHardwareCapture({},hardware,{readBaseline:async()=>({owner:'capture-test'}),metricsFn:async(_adb,command)=>{calls.push(command);return command==='metrics-pull'?{directory:'metrics-test',files:['browser.csv']}:{requested:'stop'};}});
  assert.equal(ended.status,'captured');assert.deepEqual(calls,['metrics-stop','metrics-pull']);
});

test('USB route recovery repairs only the known XR Lite port',async()=>{
  const calls=[];const result=await ensureUsbRoute({run:async args=>{calls.push(args);}});
  assert.deepEqual(calls,[['reverse','tcp:5197','tcp:5197']]);assert.equal(result.repaired,true);
});
