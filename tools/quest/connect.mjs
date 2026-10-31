import {spawn} from 'node:child_process';
import {mkdir,open,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createAdb,findAdb,parseDevices,repoRoot,selectDevice} from './adb.mjs';
import {validateAppUrl,withTarget,discoverTarget} from './cdp.mjs';
import {writeProfileReport} from './report.mjs';

const SERVER='http://127.0.0.1:5197';
const METRICS_PACKAGE='com.oculus.ovrmonitormetricsservice';
export const METRICS_DIR=`/sdcard/Android/data/${METRICS_PACKAGE}/files/CapturedMetrics/`;
const METRICS_RECEIVER=`${METRICS_PACKAGE}/.SettingsBroadcastReceiver`;
const OUTPUT=path.join(repoRoot,'evidence','quest3-usb');
const RUNTIME=path.join(repoRoot,'.runtime','quest');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const stamp=()=>new Date().toISOString().replaceAll(/[:.]/g,'-');

export function parseArgs(args){
  const result={command:'connect',json:false};
  const commands=new Set(['connect','status','diagnostics','start','stop','flush','mark','watch','record','benchmark','screenshot','metrics-status','metrics-start','metrics-stop','metrics-pull','metrics-open','help']);
  let position=0;if(args[0]&&!args[0].startsWith('--')){result.command=args[0];position++;}
  if(!commands.has(result.command))throw new Error(`Unknown Quest command ${result.command}. Run with help for commands.`);
  const valued=new Set(['serial','url','label','warmup','seconds','route','detail','adb']);
  for(let i=position;i<args.length;i++){
    const match=/^--([a-z-]+)(?:=(.*))?$/.exec(args[i]);
    if(!match)throw new Error(`Unexpected argument ${args[i]}.`);
    const [,key,inline]=match;
    if(key==='json'||key==='hardware'){if(inline!==undefined)throw new Error(`--${key} is a boolean flag without a value.`);result[key]=true;continue;}
    if(!valued.has(key))throw new Error(`Unknown option --${key}.`);
    const value=inline??args[++i];if(value===undefined||value.startsWith('--'))throw new Error(`Missing value for --${key}.`);result[key]=value;
  }
  for(const key of ['seconds','warmup'])if(result[key]!==undefined){const n=Number(result[key]);if(!Number.isFinite(n)||n<(key==='seconds'?1:0)||n>(key==='seconds'?1800:300))throw new Error(`--${key} must be ${key==='seconds'?'1–1800':'0–300'} seconds.`);result[key]=n;}
  if(result.route&&!['highway','city'].includes(result.route))throw new Error('--route must be highway or city for repeatable benchmarks.');
  if(result.detail&&!['comfort','clear'].includes(result.detail))throw new Error('--detail must be comfort or clear.');
  if(result.url)validateAppUrl(result.url);
  return result;
}

export function validateServerStatus(status){
  if(status?.app!=='xr-lite-quest-dev'||status.schemaVersion!==1)throw new Error('Port 5197 is occupied by a server without the XR Lite Quest profiling plugin. Stop that old server and run npm run dev:xr-lite, then reconnect.');
  return status;
}

async function serverStatus(){
  let response;
  try{response=await fetch(`${SERVER}/__quest/status`,{signal:AbortSignal.timeout(2000)});}catch(error){if(error.cause?.code==='ECONNREFUSED')return null;throw new Error(`Cannot verify the XR Lite server on port 5197: ${error.message}`);}
  let status;try{status=await response.json();}catch{throw new Error('Port 5197 has an older or unrelated server. Stop it and run npm run dev:xr-lite.');}
  return validateServerStatus(status);
}

export async function ensureServer(){
  const existing=await serverStatus();if(existing)return {started:false,status:existing};
  await mkdir(RUNTIME,{recursive:true});
  const logPath=path.join(RUNTIME,'vite.log'),log=await open(logPath,'a');
  const child=spawn(process.execPath,[path.join(repoRoot,'node_modules','vite','bin','vite.js'),'--config',path.join(repoRoot,'vite.xr-lite.config.js')],{cwd:repoRoot,detached:true,windowsHide:true,stdio:['ignore',log.fd,log.fd]});
  let startError;child.once('error',error=>{startError=error;});child.unref();await log.close();
  for(let i=0;i<50;i++){if(startError)throw startError;await delay(200);const status=await serverStatus();if(status){await writeFile(path.join(RUNTIME,'server.json'),JSON.stringify({pid:child.pid,startedAt:new Date().toISOString(),logPath},null,2));return{started:true,status,logPath};}}
  throw new Error(`XR Lite did not start on port 5197. Read ${logPath}.`);
}

