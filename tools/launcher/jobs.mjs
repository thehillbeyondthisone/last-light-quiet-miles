import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {stat} from 'node:fs/promises';
import path from 'node:path';

export const LAUNCHER_API_VERSION='1';
export const MAX_JOB_OUTPUT=32*1024;

export function buildCommand(){
  return process.platform==='win32'
    ? {file:'cmd.exe',args:['/d','/s','/c','npm run build'],label:'npm run build'}
    : {file:'npm',args:['run','build'],label:'npm run build'};
}

// The browser chooses an action, never executable names, arguments or paths.
export function actionCommands(action){
  const script=(file,...args)=>({file:process.execPath,args:[file,...args],label:`node ${file} ${args.join(' ')}`.trim()});
  switch(action){
    case 'build':return [buildCommand()];
    case 'quest-full':return [buildCommand(),script('tools/quest/full.mjs','connect'),script('tools/quest/full.mjs','reload')];
    case 'quest-lite':return [script('tools/quest/connect.mjs','connect')];
    default:throw Object.assign(new Error('Choose build, quest-full or quest-lite.'),{statusCode:400});
  }
}

export function runLauncherCommand(command,{cwd,onOutput=()=>{}}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(command.file,command.args,{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']});
    for(const stream of [child.stdout,child.stderr]){
      stream.setEncoding('utf8');
      stream.on('data',onOutput);
    }
    child.once('error',reject);
    child.once('close',(code,signal)=>{
      if(code===0)resolve();
      else reject(new Error(`${command.label} ${signal?`was stopped (${signal})`:`exited with code ${code}`}.`));
    });
  });
}

export function createLauncherManager({root,runCommand=runLauncherCommand,maxOutput=MAX_JOB_OUTPUT}={}){
  let job=null;
  const snapshot=()=>job?{...job}:null;
  function start(action){
    const commands=actionCommands(action);
    if(job?.state==='running')throw Object.assign(new Error('A launcher action is already running. Wait for it to finish.'),{statusCode:409});
    job={id:randomUUID(),action,state:'running',output:''};
    const current=job;
    const append=value=>{current.output=(current.output+String(value)).slice(-maxOutput);};
    queueMicrotask(async()=>{
      try{
        for(const command of commands){
          append(`\n> ${command.label}\n`);
          await runCommand(command,{cwd:root,onOutput:append});
        }
        current.state='succeeded';
        append('\nComplete.\n');
      }catch(error){
        current.state='failed';
        current.error=error.message;
        append(`\n${error.message}\n`);
      }
    });
    return snapshot();
  }
  async function status(){
    let builtAt=null;
    try{builtAt=(await stat(path.join(root,'dist','index.html'))).mtime.toISOString();}catch(error){if(error.code!=='ENOENT')throw error;}
    return {available:true,build:{builtAt},job:snapshot()};
  }
  return {start,status};
}
