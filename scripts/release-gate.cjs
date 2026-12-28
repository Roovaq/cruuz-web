#!/usr/bin/env node
// Run from any directory using installed dependencies; no install, deployment or provider credentials.
const {spawnSync}=require('node:child_process');
const {existsSync,readdirSync,statSync}=require('node:fs');
const {resolve,join,dirname}=require('node:path');
const ROOT=resolve(__dirname,'..');
function environment(env=process.env){
 const keep=new Set(['path','home','userprofile','appdata','localappdata','systemroot','systemdrive','windir','comspec','pathext','temp','tmp','tmpdir','lang','lc_all']);
 return {...Object.fromEntries(Object.entries(env).filter(([key])=>keep.has(key.toLowerCase()))),CI:'1',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_CRUUZ_API_URL:'https://api.example.invalid'};
}
function plan(root=ROOT,exists=existsSync,read=readdirSync){
 if(!exists(join(root,'package.json')))throw Error('Website package.json missing.');
 for(const file of ['.env','.env.local','.env.test','.env.test.local','.env.production','.env.production.local','.env.development','.env.development.local']){
  if(exists(join(root,file)))throw Error('Refuse dotenv files; use a clean website checkout.');
 }
 const tests=read(join(root,'tests'),{withFileTypes:true}).filter(x=>x.isFile()&&x.name.endsWith('.test.cjs')).map(x=>'tests/'+x.name).sort();
 if(!tests.length)throw Error('No website regression tests found.');
 const npm=(args)=>process.platform==='win32'?{command:process.execPath,args:[join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),...args]}:{command:'npm',args};
 return [
  {name:'Website full regression',command:process.execPath,args:['--test','--test-concurrency=1',...tests]},
  {name:'Website lint',...npm(['run','lint'])},
  {name:'Website typecheck',command:process.execPath,args:['node_modules/typescript/bin/tsc','--noEmit']},
  {name:'Website build',...npm(['run','build'])},
 ];
}
// A failed npm extraction leaves a partial node_modules tree. Diagnose before
// launching expensive checks; do not install, delete or silently skip them.
function dependencyPreflight(root=ROOT,file=path=>{try{return statSync(path).isFile();}catch{return false;}}){
 const required=['package-lock.json','node_modules/typescript/lib/typescript.js','node_modules/typescript/bin/tsc','node_modules/eslint/bin/eslint.js','node_modules/next/dist/bin/next'];
 const missing=required.filter(path=>!file(join(root,path)));
 if(missing.length)throw Error('Website dependencies incomplete: '+missing.join(', ')+'. Check physical disk capacity and filesystem; run a successful npm ci in a clean NTFS checkout before retrying. No release checks were passed.');
}
function run(checks,{root=ROOT,spawn=spawnSync,env=process.env,log=console.log}={}){
 const results=checks.map(check=>{
  log('\n=== '+check.name+' ===');
  const r=spawn(check.command,check.args,{cwd:root,env:environment(env),stdio:'inherit',shell:false});
  return {name:check.name,passed:r.status===0&&!r.error&&!r.signal};
 });
 log('\nCRUUZ website release gate:');
 for(const r of results)log((r.passed?'PASS  ':'FAIL  ')+r.name);
 return results.length===4&&results.every(r=>r.passed);
}
if(require.main===module){
 try{const checks=plan();dependencyPreflight();if(!run(checks))process.exitCode=1;else console.log('Local website regression/build passed; authenticated browser, provider and hosted acceptance remain separate.');}
 catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={environment,plan,run,dependencyPreflight};
