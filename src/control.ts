import type {Theme} from './policy';
export async function settle(read:()=>Theme, valid:()=>boolean, wait:(ms:number)=>Promise<void>, now=Date.now, timeout=2000) {
 const deadline=now()+timeout;let previous:Theme='UNKNOWN';
 while(now()<deadline && valid()) {
  const theme=read();
  if(theme===previous && theme!=='UNKNOWN')return {theme,settled:true};
  previous=theme;await wait(150);
 }
 return {theme:'UNKNOWN' as Theme,settled:false};
}
export class OscillationGuard {
 private events:{apply:boolean,time:number,signature:string}[]=[];
 reset(){this.events=[];}
 record(apply:boolean,signature:string,time=Date.now()){
  const last=this.events.at(-1);
  if(last?.signature!==signature)this.events=[];
  if(this.events.at(-1)?.apply===apply)return false;
  this.events=this.events.filter(event=>time-event.time<10000);
  this.events.push({apply,signature,time});
  return this.events.length>=6;
 }
}
