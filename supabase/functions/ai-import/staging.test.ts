// Isolated service fixtures only; no real project, credentials, provider calls or writes.
Deno.env.set('SUPABASE_URL','https://staging.supabase.co');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY','test-only-service-placeholder');
Deno.env.set('AI_IMPORT_DEPLOYMENT_MODE','staging');
Deno.env.set('AI_IMPORT_STAGING_PROJECT_REF','staging');
Deno.env.set('AI_IMPORT_PRODUCTION_PROJECT_REF','production');
Deno.env.set('AI_IMPORT_ALLOWED_PREVIEW_ORIGINS','https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app');
const {handler}=await import('./handler.ts');
function assert(value:unknown,message:string){if(!value)throw new Error(message);}
Deno.test('staging exact CORS, foreign JWT denial and current database roles',async()=>{
  const original=globalThis.fetch;let role='admin';let count=0;
  const origin='https://deploy-preview-4--poetic-daffodil-d1058f.netlify.app';
  globalThis.fetch=async(input,init)=>{
    count++;const req=new Request(input,init);const path=new URL(req.url).pathname;
    assert(req.url.startsWith('https://staging.supabase.co/'),'Request escaped staging project');
    const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
    if(path==='/auth/v1/user')return req.headers.get('authorization')==='Bearer foreign-production-jwt'?json({message:'invalid JWT'},401):json({id:'90000000-0000-0000-0000-000000000001',is_anonymous:false});
    if(path==='/rest/v1/profiles')return json({role});
    if(path==='/rest/v1/rpc/ai_import_guard')return json(null);
    if(path==='/rest/v1/ai_import_jobs')return json([]);
    throw new Error('Unexpected service or provider request');
  };
  const call=(token:string,source=origin)=>handler(new Request('http://local/ai-import',{method:'POST',headers:{origin:source,'content-type':'application/json',authorization:token?`Bearer ${token}`:''},body:JSON.stringify({action:'list',bankId:'90000000-0000-0000-0000-000000000030'})}));
  try{
    const preflight=await handler(new Request('http://local/ai-import',{method:'OPTIONS',headers:{origin}}));assert(preflight.status===204,'Staging preflight failed');assert(preflight.headers.get('Access-Control-Allow-Origin')===origin,'Origin not exact');
    const before=count;assert((await call('stage-jwt','https://poetic-daffodil-d1058f.netlify.app')).status===403,'Production origin accepted by staging');assert(count===before,'Denied origin caused backend access');
    assert((await call('')).status===401,'Missing JWT accepted');assert((await call('foreign-production-jwt')).status===401,'Foreign JWT accepted');
    role='student';assert((await call('stage-jwt')).status===403,'Student granted import access');
    role='admin';assert((await call('stage-jwt')).status===200,'Staging admin denied');
    role='owner';assert((await call('stage-jwt')).status===200,'Staging owner denied');
  }finally{globalThis.fetch=original;}
});
