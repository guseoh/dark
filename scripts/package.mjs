import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const pkg=JSON.parse(await readFile('package.json','utf8')),manifest=JSON.parse(await readFile('dist/manifest.json','utf8'));
if(pkg.version!==manifest.version)throw Error('Manifest/package version mismatch');
const root=['manifest.json','content.js','frame.js','frame-engine.js','background.js','popup.js','options.js','popup.html','options.html','popup.css','THIRD_PARTY_NOTICES.md','build-info.json','engine-version.json'];
async function files(dir){const result=[];for(const e of await readdir('dist/'+dir,{withFileTypes:true})){if(e.isDirectory())throw Error('Unexpected nested release directory');result.push(dir+'/'+e.name);}return result;}
const names=[...root,...await files('icons'),...await files('licenses')].sort();
for(const reference of [manifest.background.service_worker,manifest.action.default_popup,manifest.options_ui.page,...Object.values(manifest.icons),...Object.values(manifest.action.default_icon)])if(!names.includes(reference))throw Error('Missing manifest reference '+reference);
if((await readFile('dist/licenses/darkreader-MIT.txt','utf8'))!==(await readFile('node_modules/darkreader/LICENSE','utf8')))throw Error('Engine license mismatch');
function crc32(buffer){let crc=0xffffffff;for(const b of buffer){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
const chunks=[],central=[];let offset=0;
for(const name of names){
 if(!/^(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+$/.test(name))throw Error('Unsafe archive path');
 const body=await readFile('dist/'+name),filename=Buffer.from(name),crc=crc32(body),local=Buffer.alloc(30);
 local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(body.length,18);local.writeUInt32LE(body.length,22);local.writeUInt16LE(filename.length,26);
 chunks.push(local,filename,body);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(body.length,20);c.writeUInt32LE(body.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);central.push(c,filename);offset+=local.length+filename.length+body.length;
}
const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(names.length,8);end.writeUInt16LE(names.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
const zip=Buffer.concat([...chunks,directory,end]),name='dark-'+pkg.version+'-chrome.zip';await mkdir('release',{recursive:true});await writeFile('release/'+name,zip);await writeFile('release/SHA256SUMS',createHash('sha256').update(zip).digest('hex')+'  '+name+'\n');
console.log(JSON.stringify({file:'release/'+name,files:names.length,bytes:zip.length}));