async function connectedAdb(options){
  const executable=options.adb||await findAdb();
  const all=createAdb(executable),devices=parseDevices((await all.run(['devices','-l'])).stdout),device=selectDevice(devices,options.serial||process.env.QUEST_SERIAL);
  return {adb:createAdb(executable,device.serial),device};
}

// Quest sleep/reconnect may drop reverse routes without dropping the debugger
// forward. Repair only XR Lite's known port before app-facing commands.
export async function ensureUsbRoute(adb){
  await adb.run(['reverse','tcp:5197','tcp:5197']);
  return {headsetPort:5197,computerPort:5197,repaired:true};
}

export async function metricsInstalled(adb){const {stdout}=await adb.shell('pm','path',METRICS_PACKAGE);return stdout.startsWith('package:');}
async function metricsCommand(adb,action,extra=[]){return adb.shell('am','broadcast','-n',METRICS_RECEIVER,'-a',`${METRICS_PACKAGE}.${action}`,...extra);}
async function requireMetrics(adb){if(!(await metricsInstalled(adb)))throw new Error('OVR Metrics Tool is not installed. In Meta Quest Developer Hub > Device Manager, install OVR Metrics Tool, or install the official app in the headset Store. Then rerun metrics-start.');}

export function parseMetricsFiles(output){
  return output.split(/\r?\n/).map(line=>line.trim().split(/\s+/)).filter(fields=>fields[0]?.startsWith('-')&&fields.length>=8).map(fields=>({name:fields.slice(7).join(' '),size:Number(fields[4]),modified:`${fields[5]} ${fields[6]}`})).filter(file=>Number.isFinite(file.size)&&/\.csv$/i.test(file.name)&&!/[\\/\x00-\x1f]/.test(file.name)&&file.name!=='.'&&file.name!=='..');
}
async function listMetrics(adb){
  try{return parseMetricsFiles((await adb.shell('ls','-ln',METRICS_DIR)).stdout);}
  catch(error){if(/No such file|does not exist/.test(error.message))return [];throw error;}
}

async function readMetricsBaseline(){try{return JSON.parse(await readFile(path.join(RUNTIME,'metrics-baseline.json'),'utf8'));}catch{return null;}}
async function saveMetricsBaseline(value){await mkdir(RUNTIME,{recursive:true});await writeFile(path.join(RUNTIME,'metrics-baseline.json'),JSON.stringify(value,null,2));}

