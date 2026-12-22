import test from 'node:test';
import assert from 'node:assert/strict';
import {createKeepsakeInventory} from '../src/z31/keepsakeInventory.js';

test('wallet browsing selects a real cassette id, while loading is an explicit audio callback',async()=>{
  const calls=[],catalog={entries:[{id:'a',title:'Actual tape <one>',source:'builtin',available:true},{id:'b',title:'My local.wav',source:'local',saved:true,available:true}],selectedId:'a',status:'ready'};
  const kit=createKeepsakeInventory();kit.connect({getCassetteWallet:()=>catalog,selectCassette:async id=>{calls.push(id);catalog.selectedId=id;return true;}});
  kit.use('wallet');kit.step('wallet',1);assert.equal(kit.diagnostics().wallet.entry.id,'b');assert.deepEqual(calls,[]);
  await kit.load();assert.deepEqual(calls,['b']);assert.equal(kit.diagnostics().loadedId,'b');
});
test('records retain their identity when a new factual memory arrives; flips and stow do not change facts',()=>{
  const kit=createKeepsakeInventory(),first={id:'first',title:'Bay Rest',song:'My song',place:'Bay Rest'};
  kit.setMemory({wallet:[],receipts:[first],postcards:[]});kit.use('receipt');assert.equal(kit.diagnostics().receipt.back,true);
  kit.setMemory({wallet:[],receipts:[{id:'new',title:'Another visit'},first],postcards:[]});
  assert.equal(kit.diagnostics().receipt.entry.id,'first');assert.equal(kit.diagnostics().receipt.entry.song,'My song');
  kit.step('receipt',1);assert.equal(kit.diagnostics().receipt.entry.id,'new');assert.equal(kit.diagnostics().receipt.back,false);
  kit.use('receipt');kit.stow('receipt');assert.equal(kit.diagnostics().receipt.back,false);
});
test('an unavailable historical cassette card cannot pretend to load audio',async()=>{
  const kit=createKeepsakeInventory(),calls=[];kit.connect({getCassetteWallet:()=>({entries:[],selectedId:null,status:'ready'}),selectCassette:id=>calls.push(id)});
  kit.setMemory({wallet:[{id:'missing',title:'An old local tape',source:'local',lastPlace:'Bay Rest'}],receipts:[],postcards:[]});
  assert.equal(kit.diagnostics().wallet.count,0);assert.equal(kit.diagnostics().wallet.entry,null);assert.equal(await kit.load(),false);assert.deepEqual(calls,[]);
});
test('import, explicit preset memory and record removal delegate to their actual owners',async()=>{
  const calls=[],kit=createKeepsakeInventory();let entries=[];
  kit.connect({getCassetteWallet:()=>({entries,selectedId:null,status:'ready'}),importCassettes:async files=>{calls.push(files);entries=[{id:'local-a',title:'A',source:'local',available:true}];return entries;},rememberCassette:id=>calls.push(id),forgetMemory:id=>{calls.push(id);return true;}});
  const files=[{name:'A.wav'}];assert.equal(await kit.importFiles(files),true);kit.handleAction('walletRemember','wallet');
  kit.setMemory({wallet:[],receipts:[{id:'receipt-a',title:'Real listening'}],postcards:[]});kit.handleAction('memoryRemove','receipt');
  assert.deepEqual(calls,[files,'local-a','receipt-a']);
});
