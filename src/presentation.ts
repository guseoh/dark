import type {Mode,Profile,ReasonCode} from './policy';
import type {PolicySource,ActivationMode,Tuning} from './preferences';
// What a page tells its frames.
export interface FrameState{active:boolean;checking:boolean;mode:Mode;brightness:number;tuning:Tuning}
export interface Snapshot {
 tuning?:Tuning;
 state:string;reason:string;reasonCode:ReasonCode;mode:Mode;effectiveMode:Mode;
 profile:Profile;effectiveProfile:Profile;paused:boolean;warning:string;warningCode:string;
 documentToken:string;stateVersion:number;generation:number;original:string;version:string;buildRevision:string;
 resourceOrigins?:string[];brightness?:number;scope?:string;temporary?:boolean;metrics?:{checks:number;lastCheckMs:number;applies:number};
 source?:PolicySource;activationMode?:ActivationMode;systemDark?:boolean|null;blockingGate?:'permission'|'pause'|'system'|'temporary'|'none';page?:{origin:string;path:string;host:string};
}
const reasons:Partial<Record<ReasonCode,string>>={
 LOW_SAMPLES:'판단에 필요한 배경·글자 표본이 부족해 원본을 유지합니다.',
 SIGNAL_CONFLICT:'밝고 어두운 영역 또는 테마 신호가 충돌해 원본을 유지합니다.',
 UNSETTLED:'페이지 테마가 안정되지 않아 자동 적용을 보류했습니다.',
 UNSUPPORTED_BACKGROUND:'배경 이미지·필터 등 해석하기 어려운 배경을 보존합니다.',
 OSCILLATION:'반복 전환을 감지했습니다. 다시 검사로 재시도할 수 있습니다.'
};
export function presentation(s:Pick<Snapshot,'state'|'reason'|'reasonCode'>){
 if(s.reasonCode==='SYSTEM_LIGHT')return {face:'off',token:'OFF',badge:'',title:'시스템 라이트 · 원본 유지',reason:'시스템 테마에 맞추고 있습니다. 설정에서 항상 사용으로 바꿀 수 있습니다.'};
 if(s.reasonCode==='SYSTEM_UNKNOWN')return {face:'native',token:'확인 필요',badge:'?',title:'시스템 테마 확인 필요',reason:'색상 선호를 확인하지 못해 원본을 유지합니다.'};
 if(s.state==='APPLIED')return {face:'on',token:'ON',badge:'',title:s.reasonCode==='FORCED'?'강제 다크 적용 중':'다크 모드 적용 중',reason:s.reason};
 if(s.state==='NATIVE_DARK')return {face:'native',token:'AUTO',badge:'',title:'사이트 다크 모드 유지 중',reason:'이미 어두운 페이지라 추가 변환하지 않습니다.'};
 if(s.state==='PAUSED')return {face:'off',token:'OFF',badge:'',title:'이번 실행 동안 일시 중지됨',reason:'사이트별 설정은 보존됩니다. 다시 사용하면 기존 정책을 적용합니다.'};
 if(s.state==='BYPASSED')return {face:'off',token:'OFF',badge:'',title:'원본으로 표시 중',reason:'이 사이트에서 추가 변환을 끈 상태입니다.'};
 if(s.state==='PERMISSION_REQUIRED'||s.state==='UNAVAILABLE')return {face:'off',token:'권한',badge:'',title:'이 사이트의 권한이 필요합니다',reason:'허용하면 이 사이트에서만 테마를 확인합니다.'};
 // Without access Chrome hides the address, so a browser page and a site that is not allowed look the same.
 if(s.state==='INACTIVE')return {face:'off',token:'OFF',badge:'',title:'이 페이지에서 사용하지 않음',reason:''};
 if(s.state==='UNSUPPORTED')return {face:'native',token:'지원 제한',badge:'',title:'이 페이지는 변환할 수 없습니다',reason:'브라우저 내부 페이지·PDF 등은 지원 범위 밖입니다.'};
 if(s.state==='CHECKING')return {face:'native',token:'확인 중',badge:'…',title:'페이지 테마 확인 중',reason:'원본 배경과 글자색을 확인합니다.'};
 if(s.state==='DISCONNECTED')return {face:'native',token:'연결 확인',badge:'!',title:'페이지 연결이 끊겼습니다',reason:'다시 연결하고 현재 문서 상태를 확인하세요.'};
 if(s.state==='ERROR')return {face:'native',token:'확인 필요',badge:'!',title:'변환을 중단했습니다',reason:s.reason};
 return {face:'native',token:'판단 보류',badge:'…',title:'자동 적용을 보류했습니다',reason:reasons[s.reasonCode]??s.reason};
}
