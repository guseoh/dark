import {darkReaderPlugin,ENGINE_PATCH} from './darkreader-patch.mjs';
import {build} from 'esbuild';
import {mkdir,copyFile,readFile,writeFile,cp,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const hash=createHash('sha256');
async function files(dir){const list=[];for(const e of await readdir(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory())list.push(...await files(p));else list.push(p);}return list;}
for(const file of [...await files('src'),...await files('assets/icons'),'scripts/build.mjs','scripts/darkreader-patch.mjs','package-lock.json','manifest.json','popup.html','options.html','popup.css','THIRD_PARTY_NOTICES.md'].sort())hash.update(file).update(await readFile(file));
const buildRevision=hash.digest('hex').slice(0,12);
await mkdir('dist/licenses',{recursive:true});
for(const entry of ['content','frame','frame-engine','background','popup','options']){
 await build({entryPoints:['src/'+entry+'.ts'],bundle:true,outfile:'dist/'+entry+'.js',format:'iife',plugins:[darkReaderPlugin],target:'chrome120',legalComments:'eof',define:{__BUILD_REVISION__:JSON.stringify(buildRevision)}});
}
for(const entry of ['policy','control','presentation','settings','preferences','brightness','connection','logos']){
 await build({entryPoints:['src/'+entry+'.ts'],bundle:true,outfile:'dist/'+entry+'.mjs',format:'esm',platform:'node',define:{__BUILD_REVISION__:JSON.stringify(buildRevision)}});
}
for(const file of ['manifest.json','popup.html','popup.css','options.html','THIRD_PARTY_NOTICES.md'])await copyFile(file,'dist/'+file);
await cp('assets/icons','dist/icons',{recursive:true});
await copyFile('node_modules/darkreader/LICENSE','dist/licenses/darkreader-MIT.txt');
const pkg=JSON.parse(await readFile('node_modules/darkreader/package.json','utf8'));
await writeFile('dist/engine-version.json',JSON.stringify({darkreader:pkg.version,patches:[ENGINE_PATCH]}));
await writeFile('dist/build-info.json',JSON.stringify({buildRevision}));
