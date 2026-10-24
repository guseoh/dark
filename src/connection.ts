import type {Snapshot} from './presentation';
import type {Mode} from './policy';
import type {Selection} from './preferences';
declare const __BUILD_REVISION__:string;
export async function request(message:object){const result=await chrome.runtime.sendMessage(message);if(result?.error)throw Error(result.error);return result;}
export class DocumentConnection{
 private port?:chrome.runtime.Port;private attempts=0;private connecting?:Promise<void>;private closed=false;private lastVersion=-1;private disconnectedWhileConnecting=false;
 current?:Snapshot;readonly buildRevision=__BUILD_REVISION__;
 constructor(readonly tabId:number,private expectedToken:string|undefined,private changed:(s:Snapshot)=>void,private failed:(message:string)=>void){}
 get compatible(){return !!this.current&&this.current.version===chrome.runtime.getManifest().version&&this.current.buildRevision===this.buildRevision;}
 get target(){const s=this.current;if(!s?.page||!this.compatible)throw Error('현재 문서를 확인한 뒤 다시 시도하세요.');return {tabId:this.tabId,documentToken:s.documentToken,locationKey:s.page.origin+s.page.path,buildRevision:this.buildRevision};}
 private accept(s:Snapshot){
  if(!s||typeof s.documentToken!=='string'||typeof s.stateVersion!=='number')throw Error('문서 응답을 확인할 수 없습니다.');
  if(this.expectedToken&&s.documentToken!==this.expectedToken)throw Error('문서가 변경되었습니다. 설정을 다시 여세요.');
  this.expectedToken=s.documentToken;if(s.stateVersion<this.lastVersion)return;this.lastVersion=s.stateVersion;this.current=s;this.changed(s);
 }
 start(){if(this.connecting)return this.connecting;this.connecting=this.connect().finally(()=>{this.connecting=undefined;if(this.disconnectedWhileConnecting&&!this.closed){this.disconnectedWhileConnecting=false;void this.start();}});return this.connecting;}
 private async connect(){
  while(!this.closed&&this.attempts<3){
   const attempt=this.attempts++;if(attempt)await new Promise(r=>setTimeout(r,attempt===1?250:1000));if(this.closed)return;
   try{
    await request({type:'dark:activate',tabId:this.tabId,documentToken:this.expectedToken});if(this.closed)return;
    const s=await chrome.tabs.sendMessage(this.tabId,{type:'dark:status'}) as Snapshot;if(this.closed)return;this.accept(s);
    if(!this.compatible){this.failed('확장이 갱신되었습니다. 입력을 보존하고 페이지를 직접 새로고침하세요.');return;}
    const old=this.port;this.port=undefined;old?.disconnect();const p=chrome.tabs.connect(this.tabId,{name:'dark:status'});this.port=p;
    p.onMessage.addListener(next=>{if(this.closed||this.port!==p)return;try{this.accept(next);}catch(e){this.failed(String(e));this.close();}});
    p.onDisconnect.addListener(()=>{if(this.closed||this.port!==p)return;this.port=undefined;if(this.attempts>=3){this.failed('연결하지 못했습니다. 다시 연결해 주세요.');return;}this.failed('페이지 연결을 다시 확인합니다.');if(this.connecting)this.disconnectedWhileConnecting=true;else void this.start();});return;
   }catch(e){const message=String(e);if(/권한|새로고침|문서.*변경/.test(message)){this.failed(message);return;}if(this.attempts===3)this.failed('연결하지 못했습니다. 다시 연결하거나 입력을 보존하고 페이지를 새로고침하세요.');}
  }
 }
 retry(){if(!this.connecting&&!this.closed){this.attempts=0;return this.start();}return this.connecting;}
 preview(type:'preview'|'cancel-preview'|'commit-preview'|'diagnostic-toggle',values:object={}){try{if(this.compatible)this.port?.postMessage({type,documentToken:this.current!.documentToken,...values});}catch{/* Disconnect restores previews in the controller. */}}
 command(command:'check'|'diagnostics'){return request({type:'dark:document-command',target:this.target,command});}
 close(){this.closed=true;this.port?.disconnect();this.port=undefined;}
}
export function saveEffective(connection:DocumentConnection,s:Snapshot,values:{mode?:Mode;selection?:Selection}){
 if(!s.page)throw Error('문서 범위를 확인할 수 없습니다.');
 if(s.source?.rule)return request({type:'dark:rule-save',target:connection.target,rule:{...s.source.rule,...values}});
 return request({type:'dark:save',target:connection.target,host:s.page.host,...values});
}
