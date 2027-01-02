// V1: local seeded cipher and message sources. Keep this version deterministic
// for saved games and the server's independent reward check.
export const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const GRADES=['Gentle','Classic','Tricky','Fiendish'];
export const LABELS={quote:'Public-domain quotation',original:'An original saying',humor:'A joke',inspiration:'A little encouragement',dragon:'Dragon proclamation',personal:'Personal correspondence from Kae',task:'An optional quest from Kae'};
const quotes=[
 ['Brevity is the soul of wit.','William Shakespeare, Hamlet'],
 ['There is nothing either good or bad, but thinking makes it so.','William Shakespeare, Hamlet'],
 ['Our doubts are traitors, and make us lose the good we oft might win, by fearing to attempt.','William Shakespeare, Measure for Measure'],
 ['The course of true love never did run smooth.','William Shakespeare, A Midsummer Night’s Dream'],
 ['Some are born great, some achieve greatness, and some have greatness thrust upon them.','William Shakespeare, Twelfth Night'],
 ['All that glisters is not gold.','William Shakespeare, The Merchant of Venice'],
 ['It was the best of times, it was the worst of times.','Charles Dickens, A Tale of Two Cities'],
 ['There is nothing in the world so irresistibly contagious as laughter and good humour.','Charles Dickens, A Christmas Carol'],
 ['No one is useless in this world who lightens the burden of it for any one else.','Charles Dickens, Our Mutual Friend'],
 ['I have not the pleasure of understanding you.','Jane Austen, Pride and Prejudice'],
 ['A lady’s imagination is very rapid; it jumps from admiration to love, from love to matrimony in a moment.','Jane Austen, Pride and Prejudice'],
 ['One half of the world cannot understand the pleasures of the other.','Jane Austen, Emma'],
 ['Nobody can be uncheered with a balloon.','A. A. Milne, Winnie-the-Pooh (1926)'],
 ['The only way to get rid of a temptation is to yield to it.','Oscar Wilde, The Picture of Dorian Gray'],
 ['I can resist everything except temptation.','Oscar Wilde, Lady Windermere’s Fan'],
 ['To love oneself is the beginning of a lifelong romance.','Oscar Wilde, An Ideal Husband'],
 ['The world is full of obvious things which nobody by any chance ever observes.','Arthur Conan Doyle, The Hound of the Baskervilles'],
 ['It is a capital mistake to theorize before one has data.','Arthur Conan Doyle, A Scandal in Bohemia'],
 ['The truth is rarely pure and never simple.','Oscar Wilde, The Importance of Being Earnest'],
 ['There is no charm equal to tenderness of heart.','Jane Austen, Emma'],
 ['We are all in the gutter, but some of us are looking at the stars.','Oscar Wilde, Lady Windermere’s Fan'],
 ['Beware of little expenses; a small leak will sink a great ship.','Benjamin Franklin, The Way to Wealth'],
 ['Well done is better than well said.','Benjamin Franklin, Poor Richard’s Almanack'],
 ['The fault, dear Brutus, is not in our stars, but in ourselves.','William Shakespeare, Julius Caesar'],
 ['A little learning is a dangerous thing; drink deep, or taste not the Pierian spring.','Alexander Pope, An Essay on Criticism'],
 ['To err is human; to forgive, divine.','Alexander Pope, An Essay on Criticism'],
 ['Hope springs eternal in the human breast.','Alexander Pope, An Essay on Man'],
 ['The unexamined life is not worth living.','Plato, Apology (traditional translation)'],
 ['You must be the best judge of your own happiness.','Jane Austen, Emma'],
 ['I have been bent and broken, but I hope into a better shape.','Charles Dickens, Great Expectations']
].filter(x=>x[1]&&x[1]!=='Anonymous');
const jokes=[
 ['My calendar challenged me to a duel','Apparently its days are numbered'],
 ['I wrote a book about procrastination','The sequel is coming eventually'],
 ['My houseplant applied for a promotion','It felt it had finally put down roots'],
 ['The detective questioned a suspicious loaf of bread','It refused to rise to the occasion'],
 ['I tried to organize my thoughts alphabetically','The miscellaneous drawer staged a revolt'],
 ['A mushroom entered the talent show','Its performance was spore-adic'],
 ['The nervous book asked for a holiday','It needed some space between the covers'],
 ['My teapot has been studying philosophy','It is developing a very steep learning curve'],
 ['The librarian arrested a dictionary','It was wanted for sentence fragments'],
 ['A snail bought a racing stripe','It said the speed was mostly psychological'],
 ['My sock went missing in the laundry','I suspect it is living under an assumed name'],
 ['The clock filed a formal complaint','Everyone kept taking its time'],
 ['A castle hired a new accountant','The moat was declared a liquid asset'],
 ['A ghost applied for a desk job','Its references were conspicuously transparent'],
 ['The broom refused to discuss its retirement','It preferred to sweep the matter under the rug'],
 ['The owl took up knitting','It was tired of giving a hoot about everything'],
 ['The pencil gave a speech about resilience','It had a point despite all the setbacks'],
 ['The knight bought a second suit of armor','He wanted to change into something less formal'],
 ['My refrigerator is writing a memoir','It remembers every midnight snack'],
 ['The scarecrow started teaching public speaking','Its field experience was impressive'],
 ['A spoon joined an orchestra','It insisted it was a stirring instrument'],
 ['The cobbler started a detective agency','He had a talent for following soles'],
 ['The candle presented a budget proposal','It was burning through its resources'],
 ['The sofa opened a travel agency','It specialized in trips that never left the living room'],
 ['The broom went to a lecture on history','It wanted to learn about sweeping reforms'],
 ['The printer started a business making confetti','It claimed that paper jams were product development'],
 ['The gardener took an afternoon off','The weeds immediately formed a committee'],
 ['The doorknob told a very long story','It took forever to get to the turning point'],
 ['My kettle joined a debating society','It was quickly accused of blowing off steam'],
 ['A hat attended a networking event','It said it was hoping to get ahead'],
 ['A raven opened a stationery store','It had a remarkable stock of fine quills'],
 ['The laundry basket is running for office','Its platform is a load of promises'],
 ['The mirror started a support group','It attracted people who wanted to reflect'],
 ['The cake hired a lawyer','Someone had accused it of being layered with evidence'],
 ['A beetle practiced an elaborate bow','It wanted to be a well-mannered bug'],
 ['The attic posted a job advertisement','Applicants needed to think outside the boxes'],
 ['A chess pawn wrote an autobiography','It was entitled One Step at a Time'],
 ['The kettle married a teacup','Their friends predicted a tempestuous household'],
 ['I offered my plants a motivational speech','They gave me nothing but staunch silence']
];
const beginnings=['Progress can be quiet','Curiosity is a perfectly good compass','Rest is part of a journey','A small kindness has a long reach','Being unfinished is not a flaw','An ordinary day can hold extraordinary things','You are allowed to begin imperfectly','Even a tiny step can change the view','There is room for wonder in a difficult day','Not every moment needs a purpose','A mistake is an interesting piece of evidence','A little courage is still courage'];
const endings=['Not everything worth doing needs an audience.','Make room for what delights you.','You do not have to earn the right to pause.','The next chapter need not resemble the last.','Some discoveries arrive when you stop searching.','There is more than one way forward.','You can take the scenic route.','Leave a little room for serendipity.','No grand announcement is necessary.','One good thing is enough for this moment.','You are not a machine for crossing things off lists.','Tomorrow does not require a perfect rehearsal.'];
const decrees=['By royal decree','Hear ye, inhabitants of the estate','Let the record show','It has come to His Lordship’s attention','A matter of grave draconic importance','For the avoidance of doubt','From the desk of Kaelthar Vexmoor','At the express displeasure of the crown','The royal council has reached a unanimous decision','An official notice from the hoard'];
const demands=['all suspiciously shiny objects are subject to inspection','the finest cushion is now a protected historical monument','a dragon’s nap is never to be described as inactivity','the household may retain its furniture on a provisional basis','any biscuit left unattended is an offering','the official currency of gratitude is sincere admiration','the cat is permitted to maintain her own questionable jurisdiction','no dragon has ever misplaced anything, merely concealed it strategically','all complaints must be submitted in triplicate to the nearest candle','a warm patch of sunlight constitutes sovereign territory','the treasury will not be audited by anyone lacking wings','the word adorable is banned from all formal correspondence'];
const flourishes=['This is not negotiable.','I expect applause.','Naturally, I shall oversee the matter.','Do try to contain your astonishment.','The law is very clear on this point.','You may thank me later.','Your cooperation is almost certainly appreciated.','The minutes shall record my brilliance.','I am prepared to be magnanimous.','The cat has declined to comment.'];
export const clean=s=>typeof s==='string'?s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim():'';
export const normalized=s=>clean(s).toUpperCase();
export const validMessage=s=>typeof s==='string'&&s===clean(s)&&s.length>=28&&s.length<=175&&/^[\x20-\x7e]+$/.test(s)&&new Set(normalized(s).match(/[A-Z]/g)||[]).size>=12&&!/https?:|www\.|[<>_`*]/i.test(s)&&s.split(' ').every(w=>w.length<=24);
export function rng(seed){
 let n=seed>>>0;return ()=>{n=(n+0x6D2B79F5)>>>0;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}
export function categoryFor(seed){
 const r=rng(seed)();return r<.22?'quote':r<.41?'humor':r<.57?'inspiration':r<.73?'dragon':r<.88?'personal':'task';
}
// V1 local seed→message mapping above/below remains frozen for existing
// puzzles. This only chooses whether to request a fresh message on a new draw.
export function drawKindFor(seed){
 const kind=categoryFor(seed);
 return kind==='quote'?(rng(seed^0xB3918D01)()<0.5?'original':null):kind;
}
export const FRESH_KINDS=Object.freeze(['original','humor','inspiration','dragon']);
// Reject stock formulae before comparison, and compare compact contiguous phrases,
// sentence openings/closings and substantial content overlap. Legacy proof is unchanged.
const stock=/\b(by royal decree|hear ye inhabitants of the estate|let the record show|it has come to his lordship|a matter of grave draconic importance|for the avoidance of doubt|from the desk of kaelthar vexmoor|an official notice from the hoard|this is not negotiable|you may thank me later|i expect applause|no dragon has ever misplaced anything|all complaints must be submitted in triplicate)\b/i;
const phraseWords=value=>normalized(value).match(/[A-Z]+(?:'[A-Z]+)?|[0-9]+/g)||[];
export function stockFormula(line){return stock.test(phraseWords(line).join(' '));}
export function repeatedPhrase(line,previous=[]){
 const words=phraseWords(line),key=words.join(' ');
 const shingles=words=>{const result=new Set();for(let i=0;i+4<=words.length;i++){const phrase=words.slice(i,i+4).join(' ');if(phrase.length>=17)result.add(phrase);}return result;};
 const wanted=shingles(words);
 const content=words=>new Set(words.filter(x=>x.length>=4&&!['THAT','THIS','WITH','FROM','HAVE','WILL','YOUR','THEIR','THERE','THESE','THOSE','JUST','WHEN','WHAT','WERE','BEEN','INTO','THAN','THEM','THEN'].includes(x)));
 const a=content(words);
 return previous.some(other=>{const w=phraseWords(other),b=content(w),overlap=[...a].filter(x=>b.has(x)).length;
  return w.join(' ')===key||[...shingles(w)].some(p=>wanted.has(p))
   ||(words.length>=7&&w.length>=7&&(words.slice(0,3).join(' ')===w.slice(0,3).join(' ')||words.slice(-3).join(' ')===w.slice(-3).join(' ')))
   ||(overlap>=5&&overlap/Math.min(a.size,b.size)>=.8&&overlap/(a.size+b.size-overlap)>=.55);
 });
}
export const DRAW_WEIGHTS=Object.freeze({quote:11,original:11,humor:19,inspiration:16,dragon:16,personal:15,task:12});
export function shuffledDraws(seed,questPercent=DRAW_WEIGHTS.task){
 // Preserve relative proportions of non-quest categories, rounding by
 // largest remainder so every deck still has exactly 100 cards.
 const q=Number.isInteger(questPercent)&&questPercent>=0&&questPercent<=100?questPercent:DRAW_WEIGHTS.task;
 const rows=Object.entries(DRAW_WEIGHTS).filter(([k])=>k!=='task').map(([k,n])=>({k,exact:n*(100-q)/88}));
 let remainder=100-q-rows.reduce((sum,x)=>sum+Math.floor(x.exact),0);
 const ranked=[...rows].sort((a,b)=>(b.exact%1)-(a.exact%1));
 const plus=new Set(ranked.slice(0,remainder).map(x=>x.k));
 const weights={...Object.fromEntries(rows.map(x=>[x.k,Math.floor(x.exact)+Number(plus.has(x.k))])),task:q};
 const random=rng(seed),bag=Object.entries(weights).flatMap(([kind,n])=>Array(n).fill(kind));
 for(let i=bag.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}
 return bag;
}
export function seedForKind(seed,kind){
 const random=rng(seed^0x8291da3c);let candidate=seed;
 for(let i=0;i<4096;i++){
  if((drawKindFor(candidate)??'quote')===kind)return candidate;
  candidate=Math.floor(random()*4294967296);
 }
 return candidate;
}
export function recentPromptLines(history,kind){
 // Pure generic writing doesn't need estate notes or actual personal tasks.
 const candidates=history.filter(x=>x&&validMessage(x.line)&&
  (kind==='personal'?x.category==='personal':FRESH_KINDS.includes(x.category)||x.category==='quote'));
 return [...candidates.filter(x=>x.category===kind),...candidates.filter(x=>x.category!==kind)].slice(0,8).map(x=>x.line);
}
function pick(a,r){return a[Math.floor(r()*a.length)];}
export function localMessage(seed){
 const r=rng(seed^0x7189a23),selected=categoryFor(seed);
 let category=selected,attribution='',line;
 if(category==='quote'){const q=pick(quotes,r);[line,attribution]=q;}
 else if(category==='humor'){line=pick(jokes,r).join('. ')+'.';}
 else if(category==='inspiration'){line=pick(beginnings,r)+'. '+pick(endings,r);}
 else {category='dragon';line=pick(decrees,r)+', '+pick(demands,r)+'. '+pick(flourishes,r);}
 line=clean(line);
 // All procedural clauses are authored, not arbitrary AI text. If a rare
 // combined line is too long, remove the optional final flourish.
 if(!validMessage(line)){line=clean(line.split('. ')[0]+'.');}
 if(!validMessage(line)){line='A dragon may be small in stature, but the royal ego requires its own postal code.';category='dragon';attribution='';}
 return {line,category,attribution};
}
export function taskMessage(title,seed){
 const r=rng(seed^0x887313);
 const formats=[
  t=>`${t}. Your dragon considers this a perfectly respectable use of a spare moment.`,
  t=>`If the mood takes you, ${t}. Kae will not be checking up on you.`,
  t=>`The estate could benefit from one small thing: ${t}.`,
  t=>`${t}. I shall reserve my most dignified approving nod for the occasion.`,
  t=>`Nothing monumental today. ${t}, if convenient.`,
  t=>`A small opportunity has presented itself: ${t}. Even dragons appreciate practical triumphs.`,
  t=>`${t}. Sometimes the tiniest victories deserve the largest dragon.`,
  t=>`My attention has wandered toward a rather mundane possibility: ${t}.`,
  t=>`${t}. I offer this idea in the full spirit of optional correspondence.`,
  t=>`Not everything in the estate requires a ceremony. ${t}, if you wish.`
 ];
 const line=clean(pick(formats,r)(title));
 return validMessage(line)?line:clean(title+'. Your participation is entirely optional.');
}
// A Sattolo shuffle is bijective and has no fixed points.
export function substitution(seed){
 const a=[...ALPHABET],r=rng(seed^0x8b31d4e5);
 for(let i=25;i>0;i--){const j=Math.floor(r()*i);[a[i],a[j]]=[a[j],a[i]];}
 return Object.fromEntries([...ALPHABET].map((c,i)=>[c,a[i]]));
}
export function encode(line,seed){
 const key=substitution(seed);
 return normalized(line).replace(/[A-Z]/g,c=>key[c]);
}
export function decode(cipher,guesses,blank='_'){
 return cipher.replace(/[A-Z]/g,c=>guesses[c]||blank);
}
export function checkedGuesses(guesses){
 if(!guesses||typeof guesses!=='object'||Array.isArray(guesses))return false;
 const pairs=Object.entries(guesses);
 return pairs.every(([a,b])=>/^[A-Z]$/.test(a)&&typeof b==='string'&&/^[A-Z]$/.test(b)&&a!==b)&&new Set(pairs.map(x=>x[1])).size===pairs.length;
}
export function assign(guesses,cipher,plain){
 if(!/^[A-Z]$/.test(cipher)||!(plain===''||/^[A-Z]$/.test(plain))||plain===cipher)return guesses;
 const next={...guesses};delete next[cipher];
 if(plain){for(const [key,value] of Object.entries(next))if(value===plain)delete next[key];next[cipher]=plain;}
 return next;
}
export function solved(cipher,guesses,line){
 return checkedGuesses(guesses)&&decode(cipher,guesses)===normalized(line);
}
export function clues(line,seed,grade){
 const cipher=encode(line,seed),letters=[...new Set(cipher.match(/[A-Z]/g)||[])],key=substitution(seed),inverse=Object.fromEntries(Object.entries(key).map(([p,c])=>[c,p]));
 const r=rng(seed^0x63174);for(let i=letters.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[letters[i],letters[j]]=[letters[j],letters[i]];}
 // Difficulty changes prefilled clues, not the substitution or message source.
 const count={Gentle:5,Classic:3,Tricky:1,Fiendish:0}[grade]??1;
 return Object.fromEntries(letters.slice(0,count).map(c=>[c,inverse[c]]));
}
export function correctLetter(line,seed,cipherLetter){return Object.keys(substitution(seed)).find(k=>substitution(seed)[k]===cipherLetter);}
// A hint is a board-wide audit, never a function of the selected letter.
export function applyHint(cipher,guesses,seed,random=Math.random){
 const letters=[...new Set(cipher.match(/[A-Z]/g)||[])],key=substitution(seed);
 const inverse=Object.fromEntries(Object.entries(key).map(([p,c])=>[c,p]));
 const wrong=letters.filter(c=>guesses[c]&&guesses[c]!==inverse[c]);
 if(wrong.length){const next={...guesses};for(const c of wrong)delete next[c];return {guesses:next,removed:wrong,added:null};}
 const available=letters.filter(c=>!guesses[c]);
 if(!available.length)return {guesses,removed:[],added:null};
 const c=available[Math.min(available.length-1,Math.floor(random()*available.length))];
 return {guesses:{...guesses,[c]:inverse[c]},removed:[],added:{cipher:c,plain:inverse[c]}};
}
export function validSeed(s){return Number.isInteger(s)&&s>=0&&s<=4294967295;}
export function proof(seed,cipher,guesses){
 if(!validSeed(seed)||typeof cipher!=='string'||cipher.length>175||!checkedGuesses(guesses))return null;
 const plain=decode(cipher,guesses);
 if(!validMessage(plain)||plain.includes('_')||encode(plain,seed)!==cipher)return null;
 return plain;
}
export async function fingerprint(line){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized(line)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
