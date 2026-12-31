// A bounded importer for the same CC0 artwork source as the bundled catalog.
// Never send owner data or credentials to the remote source.
import {pictureGridFromRgba,analyzeBinaryNonogram,binaryPictureMask} from '../../../js/picture-grid.js';
export const ATLAS_REVISION='bf78f8c8cbafa6d07718111a94d41e2dd79ddaa7';
const BASE='https://datasets-server.huggingface.co';
const DATASET='Angais/pixel-art-atlas-1.4m';
const PREFIX='/cached-assets/'+DATASET+'/--/'+ATLAS_REVISION+'/--/default/train/';
// Multiword names must match the full subject rather
// than a fragment in an arbitrary caption. Exclude weapons and risky topics
// simply by admitting a curated vocabulary of ordinary objects/creatures.
const categoryPatterns=[
 ['animals', /^(?:cat|kitten|dog|puppy|fox|wolf|bear|rabbit|hare|squirrel|deer|horse|pony|cow|ox|goat|sheep|pig|hedgehog|badger|raccoon|tiger|lion|leopard|zebra|giraffe|elephant|monkey|koala|panda|otter|seal|walrus|narwhal|dolphin|whale|turtle|tortoise|frog|toad|snake|lizard|gecko|dragonfly|butterfly|moth|bee|ladybug|beetle|snail|crab|lobster|octopus|squid|fish|goldfish|shark|seahorse|penguin|owl|robin|raven|crow|parrot|duck|goose|swan|chicken|rooster|hummingbird|peacock|flamingo|tree frog|komodo dragon)$/],
 ['nature',/^(?:rose|sunflower|daisy|tulip|lily|orchid|bluebell|lavender|snowdrop|violet|iris|poppy|lotus|cactus|fern|mushroom|toadstool|oak|maple|willow|pine|spruce|tree|acorn|pinecone|leaf|autumn leaf|rainbow|cloud|snowflake|ice shard|star|moon|sun|flower pot|watering can|stacked stones|shadow rose)$/],
 ['food',/^(?:apple|pear|peach|plum|cherry|raspberry|strawberry|blueberry|blackberry|orange|lemon|lime|banana|avocado|mango|pineapple|watermelon|grape|grapes|kiwi|coconut|peanut|walnut|pecan|chestnut|cabbage|broccoli|carrot|cucumber|radish|onion|garlic|tomato|potato|zucchini|pumpkin|squash|bread|baguette|croissant|muffin|pancake|waffle|cupcake|cake|cookie|donut|doughnut|pretzel|cheese|block of feta|egg|fried egg|sandwich|pizza|burger|salad|chicken tenders|soda bottle|teacup|sushi|dumpling)$/],
 ['home',/^(?:desk|armchair|table|vase|kettle|sock|umbrella|mitten|teapot|button|basket|candle|bowl|bed|sofa|mug|cup|pillow|plate|lamp|lantern|candelabra|refrigerator|dutch oven|stock pot|spatula|nightstand|deck chair|pitcher|pet bowl|mailbox|window|dormer window|cupboard|bookshelf|shoebox|scrunchie|blanket|clock|apron|towel|chair)$/],
 ['fantasy',/^(?:dragon|unicorn|winged unicorn|fairy|phoenix|slime|crystal slime|charm|crystal charm|amethyst|ruby|emerald|sapphire|crystal|potion bottle|tall potion bottle|wand|gnarled wand|compass|coin|tome|scroll|double-rolled scroll|parchment|toy castle|star ornament|crown)$/],
 ['objects',/^(?:tambourine|violin|sailboat|trumpet|easel|binoculars|harp|flute|piano|guitar|drum|bagpipes|music box|camera|camera lens|picture book|open book|book|notebook|pencil|pen|pastel stick|paintbrush|palette|quill|fountain pen|telescope|magnifying glass|teddy bear|beach ball|baseball|tennis racket|gear cog|stack of gifts|gift|paper lantern|sky lantern|workbench|toolbox|bracelet|cuff bracelet|heart-shaped sunglasses|dress shoe|coat|moccasin|hot air balloon|bicycle)$/]
];
const captionPattern=/^[a-z0-9][a-z0-9 ,.'-]{0,95}$/i;
export function atlasCandidate(entry){
 const r=entry?.row,idx=entry?.row_idx;
 if(!r||!Number.isInteger(idx)||idx<0||idx>=1405308||!Number.isInteger(r.row_id)||r.row_id<0||r.row_id>=1500000||
    r.image?.width!==16||r.image?.height!==16||typeof r.caption!=='string'||!captionPattern.test(r.caption)||
    typeof r.subject!=='string'||!captionPattern.test(r.subject))return null;
 const category=categoryPatterns.find(([,rx])=>rx.test(r.subject.toLowerCase()))?.[0];
 if(!category)return null;
 let url;try{url=new URL(r.image.src);}catch{return null;}
 if(url.origin!==BASE||url.username||url.password||url.pathname!==PREFIX+idx+'/image/image.png')return null;
 return {id:'atlas-'+String(r.row_id).padStart(7,'0'),title:r.caption,category,tags:[r.subject],
  source:{collection:'pixel-art-atlas-1.4m',rowId:r.row_id,license:'CC0-1.0',revision:ATLAS_REVISION},url:url.href};
}
async function boundedBytes(response,limit){
 if(!response.ok||!response.body)throw Error('Source unavailable');
 const reader=response.body.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>limit)throw Error('Oversized source response');parts.push(value);
 }}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}return bytes;
}
// Restricted decoder for the pinned source's non-interlaced RGBA8 16×16 PNGs.
// Use the platform inflater, cap both compressed and inflated sizes; don't
// accept arbitrary dimensions, color types or external image references.
export async function decodeAtlasPng(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<45||bytes.length>8192||
  ![137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))throw Error('Invalid PNG');
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),parts=[];let pos=8,header=false,end=false,total=0;
 while(pos+12<=bytes.length){
  const n=data.getUint32(pos),type=String.fromCharCode(...bytes.slice(pos+4,pos+8));
  if(n>8192||pos+12+n>bytes.length)throw Error('Invalid chunk');
  const start=pos+8;
  if(!header){
   if(type!=='IHDR'||n!==13||data.getUint32(start)!==16||data.getUint32(start+4)!==16||
    bytes[start+8]!==8||bytes[start+9]!==6||bytes[start+10]!==0||bytes[start+11]!==0||bytes[start+12]!==0)throw Error('Unsupported PNG');
   header=true;
  }else if(type==='IDAT'){parts.push(bytes.slice(start,start+n));total+=n;}
  else if(type==='IEND'){if(n!==0)throw Error('Invalid PNG end');end=true;break;}
  pos+=n+12;
 }
 if(!header||!end||!total)throw Error('Incomplete PNG');
 const compressed=new Uint8Array(total);let at=0;for(const p of parts){compressed.set(p,at);at+=p.length;}
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'));
 const raw=await boundedBytes(new Response(stream),1040);
 if(raw.length!==1040)throw Error('Unexpected PNG layout');
 const out=new Uint8Array(1024),paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<16;y++){
  const f=raw[y*65];if(f>4)throw Error('Unsupported PNG filter');
  for(let x=0;x<64;x++){
   const i=y*64+x,a=x>=4?out[i-4]:0,b=y>0?out[i-64]:0,c=y>0&&x>=4?out[i-68]:0;
   out[i]=(raw[y*65+1+x]+[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][f])&255;
  }
 }return out;
}
export function certifyAtlasGrid(candidate,rgba){
 const {url,...metadata}=candidate;
 const grid=pictureGridFromRgba({...metadata,width:16,height:16,rgba,maxColors:8});
 const mask=Array.from(binaryPictureMask(grid)).join(''),fill=mask.replaceAll('0','').length;
 if(fill<48||fill>208||analyzeBinaryNonogram(grid).status!=='solved')return null;
 return {...grid,binaryNonogram:'solved'};
}
export async function gatherPictureBatch(offset,{fetcher=fetch,target=12,maxCandidates=32}={}){
 if(!Number.isInteger(offset)||offset<0||offset>=1405308)throw Error('Invalid source offset');
 const query=new URL('/rows',BASE);
 for(const [k,v] of Object.entries({dataset:DATASET,config:'default',split:'train',offset:String(offset),length:'100'}))query.searchParams.set(k,v);
 const page=JSON.parse(new TextDecoder().decode(await boundedBytes(await fetcher(query,{redirect:'error',signal:AbortSignal.timeout(15000)}),256000)));
 if(!Array.isArray(page.rows)||page.partial!==false||page.rows.length===0||page.rows.length>100||page.rows.some(x=>!Number.isInteger(x.row_idx)||x.row_idx<offset||x.row_idx>=offset+100))throw Error('Unexpected source page');
 const groups=new Map();
 for(const row of page.rows){const c=atlasCandidate(row);if(c){if(!groups.has(c.category))groups.set(c.category,[]);groups.get(c.category).push(c);}}
 const candidates=[],subjects=new Set();
 while(groups.size&&candidates.length<maxCandidates){
  for(const [category,group] of groups){const c=group.shift();if(!group.length)groups.delete(category);
   if(c&&!subjects.has(c.tags[0])&&candidates.length<maxCandidates){subjects.add(c.tags[0]);candidates.push(c);}
  }
 }
 const grids=[],masks=new Set();let downloaded=0;
 for(let start=0;start<candidates.length&&grids.length<target;start+=4){
  const batch=await Promise.all(candidates.slice(start,start+4).map(async c=>{
   try{const rgba=await decodeAtlasPng(await boundedBytes(await fetcher(c.url,{redirect:'error',signal:AbortSignal.timeout(8000)}),8192));downloaded++;return certifyAtlasGrid(c,rgba);}
   catch{return null;}
  }));
  for(const g of batch){if(!g||grids.length>=target)continue;const mask=Array.from(binaryPictureMask(g)).join('');if(!masks.has(mask)){masks.add(mask);grids.push(g);}}
 }
 // A total transport/decoder failure must retry the same page, not consume
 // the source cursor. Valid metadata with no eligible pictures advances.
 return {grids,advance:candidates.length===0||downloaded>0};
}
