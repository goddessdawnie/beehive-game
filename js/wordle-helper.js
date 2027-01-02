import {grade} from './wordle-grade.js?v=20270102-kaedoku11';

// Exact feedback matching, rather than independently merging gray/yellow sets,
// preserves repeated-letter multiplicity and positions across all guesses.
export function normalizeRows(rows) {
 if(!Array.isArray(rows)||rows.length<1||rows.length>6)return null;
 const normalized=rows.map(r=>({word:String(r.word??'').trim().toUpperCase(),colors:Array.isArray(r.colors)?r.colors.join(''):String(r.colors??'').toUpperCase()}));
 if(normalized.some(r=>!/^[A-Z]{5}$/.test(r.word)||!/^[BGY]{5}$/.test(r.colors)||r.colors==='GGGGG'))return null;
 return [...new Map(normalized.map(r=>[r.word+':'+r.colors,r])).values()].sort((a,b)=>(a.word+':'+a.colors).localeCompare(b.word+':'+b.colors,'en'));
}
export function candidateWords(rows,lexicon) {
 const evidence=normalizeRows(rows);
 return evidence ? lexicon.filter(word=>/^[A-Z]{5}$/.test(word)&&evidence.every(r=>grade(r.word,word)===r.colors)) : [];
}
export async function lookupInstance(rows) {
 const evidence=normalizeRows(rows);
 if(!evidence)return null;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('wordle-helper-v1:'+evidence.map(r=>r.word+':'+r.colors).join(',')));
 return 'lookup:'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
