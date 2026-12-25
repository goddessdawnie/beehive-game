import {generate} from '../js/kaedoku.js';
import {writeFileSync} from 'node:fs';
const bank={};
for(const n of [5,7,9]){
  bank[n]=[];
  const seen=new Set();
  const target=n===9?32:64;
  for(let seed=1;bank[n].length<target;seed++){
    const p=generate(n,seed);
    if(!p)continue;
    const key=p.regions.join('');
    if(seen.has(key))continue;
    seen.add(key); bank[n].push(key);
  }
  console.log(n,bank[n].length);
}
writeFileSync(new URL('../js/kaedoku-puzzles.js',import.meta.url),'// Deterministically generated and unique-solution verified territory layouts.\nexport const puzzleBank = '+JSON.stringify(bank,null,2)+';\n');
