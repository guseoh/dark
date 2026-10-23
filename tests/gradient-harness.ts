import {detect} from '../src/detector';
import {apply,remove} from '../src/engine';
function snapshot(){
 return {theme:detect(),background:getComputedStyle(document.body).backgroundImage,text:getComputedStyle(document.body).color,
  card:getComputedStyle(document.querySelector('.card')!).backgroundColor,imageFilter:getComputedStyle(document.querySelector('img')!).filter,
  styles:document.querySelectorAll('style.darkreader').length};
}
document.querySelector('#apply')!.addEventListener('click',()=>{
 const before=snapshot();
 if(before.theme!=='LIGHT'){document.querySelector('#result')!.textContent=JSON.stringify({error:'Expected LIGHT',before});return;}
 apply();
 setTimeout(()=>{document.querySelector('#result')!.textContent=JSON.stringify({before,after:snapshot()},null,2);},700);
});
document.querySelector('#remove')!.addEventListener('click',()=>{
 remove();document.querySelector('#result')!.textContent=JSON.stringify({restored:snapshot()},null,2);
});
