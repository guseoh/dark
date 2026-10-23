import {build} from 'esbuild';
import {mkdir,copyFile,readFile,writeFile,cp,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const hash=createHash('sha256');
for(const file of [...(await readdir('src')).filter(f=>f.endsWith('.ts')).map(f=>'src/'+f),'src/adapters/chatgpt.ts','manifest.json'])hash.update(await readFile(file));
const buildRevision=hash.digest('hex').slice(0,12);
await mkdir('dist/licenses',{recursive:true});
for(const entry of ['content','background','popup','options']){
 await build({entryPoints:['src/'+entry+'.ts'],bundle:true,outfile:'dist/'+entry+'.js',format:'iife',target:'chrome120',legalComments:'eof',define:{__BUILD_REVISION__:JSON.stringify(buildRevision)}});
}
for(const entry of ['policy','control','presentation','settings']){
 await build({entryPoints:['src/'+entry+'.ts'],bundle:true,outfile:'dist/'+entry+'.mjs',format:'esm',platform:'node'});
}
for(const file of ['manifest.json','popup.html','popup.css','options.html','THIRD_PARTY_NOTICES.md'])await copyFile(file,'dist/'+file);
await cp('assets/icons','dist/icons',{recursive:true});
await copyFile('node_modules/darkreader/LICENSE','dist/licenses/darkreader-MIT.txt');
const pkg=JSON.parse(await readFile('node_modules/darkreader/package.json','utf8'));
await writeFile('dist/engine-version.json',JSON.stringify({darkreader:pkg.version}));
await writeFile('dist/build-info.json',JSON.stringify({buildRevision}));
