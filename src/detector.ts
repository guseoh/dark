import {chatgptHint} from './adapters/chatgpt';
import {classify,luminance,type Theme,type ReasonCode} from './policy';
let surfaces=new WeakSet<Element>();
export function themeSurface(element:Element){return surfaces.has(element);}
// Chrome keeps modern color spaces in computed styles, so let its own canvas convert them to sRGB.
const MODERN_COLOR=/^(?:oklch|oklab|lch|lab|color)\([^()]+\)$/;
const converted=new Map<string,number[]|null>();let converter:CanvasRenderingContext2D|null|undefined;
function modernColor(color:string):number[]|null {
 const known=converted.get(color);if(known!==undefined)return known;
 if(converter===undefined){const canvas=document.createElement('canvas');canvas.width=canvas.height=1;converter=canvas.getContext('2d',{willReadFrequently:true});}
 let result:number[]|null=null;
 if(converter&&CSS.supports('color',color)){
  converter.clearRect(0,0,1,1);converter.fillStyle=color;converter.fillRect(0,0,1,1);
  const [r,g,b,a]=converter.getImageData(0,0,1,1).data;result=[r,g,b,a/255];
 }
 if(converted.size>=500)converted.clear();
 converted.set(color,result);return result;
}
function rgba(color:string):number[]|null {
 const match=color.match(/^rgba?\(([^)]+)\)$/);
 if(!match) return MODERN_COLOR.test(color)?modernColor(color):null;
 const values=match[1].split(',').map(Number);
 return values.length>=3 && values.every(Number.isFinite)?[...values.slice(0,3),values[3]??1]:null;
}
type Style=Pick<CSSStyleDeclaration,'filter'|'mixBlendMode'|'opacity'|'backgroundColor'|'backgroundImage'|'color'>;
function styleOf(element:Element,styles:WeakMap<Element,Style>){
 let cached=styles.get(element);if(!cached){const s=getComputedStyle(element);cached={filter:s.filter,mixBlendMode:s.mixBlendMode,opacity:s.opacity,backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,color:s.color};styles.set(element,cached);surfaces.add(element);}return cached;
}
// Real sites such as GitHub nest visible content more than 12 levels below the painted ancestor.
const ANCESTOR_LIMIT=64;
function background(element:Element,styles:WeakMap<Element,Style>,canvas:()=>number[]|null):number[]|null {
 let remaining=1, rgb=[0,0,0], current:Element|null=element;
 for(let depth=0;current && depth<ANCESTOR_LIMIT;depth++,current=current.parentElement) {
  const css=styleOf(current,styles);
  if(css.filter!=='none'||css.mixBlendMode!=='normal'||Number(css.opacity)<1) return null;
  let color=rgba(css.backgroundColor);
  if(css.backgroundImage!=='none') {
   // Computed opaque gradients can be measured without interpreting photos.
   // Be conservative about multiple layers and alpha stops.
   const image=css.backgroundImage;
   if(!/^(linear|radial)-gradient\(/.test(image) || /url\(|\),\s*(?:linear|radial|repeating)-gradient\(/.test(image)) return null;
   const stops=(image.match(/(?:rgba?|oklch|oklab|lch|lab|color)\([^()]+\)/g)??[]).map(rgba);
   if(stops.length<2 || stops.some(stop=>!stop || stop[3]!==1)) return null;
   color=[0,1,2].map(index=>stops.reduce((sum,stop)=>sum+stop![index],0)/stops.length);
   color.push(1);
  }
  if(!color) return null;
  for(let i=0;i<3;i++) rgb[i]+=color[i]*color[3]*remaining;
  remaining*=1-color[3];
  if(remaining<.001) return rgb;
 }
 if(current) return null;
 // Resolve the browser's actual system canvas color instead of assuming white.
 const base=canvas();if(!base)return null;
 return rgb.map((value,index)=>value+base[index]*remaining);
}
export function themeHint():Theme {
 const root=document.documentElement;
 const verified=chatgptHint(location.hostname,root);if(verified!=='UNKNOWN')return verified;
 const value=root.getAttribute('data-theme')??root.getAttribute('data-color-mode')??root.getAttribute('data-color-scheme')??root.getAttribute('data-bs-theme');
 if(value==='dark'||root.classList.contains('dark')) return 'DARK';
 if(value==='light'||root.classList.contains('light')) return 'LIGHT';
 return 'UNKNOWN';
}
export function diagnose():{theme:Theme,reasonCode:ReasonCode} {
 surfaces=new WeakSet<Element>();
 const styles=new WeakMap<Element,Style>(),backgrounds=new WeakMap<Element,number[]|null>();let base:number[]|null|undefined;
 const canvas=()=>{if(base!==undefined)return base;const p=document.createElement('span');p.dataset.darkProbe='';p.style.cssText='position:fixed;visibility:hidden;color:Canvas';document.documentElement.append(p);base=rgba(getComputedStyle(p).color);p.remove();return base;};
 const bgOf=(e:Element)=>{if(backgrounds.has(e))return backgrounds.get(e)!;const b=background(e,styles,canvas);backgrounds.set(e,b);return b;};
 const samples:number[]=[], texts:number[]=[], nearby=new Set<Element>();let unsupported=0;
 for(let y=0;y<4;y++) for(let x=0;x<4;x++) {
  const element=document.elementFromPoint(innerWidth*(x+.5)/4,innerHeight*(y+.5)/4);
  if(!element || element.closest('img,video,canvas,svg,.darkreader')) continue;
  const bg=bgOf(element); if(bg) samples.push(luminance(bg));else unsupported++;
  let current:Element|null=element;
  for(let depth=0;current&&depth<3;depth++,current=current.parentElement){
   nearby.add(current);
   // Anchor at the hit-tested element, not the start of a long parent's children.
   let before=current.previousElementSibling,after=current.nextElementSibling;
   for(let offset=0;offset<4;offset++){
    if(before){nearby.add(before);before=before.previousElementSibling;}
    if(after){nearby.add(after);after=after.nextElementSibling;}
   }
   for(const child of Array.from(current.children).slice(0,8))nearby.add(child);
  }
 }
 const candidate=classify(samples);
 if(candidate==='UNKNOWN'||candidate==='MIXED') return {theme:candidate,reasonCode:candidate==='MIXED'?'SIGNAL_CONFLICT':samples.length<8?(unsupported?'UNSUPPORTED_BACKGROUND':'LOW_SAMPLES'):'SIGNAL_CONFLICT'};
 // Bounded traversal: do not scan entire large conversations.
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT);
 let count=0,node:Node|null=walker.currentNode;const queue=Array.from(nearby);const visited=new Set<Element>();
 while((queue.length || node) && count++<500 && texts.length<6) {
  const fromQueue=queue.length>0;
  const element=fromQueue?queue.shift()!:node as Element;
  if(!fromQueue)node=walker.nextNode();
  if(visited.has(element))continue;
  visited.add(element);
  if(!element.closest('script,style,.darkreader') && Array.from(element.childNodes).some(n=>n.nodeType===3 && n.textContent?.trim())) {
   const box=element.getBoundingClientRect();
   if(box.width && box.height && box.bottom>0 && box.top<innerHeight && box.right>0 && box.left<innerWidth) {
    const bg=bgOf(element),fg=rgba(styleOf(element,styles).color);
    if(bg && fg && fg[3]===1) texts.push(luminance(fg)-luminance(bg));
   }
  }
 }
 const agreements=texts.filter(delta=>candidate==='DARK'?delta>.15:delta<-.15).length;
 if(texts.length<2 || agreements<Math.min(3,texts.length)) return {theme:'UNKNOWN',reasonCode:texts.length<2?'LOW_SAMPLES':'SIGNAL_CONFLICT'};
 const hint=themeHint();
 return hint!=='UNKNOWN' && hint!==candidate?{theme:'UNKNOWN',reasonCode:'SIGNAL_CONFLICT'}:{theme:candidate,reasonCode:candidate==='DARK'?'NATIVE_DARK':'LIGHT_CONFIRMED'};
}

export function detect():Theme {return diagnose().theme;}
