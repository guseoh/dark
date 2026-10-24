export type Mode = 'auto' | 'preserve' | 'force';
export type Profile = 'standard' | 'soft';
export type Theme = 'LIGHT' | 'DARK' | 'MIXED' | 'UNKNOWN';
export type ReasonCode = 'NATIVE_DARK'|'USER_PRESERVE'|'FORCED'|'LIGHT_CONFIRMED'|'LOW_SAMPLES'|'SIGNAL_CONFLICT'|'UNSETTLED'|'UNSUPPORTED_BACKGROUND'|'PERMISSION_REQUIRED'|'SESSION_PAUSED'|'CONNECTION_LOST'|'CHECKING'|'OSCILLATION'|'ERROR'|'SYSTEM_LIGHT'|'SYSTEM_UNKNOWN';
export function mode(value: unknown): Mode {return value==='preserve'||value==='force'?value:'auto';}
export function profile(value: unknown): Profile {return value==='soft'?'soft':'standard';}
export function decide(setting:Mode,theme:Theme) {
 if(setting==='preserve')return {apply:false,state:'BYPASSED',reason:'사용자 설정에 따라 원본 유지 중',reasonCode:'USER_PRESERVE' as ReasonCode};
 if(setting==='force')return {apply:true,state:'APPLIED',reason:'사용자 설정에 따라 강제 다크 적용 중',reasonCode:'FORCED' as ReasonCode};
 if(theme==='LIGHT')return {apply:true,state:'APPLIED',reason:'밝은 원본 페이지를 다크 모드로 변환했습니다',reasonCode:'LIGHT_CONFIRMED' as ReasonCode};
 if(theme==='DARK')return {apply:false,state:'NATIVE_DARK',reason:'원본 다크 모드 유지 중',reasonCode:'NATIVE_DARK' as ReasonCode};
 return {apply:false,state:'PRESERVED',reason:'판단이 어려워 원본 유지 중',reasonCode:(theme==='MIXED'?'SIGNAL_CONFLICT':'LOW_SAMPLES') as ReasonCode};
}
export function classify(samples:number[]):Theme {
 if(samples.length<8)return 'UNKNOWN';
 const dark=samples.filter(x=>x<=.12).length/samples.length,light=samples.filter(x=>x>=.65).length/samples.length;
 if(dark>=.25&&light>=.25)return 'MIXED';
 return dark>=.75?'DARK':light>=.75?'LIGHT':'UNKNOWN';
}
export function luminance(rgb:number[]) {
 const linear=rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
 return linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
}
export function siteModes(value:unknown):Record<string,unknown> {return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
