import {luminance} from './policy';
// Dark transparent logos disappear on a converted page. Invert only those, never photos.
const MARK='data-dark-logo',MAX_WIDTH=400,MAX_HEIGHT=120,MAX_IMAGES=300;
type Load=(url:string)=>Promise<Blob>;
let style:HTMLStyleElement|undefined,epoch=0,load:Load,timers:ReturnType<typeof setTimeout>[]=[];
const results=new Map<string,Promise<boolean>>(),queue=new Set<HTMLImageElement>();let active=0;
export function isDarkLogo(pixels:ArrayLike<number>):boolean{
 let clear=0,solid=0,dark=0,light=0;const total=pixels.length/4;
 for(let i=0;i<pixels.length;i+=4){
  if(pixels[i+3]<26){clear++;continue;}if(pixels[i+3]<128)continue;
  solid++;const value=luminance([pixels[i],pixels[i+1],pixels[i+2]]);if(value<.1)dark++;else if(value>.6)light++;
 }
 return clear/total>=.1&&solid/total>=.01&&dark/solid>=.15&&light/solid<=.1;
}
function read(image:HTMLImageElement,width:number,height:number):Uint8ClampedArray{
 const scale=Math.min(1,160/width,80/height),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
 const context=canvas.getContext('2d',{willReadFrequently:true})!;context.drawImage(image,0,0,canvas.width,canvas.height);return context.getImageData(0,0,canvas.width,canvas.height).data;
}
async function analyse(image:HTMLImageElement,url:string,width:number,height:number){
 try{return isDarkLogo(read(image,width,height));}catch{/* Cross-origin pixels need a separate copy. */}
 const blob=await load(url),data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
 const copy=new Image();copy.src=data;await copy.decode();return isDarkLogo(read(copy,width,height));
}
function onDarkBackground(image:Element){
 for(let element:Element|null=image;element;element=element.parentElement){
  const css=getComputedStyle(element);if(element===image&&css.filter!=='none'&&!image.hasAttribute(MARK)||css.backgroundImage!=='none')return false;
  const color=css.backgroundColor.match(/^rgba?\(([^)]+)\)$/)?.[1].split(',').map(Number);if(!color)return false;
  if((color[3]??1)<.1)continue;return element!==image&&(color[3]??1)>.9&&luminance(color)<.2;
 }
 return false;
}
async function check(image:HTMLImageElement,id:number){
 const url=image.currentSrc||image.src,box=image.getBoundingClientRect();
 if(!url||!image.complete||box.width<12||box.height<8||box.width>MAX_WIDTH||box.height>MAX_HEIGHT||!onDarkBackground(image)){image.removeAttribute(MARK);return;}
 let result=results.get(url);if(!result){if(results.size>=1000)results.clear();result=analyse(image,url,box.width,box.height).catch(()=>false);results.set(url,result);}
 const dark=await result;if(id===epoch&&(image.currentSrc||image.src)===url)image.toggleAttribute(MARK,dark);
}
function pump(){const id=epoch;while(active<4&&queue.size){const image=queue.values().next().value!;queue.delete(image);active++;void check(image,id).catch(()=>{}).finally(()=>{active--;pump();});}}
function scan(){for(const image of [...document.images].slice(0,MAX_IMAGES))queue.add(image);pump();}
function later(run:()=>void,ms:number){const timer=setTimeout(()=>{timers=timers.filter(t=>t!==timer);run();},ms);timers.push(timer);}
// Load events do not bubble, but the capture phase sees images that are added or replaced later.
function loaded(event:Event){const image=event.target;if(image instanceof HTMLImageElement)later(()=>{queue.add(image);pump();},300);}
export function startLogos(fetcher:Load){
 if(style)return;load=fetcher;epoch++;style=document.createElement('style');style.className='darkreader dark-logo';style.textContent='img['+MARK+']{filter:invert(1) hue-rotate(180deg)!important}';
 (document.head??document.documentElement).append(style);document.addEventListener('load',loaded,true);
 // Backgrounds are converted in steps, so look again after the page has settled.
 later(scan,300);later(scan,2000);
}
export function stopLogos(){
 if(!style)return;epoch++;style.remove();style=undefined;timers.forEach(clearTimeout);timers=[];queue.clear();document.removeEventListener('load',loaded,true);
 document.querySelectorAll('img['+MARK+']').forEach(image=>image.removeAttribute(MARK));
}
