// Append only: saved puzzle IDs and earned achievement IDs depend on existing indices.
import {generate} from '../js/kaedoku.js';
import {gradePuzzle,rewardCoins} from '../js/kaedoku-logic.js';
import {puzzleBank,puzzleGrades} from '../js/kaedoku-puzzles.js';
import {writeFileSync} from 'node:fs';
const n=Number(process.argv[2]),count=Number(process.argv[3]),seedStart=Number(process.argv[4]??100000);
if(![5,7,9].includes(n)||!Number.isInteger(count)||count<1||count>100||!Number.isInteger(seedStart))throw Error('Usage: node scripts/generate-kaedoku.mjs <5|7|9> <count> [seed]');
const bank=structuredClone(puzzleBank),grades=structuredClone(puzzleGrades),seen=new Set(bank[n]);
const target=bank[n].length+count;
for(let seed=seedStart;bank[n].length<target;seed++){
 const p=generate(n,seed);if(!p)continue;
 const layout=p.regions.join('');if(seen.has(layout))continue;
 const {tier}=gradePuzzle(n,p.regions);
 // Rewarded puzzles need a matching reviewed server migration before release.
 if(rewardCoins(tier))continue;
 seen.add(layout);bank[n].push(layout);grades[n].push(tier);
}
writeFileSync(new URL('../js/kaedoku-puzzles.js',import.meta.url),'// Original unique-solution boards; append-only stable indices.\nexport const puzzleBank = '+JSON.stringify(bank,null,2)+';\nexport const puzzleGrades = '+JSON.stringify(grades,null,2)+';\n');
console.log('Appended '+count+' unrewarded '+n+'x'+n+' puzzles; previous IDs preserved.');
