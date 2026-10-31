import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const execFileAsync=promisify(execFile);
export const repoRoot=fileURLToPath(new URL('../../',import.meta.url));

export function parseDevices(output){
  return output.split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('List of devices')&&!line.startsWith('*')).map(line=>{
    const [serial,status,...fields]=line.split(/\s+/);
    return {serial,status,...Object.fromEntries(fields.filter(v=>v.includes(':')).map(v=>{const i=v.indexOf(':');return[v.slice(0,i),v.slice(i+1)];}))};
  }).filter(device=>['device','unauthorized','offline','recovery','sideload','no'].includes(device.status));
}

export function selectDevice(devices,serial){
  if(!devices.length)throw new Error('No ADB device is visible. Wake and unlock the Quest, enable Developer Mode, connect a USB data cable, and accept Allow USB debugging inside the headset.');
  if(!serial&&devices.length>1)throw new Error(`Multiple ADB devices are connected. Choose the Quest with --serial SERIAL. Devices: ${devices.map(d=>`${d.serial} (${d.status})`).join(', ')}`);
  const device=serial?devices.find(d=>d.serial===serial):devices[0];
  if(!device)throw new Error(`ADB device ${serial} is not connected.`);
  if(device.status==='unauthorized')throw new Error('Quest USB debugging is awaiting authorization. Put on the headset, unlock it, and accept Allow USB debugging for this computer (Always allow is optional). Then rerun this command.');
  if(device.status!=='device')throw new Error(`Quest ADB state is ${device.status}. Wake the headset, reconnect USB, and rerun this command. No ADB server was reset.`);
  return device;
}

export function shellQuote(value){
  const text=String(value);
  if(text.includes('\0'))throw new Error('Shell arguments cannot contain a NUL character.');
  return `'${text.replaceAll("'", "'\\''")}'`;
}

export async function findAdb({env=process.env,root=repoRoot}={}){
  const executable=process.platform==='win32'?'adb.exe':'adb';
  const candidates=[env.QUEST_ADB,env.ADB_PATH,path.join(root,'.runtime','android-platform-tools','platform-tools',executable),
    env.ANDROID_HOME&&path.join(env.ANDROID_HOME,'platform-tools',executable),env.ANDROID_SDK_ROOT&&path.join(env.ANDROID_SDK_ROOT,'platform-tools',executable),
    env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Android','Sdk','platform-tools',executable),
    env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs','Oculus Developer Hub','resources','bin',executable),
    env.ProgramFiles&&path.join(env.ProgramFiles,'Oculus Developer Hub','resources','bin',executable)];
  try{const {stdout}=await execFileAsync(process.platform==='win32'?'where.exe':'which',[executable],{windowsHide:true,timeout:5000});candidates.push(...stdout.trim().split(/\r?\n/));}catch{}
  for(const candidate of candidates.filter(Boolean)){try{await access(candidate);return path.resolve(candidate);}catch{}}
  throw new Error('ADB was not found. Install official Android Platform Tools into .runtime/android-platform-tools/ or set QUEST_ADB to the full adb executable path. Download: https://developer.android.com/tools/releases/platform-tools');
}

export function createAdb(executable,serial){
  async function run(args,options={}){
    try{const {stdout,stderr}=await execFileAsync(executable,[...(serial?['-s',serial]:[]),...args],{cwd:repoRoot,windowsHide:true,timeout:15000,maxBuffer:4*1024*1024,...options});return {stdout:stdout.trim(),stderr:stderr.trim()};}
    catch(error){throw new Error(`ADB ${args[0]||''} failed: ${(error.stderr||error.message).trim()}`,{cause:error});}
  }
  const shell=(...args)=>run(['shell',args.map(shellQuote).join(' ')]);
  return {executable,serial,run,shell};
}

export function parseDevtoolsSockets(output){
  return [...new Set([...output.matchAll(/@([^\s]*devtools_remote[^\s]*)/g)].map(m=>m[1]))].filter(name=>/chrome|oculus|browser/i.test(name)&&/^[a-zA-Z0-9_.:-]+$/.test(name)).sort((a,b)=>Number(/webview/.test(a))-Number(/webview/.test(b)));
}

export function parseForwards(output){
  return output.split(/\r?\n/).map(line=>line.trim().split(/\s+/)).filter(fields=>fields.length===3).map(([serial,local,remote])=>({serial,local,remote}));
}
