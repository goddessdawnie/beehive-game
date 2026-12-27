import {createPuzzleSearch} from './kaedoku-generate.js';
self.onmessage=({data})=>{
 try{
  const {n,tier,seed,recent,blocked}=data,search=createPuzzleSearch(n,tier,seed,recent,blocked);
  const start=performance.now();let puzzle=null;
  while(!puzzle&&performance.now()-start<5500)puzzle=search.step();
  self.postMessage(puzzle);
 }catch{self.postMessage(null);}
};