async function metrics(adb,command,{owner='manual',label=null}={}){
  const installed=await metricsInstalled(adb);
  if(command==='metrics-status'){const baseline=await readMetricsBaseline();return {installed,recording:baseline?.serial===adb.serial?(baseline.active===false?'tool requested stop':baseline.active===true?'tool requested start':'unknown (legacy baseline)'):'not inferred',trackedOwner:baseline?.serial===adb.serial?baseline.owner||null:null,remoteDirectory:METRICS_DIR,next:installed?'metrics-start':'Install the official OVR Metrics Tool using Meta Quest Developer Hub or the headset Store.'};}
  await requireMetrics(adb);
  if(command==='metrics-open'){await adb.shell('am','start','omms://app');return {opened:true,instruction:'Choose Basic or Advanced on the Stats tab if needed, then return to XR Lite.'};}
  if(command==='metrics-start'){
    const current=await readMetricsBaseline();
    if(current?.active!==false&&current?.serial===adb.serial)throw new Error('A manual or earlier hardware capture may still be active. Finish it with metrics-stop and metrics-pull before starting another. Its baseline was preserved.');
    const files=await listMetrics(adb);await saveMetricsBaseline({serial:adb.serial,startedAt:new Date().toISOString(),files,active:true,owner,label});
    const stats=['average_frame_rate','display_refresh_rate','stale_frame_count','app_gpu_time_microseconds','cpu_utilization_percentage','gpu_utilization_percentage','battery_temperature_celcius','battery_level_percentage','available_memory_MB'];
    for(const stat of stats)await metricsCommand(adb,'ENABLE_STAT',['--es','stat',stat]);
    await metricsCommand(adb,'ENABLE_CSV');
    return {requested:'enable CSV recording',installed:true,stats,remoteDirectory:METRICS_DIR,note:'ADB broadcast delivery is not proof of captured samples. Finish the run, stop recording, then metrics-pull and inspect the CSV.'};
  }
  if(command==='metrics-stop'){await metricsCommand(adb,'DISABLE_CSV');const baseline=await readMetricsBaseline();if(baseline?.serial===adb.serial)await saveMetricsBaseline({...baseline,active:false,stoppedAt:new Date().toISOString()});return {requested:'disable CSV recording'};}
  if(command==='metrics-pull'){
    let baseline;try{baseline=JSON.parse(await readFile(path.join(RUNTIME,'metrics-baseline.json'),'utf8'));}catch{throw new Error('No capture baseline was found. Run metrics-start, perform a Quest Browser run, then metrics-stop and metrics-pull. Existing unrelated sessions will not be pulled automatically.');}
    if(baseline.serial!==adb.serial)throw new Error('The metrics baseline belongs to a different device. Run metrics-start on this Quest first.');
    const files=(await listMetrics(adb)).filter(file=>!baseline.files.some(prior=>prior.name===file.name&&prior.size===file.size&&prior.modified===file.modified));
    if(!files.length)return {files:[],note:'No new or changed CSV files were found since metrics-start. Return to XR Lite, enter VR, and check the Stats selection in OVR Metrics Tool.'};
    const safeLabel=String(baseline.label||'').replace(/[^A-Za-z0-9_-]+/g,'-').slice(0,60);
    const destination=path.join(OUTPUT,`metrics-${safeLabel?`${safeLabel}-`:''}${stamp()}`);await mkdir(destination,{recursive:true});
    for(const file of files)await adb.run(['pull',`${METRICS_DIR}${file.name}`,path.join(destination,file.name)],{timeout:60000,maxBuffer:8*1024*1024});
    await writeFile(path.join(destination,'capture.json'),JSON.stringify({label:baseline.label||null,owner:baseline.owner||null,startedAt:baseline.startedAt,stoppedAt:baseline.stoppedAt||null,pulledAt:new Date().toISOString(),files},null,2));
    return {directory:destination,files:files.map(file=>file.name),note:'Only new/changed CSV files since metrics-start were pulled. Match the Quest Browser session by timestamps; browser cadence and app GPU time measure different things.'};
  }
}

const diagnosticsExpression='window.__xrLite?.ready ? {diagnostics:window.__xrLite.diagnostics(),profiling:window.__xrLite.profiling?.status()} : {ready:false}';
function profilerExpression(method,value){return `(async()=>{const app=window.__xrLite;if(!app?.ready)throw Error('XR Lite is still loading');if(!app.profiling)throw Error('This build has no Quest profiler; restart the current dev server and reload XR Lite');return await app.profiling.${method}(${value===undefined?'':JSON.stringify(value)});})()`;}

export function profileIntegrity(status,report){
  const problems=[];
  if(!status||status.recording)problems.push('The browser recorder has not stopped.');
  if(status?.queuedRecords!==0)problems.push(`${status?.queuedRecords??'Unknown'} profile records remain queued; keep USB and XR Lite open, then rerun stop.`);
  if((status?.droppedRecords||0)>0)problems.push(`${status.droppedRecords} upload records were dropped.`);
  if(!report?.coverage?.complete)problems.push('The saved NDJSON does not contain a complete end record and all recorder frames.');
  return {complete:problems.length===0,problems};
}

export function compactProfileReport(report){
  if(!report)return null;
  return {id:report.id,label:report.label,startedAt:report.startedAt,endedAt:report.endedAt,settings:report.settings,environment:report.environment,coverage:report.coverage,xrSteady:report.xrSteady,xrWarmup:report.xrWarmup,desktopVisible:report.desktopVisible,errors:report.errors?.length||0,note:report.note};
}

