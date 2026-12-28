const {test}=require('node:test');
const assert=require('node:assert/strict');
const {environment,plan,run,dependencyPreflight}=require('../scripts/release-gate.cjs');
const entry=(name,file=true)=>({name,isFile:()=>file});
const exists=p=>p.endsWith('package.json');
test('website gate strips production, payment and runtime settings',()=>{
 assert.deepEqual(environment({PATH:'/bin',DATABASE_URL:'secret',RESEND_API_KEY:'secret',NODE_OPTIONS:'--require x',NEXT_PUBLIC_CRUUZ_API_URL:'https://production.invalid'}),{PATH:'/bin',CI:'1',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_CRUUZ_API_URL:'https://api.example.invalid'});
});
test('website gate refuses dotenv and empty discovery; explicit file list only',()=>{
 assert.throws(()=>plan('/tmp/web',p=>exists(p)||p.endsWith('.env.local'),()=>[]),/dotenv/);
 assert.throws(()=>plan('/tmp/web',exists,()=>[]),/No website/);
 const checks=plan('/tmp/web',exists,()=>[entry('z.test.cjs'),entry('a.test.cjs'),entry('opt-in.cjs'),entry('directory.test.cjs',false)]);
 assert.equal(checks.length,4);assert.deepEqual(checks[0].args,['--test','--test-concurrency=1','tests/a.test.cjs','tests/z.test.cjs']);
 assert.deepEqual(checks.map(x=>x.name),['Website full regression','Website lint','Website typecheck','Website build']);
});
test('failure, signal and missing process do not become a pass, and shell is disabled',()=>{
 const checks=plan('/tmp/web',exists,()=>[entry('a.test.cjs')]);const outcomes=[{status:0},{status:1},{status:null,signal:'SIGTERM'},{status:null,error:Error('missing')}];
 assert.equal(run(checks,{root:'/tmp/web',env:{DATABASE_URL:'secret'},log:()=>{},spawn(_command,_args,opts){assert.equal(opts.cwd,'/tmp/web');assert.equal(opts.shell,false);assert.equal(opts.env.DATABASE_URL,undefined);return outcomes.shift();}}),false);
 assert.equal(run(checks,{log:()=>{},spawn:()=>({status:0})}),true);
 assert.equal(run([],{log:()=>{}}),false);
});

test('partial npm extraction stops before release checks and identifies missing dependencies',()=>{
 assert.doesNotThrow(()=>dependencyPreflight('/tmp/web',()=>true));
 assert.throws(()=>dependencyPreflight('/tmp/web',p=>!p.includes('typescript')), /dependencies incomplete:.*typescript.*No release checks were passed/);
 assert.throws(()=>dependencyPreflight('/tmp/web',p=>!p.includes('eslint')&&!p.includes('next')), /eslint.*next/);
 assert.throws(()=>dependencyPreflight('/tmp/web',p=>!p.endsWith('package-lock.json')), /package-lock.json/);
});
