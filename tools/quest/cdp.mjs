import net from 'node:net';
import {parseDevtoolsSockets,parseForwards} from './adb.mjs';

export function validateAppUrl(value='http://localhost:5197/xr-lite.html?profile=1'){
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/xr-lite.html')throw new Error('The debug target must be an http(s) XR Lite /xr-lite.html URL without credentials.');
  return url;
}

export function matchingPages(pages,appUrl){
  const expected=validateAppUrl(appUrl);
  return pages.filter(page=>{
    if(page.type!=='page'||!page.webSocketDebuggerUrl)return false;
    try{const actual=new URL(page.url);return actual.origin===expected.origin&&actual.pathname===expected.pathname;}catch{return false;}
  });
}

async function fetchJson(url){const response=await fetch(url,{signal:AbortSignal.timeout(3000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);return response.json();}
async function portFree(port){return new Promise(resolve=>{const server=net.createServer();server.once('error',()=>resolve(false));server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true)));});}

export async function discoverTarget(adb,appUrl,{port=9223}={}){
  const sockets=parseDevtoolsSockets((await adb.shell('cat','/proc/net/unix')).stdout);
  if(!sockets.length)throw new Error('Quest Browser has no visible remote debugging socket. Open XR Lite in Quest Browser, keep the headset awake, and enable browser remote debugging if your Browser version offers that setting.');
  const forwards=parseForwards((await adb.run(['forward','--list'])).stdout);
  for(const socket of sockets){
    const prior=forwards.find(item=>item.serial===adb.serial&&item.remote===`localabstract:${socket}`&&/^tcp:\d+$/.test(item.local));
    let selectedPort=prior?Number(prior.local.slice(4)):port;
    if(!prior){
      while(selectedPort<port+30&&(!(await portFree(selectedPort))||forwards.some(item=>item.local===`tcp:${selectedPort}`)))selectedPort++;
      if(selectedPort>=port+30)throw new Error('No free local remote-debugging port was found.');
      await adb.run(['forward','--no-rebind',`tcp:${selectedPort}`,`localabstract:${socket}`]);
    }
    try{
      const pages=matchingPages(await fetchJson(`http://127.0.0.1:${selectedPort}/json/list`),appUrl);
      if(pages.length>1)throw new Error('More than one matching XR Lite tab is open. Close duplicate XR Lite tabs in Quest Browser and rerun.');
      if(pages.length===1){const page=pages[0],ws=new URL(page.webSocketDebuggerUrl);ws.hostname='127.0.0.1';ws.port=String(selectedPort);return {id:page.id,title:page.title,url:page.url,socket,port:selectedPort,webSocketDebuggerUrl:ws.href,inspectUrl:`chrome://inspect/#devices`};}
    }catch(error){if(error.message.includes('More than one'))throw error;}
    if(!prior)await adb.run(['forward','--remove',`tcp:${selectedPort}`]).catch(()=>{});
  }
  throw new Error(`No matching XR Lite page was found in Quest Browser. Open ${validateAppUrl(appUrl).href}, keep that tab open, and rerun. Unrelated tabs were not inspected.`);
}

export class CDP{
  constructor(socket){this.socket=socket;this.sequence=0;this.pending=new Map();socket.addEventListener('message',event=>{let message;try{message=JSON.parse(event.data);}catch{return;}if(!message.id)return;const pending=this.pending.get(message.id);if(!pending)return;clearTimeout(pending.timer);this.pending.delete(message.id);message.error?pending.reject(new Error(message.error.message)):pending.resolve(message.result);});socket.addEventListener('close',()=>{for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(new Error('Quest Browser debugger disconnected. Wake the headset and reconnect.'));}this.pending.clear();});}
  static async connect(url){
    if(typeof WebSocket!=='function')throw new Error('Quest remote debugging needs Node.js 22 or newer (built-in WebSocket).');
    const socket=new WebSocket(url);
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{socket.close();reject(new Error('Quest debugger connection timed out.'));},6000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Cannot connect to Quest Browser debugger.'));},{once:true});});
    return new CDP(socket);
  }
  send(method,params={},timeoutMs=15000){return new Promise((resolve,reject)=>{const id=++this.sequence;const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(`Quest debugger ${method} timed out.`));},timeoutMs);this.pending.set(id,{resolve,reject,timer});this.socket.send(JSON.stringify({id,method,params}));});}
  async evaluate(expression,{timeoutMs=15000}={}){const result=await this.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeoutMs);if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result?.value;}
  close(){this.socket.close();}
}

export async function withTarget(adb,appUrl,callback){
  const target=await discoverTarget(adb,appUrl),client=await CDP.connect(target.webSocketDebuggerUrl);
  try{return await callback(client,target);}finally{client.close();}
}