export async function finishProfile(client,{outputDir=OUTPUT,writeReport=writeProfileReport}={}){
  const stopped=await client.evaluate(profilerExpression('stop'));
  if(!stopped?.id)return {ok:true,empty:true,message:'No browser profile has been started.'};
  await client.evaluate(profilerExpression('flush','cli-stop'));
  const status=await client.evaluate(profilerExpression('status'));
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(status?.id||''))throw new Error('The browser returned an invalid profile id.');
  const rawFile=path.join(outputDir,`${status.id}.ndjson`);
  let saved,error;
  try{saved=await writeReport(rawFile);}catch(problem){error=problem.message;}
  const integrity=profileIntegrity(status,saved?.report);
  if(error)integrity.problems.push(`Offline report: ${error}`);
  return {ok:integrity.complete&&!error,id:status.id,label:status.label,rawFile,jsonFile:saved?.jsonFile||null,markdownFile:saved?.markdownFile||null,integrity,status,summary:compactProfileReport(saved?.report)};
}

export async function beginHardwareCapture(adb,{label,owner},{readBaseline=readMetricsBaseline,metricsFn=metrics}={}){
  const baseline=await readBaseline();
  if(baseline&&baseline.active!==false)return {status:'unavailable',reason:'A manual or earlier hardware capture may still be active. Its recording and baseline were preserved. Run metrics-stop and metrics-pull after that capture finishes.',ownsCapture:false};
  try{const started=await metricsFn(adb,'metrics-start',{owner,label});return {status:'recording',owner,label,ownsCapture:true,started};}
  catch(error){return {status:'unavailable',reason:error.message,ownsCapture:false};}
}

export async function endHardwareCapture(adb,hardware,{readBaseline=readMetricsBaseline,metricsFn=metrics}={}){
  if(!hardware?.ownsCapture)return hardware;
  const baseline=await readBaseline();
  if(baseline?.owner!==hardware.owner)return {...hardware,status:'incomplete',ownsCapture:false,reason:'Hardware capture ownership changed; another capture was preserved and was not stopped.'};
  let stopped,pulled;
  try{stopped=await metricsFn(adb,'metrics-stop');pulled=await metricsFn(adb,'metrics-pull');return {...hardware,status:pulled.files?.length?'captured':'no-csv',ownsCapture:false,stopped,pulled};}
  catch(error){return {...hardware,status:'incomplete',ownsCapture:false,reason:error.message,stopped:stopped||null,pulled:pulled||null};}
}

async function persist(name,value){await mkdir(OUTPUT,{recursive:true});const file=path.join(OUTPUT,`${name}-${stamp()}.json`);await writeFile(file,JSON.stringify(value,null,2));return file;}
async function poll(client,seconds,{json=false,recording=false,cancelled=()=>false,repairRoute=null}={}){
  const started=Date.now(),samples=[];
  do{
    const snapshot=await client.evaluate(diagnosticsExpression);samples.push({at:new Date().toISOString(),...snapshot});
    if(repairRoute&&snapshot.profiling?.queuedRecords>0){
      try{await repairRoute();await client.evaluate(profilerExpression('flush','usb-route-recovery'));samples.at(-1).usbRecovery={repaired:true,at:new Date().toISOString()};}
      catch(error){samples.at(-1).usbRecovery={repaired:false,error:error.message};}
    }
    if(!json){const d=snapshot.diagnostics;process.stdout.write(`${recording?'Recording':'Watching'}: XR ${d?.xr?.presenting?'presenting':'not presenting'}, ${d?.calls??'?'} draws, median ${d?.frameMs?.median?.toFixed(2)??'?'} ms\n`);}
    const remaining=seconds*1000-(Date.now()-started);if(remaining<=0||cancelled())break;await delay(Math.min(2000,remaining));
  }while(Date.now()-started<seconds*1000&&!cancelled());
  return samples;
}

