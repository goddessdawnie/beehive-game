import {generationWatchdogMs} from './kaedoku-generate.js?v=20270102-kaedoku11';
export function generateInWorker(request){
 return new Promise(resolve=>{
  let worker,timer;
  const done=value=>{clearTimeout(timer);worker?.terminate();resolve(value);};
  try{
   worker=new Worker(new URL('./kaedoku-worker.js?v=20270102-kaedoku11',import.meta.url),{type:'module'});
   worker.onmessage=e=>done(e.data);worker.onerror=()=>done(null);
   timer=setTimeout(()=>done(null),generationWatchdogMs);worker.postMessage(request);
  }catch{done(null);}
 });
}
