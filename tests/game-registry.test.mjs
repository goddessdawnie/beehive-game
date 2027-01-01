import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installedGames,enabledGames,renderGameRegistry} from '../js/game-registry.js';
test('registry preserves existing games by default and ignores unknown executable names',()=>{
 assert.deepEqual([...enabledGames([])],installedGames);
 const set=enabledGames([{game_key:'sudoku',enabled:false},{game_key:'javascript:alert(1)',enabled:true}]);
 assert.equal(set.has('sudoku'),false);assert.equal(set.has('javascript:alert(1)'),false);
});
test('disabling the active game closes its panel and disables its menu button; enabling restores it',()=>{
 const nodes=new Map();
 for(const id of ['play-library',...installedGames.flatMap(key=>['open-'+key,'play-'+key])]){
  const classes=new Set(id.startsWith('play-')&&id!=='play-sudoku'?['hidden']:[]);
  nodes.set(id,{disabled:false,classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k),toggle(k,on){on?classes.add(k):classes.delete(k);}}});
 }
 const doc={getElementById:id=>nodes.get(id)};
 renderGameRegistry(doc,enabledGames([{game_key:'sudoku',enabled:false}]));
 assert.equal(nodes.get('open-sudoku').disabled,true);
 assert.equal(nodes.get('open-sudoku').classList.contains('game-registry-hidden'),true);
 assert.equal(nodes.get('play-sudoku').classList.contains('hidden'),true);
 assert.equal(nodes.get('play-library').classList.contains('hidden'),false);
 renderGameRegistry(doc,enabledGames([]));assert.equal(nodes.get('open-sudoku').disabled,false);
});

test('fresh Play shell version-matches coordinated cache-sensitive assets',()=>{
 const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
 const html=read('index.html');
 const revision=html.match(/\.\/js\/game-registry\.js\?v=([^'"]+)/)?.[1];
 assert.ok(revision,'A fresh shell must not import a potentially stale registry URL');
 for(const file of ['gem-vault-ui','nonogram-ui']){
  assert.ok(html.includes('./js/'+file+'.js?v='+revision),'Coordinated UI URL must be version-matched');
  assert.ok(read('js/'+file+'.js').includes('./play-task-exchange.js?v='+revision),'Nested shared dependency must also be cache-busted');
 }
 assert.ok(html.includes('./css/beehive.css?v='+revision));
 assert.ok(read('js/nonogram-ui.js').includes('./nonogram.js?v='+revision),'Changed game logic must be cache-busted too');
 assert.ok(html.includes('./js/kaedoku-ui.js?v='+revision));
 for(const [file,dependency] of [['kaedoku-ui','kaedoku-generate'],['kaedoku-ui','kaedoku-draw'],['kaedoku-draw','kaedoku-worker'],['kaedoku-worker','kaedoku-generate'],['kaedoku-generate','kaedoku-logic']])assert.ok(read('js/'+file+'.js').includes('./'+dependency+'.js?v='+revision),'Fresh generator and worker assets must agree');
});
test('owner can hide all three legacy links while keeping Wordle and our games',()=>{
 const hidden=['sudoku','wumpus','2048'];
 const enabled=enabledGames(hidden.map(game_key=>({game_key,enabled:false})));
 assert.deepEqual([...enabled],installedGames.filter(key=>!hidden.includes(key)));
 assert.ok(enabled.has('nonogram'));assert.ok(enabled.has('wordle'));
});
test('an older cached HTML shell is safe with the fresh source registry',async()=>{
 const previous=globalThis.document;
 const legacy=installedGames.filter(key=>key!=='nonogram');
 globalThis.document={getElementById(id){return legacy.some(key=>id==='open-'+key||id==='play-'+key)?{}:null;}};
 try{
  const fresh=await import('../js/game-registry.js?older-shell-fixture');
  assert.deepEqual([...fresh.installedGames],legacy);
  assert.ok(fresh.enabledGames([]).has('wordle'));
  assert.ok(!fresh.enabledGames([]).has('nonogram'),'Missing markup never makes older navigation throw');
 }finally{
  if(previous===undefined)delete globalThis.document;else globalThis.document=previous;
 }
});