export async function run(options){
  if(options.command==='help')return {usage:'node tools/quest/connect.mjs COMMAND [--serial SERIAL] [--json]',commands:{connect:'Start/verify XR Lite, map USB, launch Quest Browser, attach scoped debugging.',status:'Check ADB, dev server and the matching Quest Browser tab.',diagnostics:'Read XR Lite diagnostics from the Quest.',start:'Arm/start app profiling; optional --label NAME --warmup 10.',stop:'Stop profiling and flush telemetry to the local server.',mark:'Add a profiler marker with --label NAME.',watch:'Watch current app state; --seconds 30.',record:'Record the current app for --seconds 60.',benchmark:'Run a reproducible drive in visible immersive XR; --route highway --detail comfort --seconds 60.',screenshot:'Save the XR Lite browser target screenshot (may not capture immersive compositor output).','metrics-status':'Check official OVR Metrics Tool installation.','metrics-open':'Open official OVR Metrics Tool settings.','metrics-start':'Configure useful hardware stats and request CSV recording.','metrics-stop':'Request CSV recording stop.','metrics-pull':'Pull recorded CSV files into evidence/quest3-usb.'},notes:['Developer Mode and headset USB authorization are required.','A user gesture inside Quest Browser is required to Enter VR.','Debug targets are restricted to the selected XR Lite URL.','Default target is http://localhost:5197/xr-lite.html?profile=1.','Default ADB: repo-local official Platform Tools, PATH or QUEST_ADB.','No shared ADB server is stopped and unrelated browser tabs are not accessed.']};
  const {adb,device}=await connectedAdb(options),appUrl=validateAppUrl(options.url).href;
  if(options.command.startsWith('metrics-'))return metrics(adb,options.command);
  if(['connect','start','record','benchmark'].includes(options.command))await ensureServer();
  await ensureUsbRoute(adb);
  if(options.command==='connect'){
    const server=await ensureServer();
    const browser=(await adb.shell('pm','path','com.oculus.browser')).stdout;
    if(!browser.startsWith('package:'))throw new Error('Meta Quest Browser package is not installed or accessible on this device.');
    // Do not interrupt or duplicate an already-open matching page.
    let target;try{target=await discoverTarget(adb,appUrl);}catch(error){if(error.message.includes('More than one'))throw error;}
    if(!target){await adb.shell('am','start','-a','android.intent.action.VIEW','-d',appUrl,'-p','com.oculus.browser');for(let i=0;i<8;i++){await delay(750);try{target=await discoverTarget(adb,appUrl);break;}catch(error){if(error.message.includes('More than one'))throw error;}}}
    await mkdir(RUNTIME,{recursive:true});await writeFile(path.join(RUNTIME,'connection.json'),JSON.stringify({serial:device.serial,adb:adb.executable,appUrl,connectedAt:new Date().toISOString(),target:target?{id:target.id,port:target.port,socket:target.socket}:null},null,2));
    return {connected:true,device:{model:device.model||'Quest',status:device.status},server,usbPort:5197,appUrl,debugger:target||{pending:true,instruction:'Wake the headset and open XR Lite in Quest Browser, then run diagnostics.'},headsetSteps:['Keep the headset awake and unlock it.','In Quest Browser, choose Comfort or Clearer before entering VR.','Sit facing forward, press Enter VR, then IGNITION and CRUISE in the cabin.','The profiler records app cadence and JavaScript CPU; use metrics-start for hardware GPU/thermal CSV data.']};
  }
  if(options.command==='status'){
    let server,target;try{server=await serverStatus();}catch(error){server={error:error.message};}try{target=await discoverTarget(adb,appUrl);}catch(error){target={error:error.message};}
    return {device:{model:device.model||'Quest',status:device.status},server,debugger:target};
  }
  return withTarget(adb,appUrl,async(client,target)=>{
    if(options.command==='diagnostics')return client.evaluate(diagnosticsExpression);
    if(options.command==='start'){
      const existing=await client.evaluate(diagnosticsExpression);
      let previous=null;
      if(existing.profiling?.id){previous=await finishProfile(client);if(!previous.ok)return {...previous,action:'refused-new-start'};}
      return {ok:true,started:await client.evaluate(profilerExpression('start',{label:options.label||'Quest USB session',warmupSeconds:options.warmup??10})),previousProfile:previous?{id:previous.id,rawFile:previous.rawFile,jsonFile:previous.jsonFile,markdownFile:previous.markdownFile}:null};
    }
    if(options.command==='stop')return finishProfile(client);
    if(options.command==='flush'){const status=await client.evaluate(profilerExpression('flush','cli-flush'));return {ok:status?.queuedRecords===0,status};}
    if(options.command==='mark')return client.evaluate(profilerExpression('mark',options.label||'PC marker'));
    if(options.command==='watch'){const samples=await poll(client,options.seconds??30,{...options,repairRoute:()=>ensureUsbRoute(adb)});return {file:await persist('watch',{samples}),sampleCount:samples.length,latest:samples.at(-1)||null};}
    if(options.command==='screenshot'){
      const image=await client.send('Page.captureScreenshot',{format:'png'});await mkdir(OUTPUT,{recursive:true});const file=path.join(OUTPUT,`xr-lite-${stamp()}.png`);await writeFile(file,Buffer.from(image.data,'base64'));return {file,note:'Browser-target screenshot; not proof of immersive stereo or compositor performance.'};
    }
    if(options.command==='record'||options.command==='benchmark'){
      // Close the default ?profile=1 capture before starting the explicitly named
      // run, so start() cannot silently reuse its old label, warmup or desktop data.
      const before=await client.evaluate(diagnosticsExpression);
      let previousProfile=null;
      if(before.profiling?.id){previousProfile=await finishProfile(client);if(!previousProfile.ok)throw new Error(`The preceding profile could not be fully saved. Keep this tab open and rerun stop. ${previousProfile.integrity.problems.join(' ')} Raw file: ${previousProfile.rawFile}`);}
      const build=await serverStatus();
      let benchmark=null;
      if(options.command==='benchmark'){
        const config={route:options.route||'highway',detail:options.detail||'comfort'};
        benchmark=await client.evaluate(`(async()=>{const app=window.__xrLite;if(!app?.diagnostics().xr?.presenting||document.hidden)throw Error('Enter VR in Quest Browser and keep the headset awake before benchmarking');if(!app.dev?.startBenchmark)throw Error('This build has no benchmark controls');return await app.dev.startBenchmark(${JSON.stringify(config)});})()`);
        if(benchmark?.needsReentry||benchmark?.ok===false)throw new Error(benchmark.reason||'The selected benchmark detail needs VR re-entry. Choose it before entering VR, then rerun.');
      }
      let profileStarted,profileEnded,samples,error,cancelled=false,hardware=options.hardware?{status:'pending',ownsCapture:false}:{status:'not-requested',ownsCapture:false};
      const cancel=()=>{cancelled=true;};process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
      try{
        const label=options.label||options.command;
        if(options.hardware)hardware=await beginHardwareCapture(adb,{label,owner:`capture-${stamp()}`});
        if(options.hardware&&hardware.status==='unavailable'&&!options.json)process.stdout.write(`Hardware capture unavailable: ${hardware.reason}\nBrowser recording continues.\n`);
        profileStarted=await client.evaluate(profilerExpression('start',{label,warmupSeconds:options.warmup??10}));
        samples=await poll(client,options.seconds??60,{...options,recording:true,cancelled:()=>cancelled,repairRoute:()=>ensureUsbRoute(adb)});
      }
      catch(problem){error=problem.message;}
      finally{
        try{profileEnded=await finishProfile(client);if(!profileEnded.ok)error=[error,profileEnded.integrity.problems.join(' ')].filter(Boolean).join('; ');}catch(problem){error=[error,problem.message].filter(Boolean).join('; ');}
        if(benchmark)try{await client.evaluate('window.__xrLite.dev.stopBenchmark()');}catch(problem){error=[error,problem.message].filter(Boolean).join('; ');}
        hardware=await endHardwareCapture(adb,hardware);
        process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);
      }
      const report={schemaVersion:1,capturedAt:new Date().toISOString(),target:{url:target.url},build:{revision:build?.revision||null},device:{model:device.model||null,product:device.product||null},command:options.command,requestedSeconds:options.seconds??60,cancelled,benchmark,previousProfile,profileStarted,profileEnded,hardware,samples,error:error||null,measurement:'Browser XR callback cadence and JavaScript loop CPU. Not GPU execution time or compositor-delivered FPS.'};
      const file=await persist(options.command,report);
      return {ok:!error,file,cancelled,build:report.build,profile:profileEnded,hardware,sampleCount:samples?.length||0,error:error||null};
    }
  });
}

export async function main(args=process.argv.slice(2)){
  let options;
  try{options=parseArgs(args);const result=await run(options);process.stdout.write(`${JSON.stringify(result,null,2)}\n`);return result?.ok===false?1:0;}
  catch(error){const result={ok:false,error:error.message};(options?.json?process.stdout:process.stderr).write(`${options?.json?JSON.stringify(result,null,2):error.message}\n`);return 1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)process.exitCode=await main();
