import {chromium} from 'playwright';
import {mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
await mkdir('assets/icons',{recursive:true});
const browser=await chromium.launch({channel:'chromium',headless:true});
try{
 const page=await browser.newPage({viewport:{width:160,height:160},deviceScaleFactor:1});
 for(const face of ['on','off','native'])for(const size of [16,24,32,48,128]){
  const svg=await readFile('assets/icon-source/face-'+face+'.svg','utf8');
  // Radii and edges sit on the 8-unit grid, so the 16px version stays sharp.
  await page.setContent('<style>html,body{margin:0;background:transparent}svg{display:block;width:'+size+'px;height:'+size+'px}</style>'+svg);
  await page.locator('svg').screenshot({path:path.resolve('assets/icons/face-'+face+'-'+size+'.png'),omitBackground:true});
 }
}finally{await browser.close();}
console.log('Generated ON/OFF/AUTO PNGs.');
