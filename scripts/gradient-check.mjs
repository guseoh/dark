import {build} from 'esbuild';
import {createServer} from 'node:http';
import {mkdir} from 'node:fs/promises';
await mkdir('work/gradient',{recursive:true});
await build({entryPoints:['tests/gradient-harness.ts'],bundle:true,format:'iife',outfile:'work/gradient/harness.js'});
const {readFile}=await import('node:fs/promises');
const html=`<!doctype html><html><meta charset="utf-8"><title>Dark gradient regression</title>
<style>
body{margin:0;padding:32px;min-height:100vh;background:linear-gradient(135deg,#f8f9fa 0%,#f0f8f0 100%);color:#222}
.card{padding:24px;background:white;color:#222;border:1px solid #ddd}p{margin:20px 0}
button{margin:8px;padding:12px}img{width:80px;height:80px}#result{white-space:pre-wrap}
</style><h1>밝은 그라데이션 다크 변환 검증</h1><p>페이지 배경과 글자 대비를 함께 검사합니다.</p><p>이미지는 보존되어야 합니다.</p>
<div class="card"><h2>본문 카드</h2><p>그라데이션을 분석해야 자동 모드에서 적용됩니다.</p><p>원본 유지로 돌아가면 색상이 복원됩니다.</p>
<img alt="red square" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Crect width='80' height='80' fill='red'/%3E%3C/svg%3E"></div>
<button id="apply">자동 판정 후 적용</button><button id="remove">원본 복원</button><pre id="result" role="status">준비됨</pre>
<script src="/harness.js"></script></html>`;
createServer(async(req,res)=>{res.setHeader('Content-Type',req.url==='/harness.js'?'text/javascript':'text/html; charset=utf-8');res.end(req.url==='/harness.js'?await readFile('work/gradient/harness.js'):html);}).listen(4317,'127.0.0.1',()=>console.log('http://127.0.0.1:4317'));
