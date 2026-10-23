import {build} from 'esbuild';
import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
await mkdir('dist/licenses',{recursive:true});
for (const entry of ['content','background','popup']) {
 await build({entryPoints:[`src/${entry}.ts`],bundle:true,outfile:`dist/${entry}.js`,format:'iife',target:'chrome120',legalComments:'eof'});
}
await build({entryPoints:['src/policy.ts'],bundle:true,outfile:'dist/policy.mjs',format:'esm',platform:'node'});
for (const file of ['manifest.json','popup.html','popup.css','THIRD_PARTY_NOTICES.md']) await copyFile(file,`dist/${file}`);
await copyFile('node_modules/darkreader/LICENSE','dist/licenses/darkreader-MIT.txt');
const pkg=JSON.parse(await readFile('node_modules/darkreader/package.json','utf8'));
await writeFile('dist/engine-version.json',JSON.stringify({darkreader:pkg.version}));
await build({entryPoints:['src/control.ts'],bundle:true,outfile:'dist/control.mjs',format:'esm',platform:'node'});
