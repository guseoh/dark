// Persisted values and engine messages always use engine units.
export const STANDARD_BRIGHTNESS=90,SOFT_BRIGHTNESS=85;
export function displayBrightness(engine:number){return engine+10;}
export function engineBrightness(display:number){
 if(!Number.isInteger(display)||display<80||display>130)throw Error('밝기는 80~130 정수여야 합니다.');
 return display-10;
}
