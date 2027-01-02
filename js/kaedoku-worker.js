import {createPuzzleSearch,generationBudgetMs} from './kaedoku-generate.js?v=20270102-kaedoku11';
self.onmessage=({data})=>{
 try{
  const {n,tier,seed,recent,blocked}=data,search=createPuzzleSearch(n,tier,seed,recent,blocked);
  const start=performance.now();let puzzle=null;
  while(!puzzle&&performance.now()-start<generationBudgetMs)puzzle=search.step();
  self.postMessage(puzzle);
 }catch{self.postMessage(null);}
};
