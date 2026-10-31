import {mkdir,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {repoRoot,findAdb} from './adb.mjs';

const exec=promisify(execFile);
try{
  let existing;try{existing=await findAdb();}catch{}
  if(existing){console.log((await exec(existing,['version'],{windowsHide:true})).stdout.trim());}
  else{
    if(process.platform!=='win32')throw Error('Install Android Platform Tools with your OS package manager or set QUEST_ADB. This local installer targets Windows.');
    const destination=path.join(repoRoot,'.runtime','android-platform-tools');await mkdir(destination,{recursive:true});
    const archive=path.join(destination,'platform-tools.zip');
    const source='https://dl.google.com/android/repository/platform-tools-latest-windows.zip';
    const response=await fetch(source,{signal:AbortSignal.timeout(120000)});if(!response.ok)throw Error(`Official Platform Tools download returned HTTP ${response.status}`);
    await pipeline(Readable.fromWeb(response.body),createWriteStream(archive));
    const quote=value=>`'${value.replaceAll("'","''")}'`;
    await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(destination)} -Force`],{windowsHide:true});
    await writeFile(path.join(destination,'source.json'),JSON.stringify({source,downloadedAt:new Date().toISOString(),scope:'Repository-local tools; no global PATH changes'},null,2));
    const executable=await findAdb();console.log((await exec(executable,['version'],{windowsHide:true})).stdout.trim());
  }
}catch(error){console.error(`Quest setup: ${error.message}`);process.exitCode=1;}
