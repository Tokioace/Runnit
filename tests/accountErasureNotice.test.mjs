// No network. Supabase, Auth and Resend are replaced with deterministic test responses.
import test from "node:test";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";
import {timingSafeEqual} from "node:crypto";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../supabase/functions/runnit-test-erasure-receipt/index.js",import.meta.url),"utf8").replace('import { timingSafeEqual } from "node:crypto";','');
const url="https://tbtizimkheozlldcjsbj.supabase.co", secret="sb_secret_"+"x".repeat(32), pub="sb_publishable_"+"y".repeat(32);
const uid=crypto.randomUUID(),session=crypto.randomUUID(),control=crypto.randomUUID(),tag=crypto.randomUUID(),job=crypto.randomUUID();
const claims={sub:uid,role:"authenticated",session_id:session,iss:url+"/auth/v1",exp:Math.floor(Date.now()/1000)+900};
const makeToken=x=>"test."+Buffer.from(JSON.stringify(x)).toString("base64url")+".signature";
const token=makeToken(claims);
const pair={token,control};
const a={phase:"prepare",...pair},b={phase:"complete",...pair};
async function setup(mode){
 let handler,done=false,bound=null,stored=null,settled=null;const mail=[],events=[];
 const variables={SUPABASE_URL:mode==="project"?"https://example.invalid":url,
  SUPABASE_SECRET_KEYS:JSON.stringify({default:secret}),SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:pub}),
  RUNNIT_TEST_RECEIPT_TO:mode==="no_address"?"":"test@example.invalid",RESEND_API_KEY:"re_dummy"};
 const mock=async (target,init)=>{
  const reply=(value,status=200)=>Response.json(value,{status});
  assert.equal(init.redirect,"error");
  assert.equal(init.cache,"no-store");
  const payload=init.body && JSON.parse(init.body);
  events.push(new URL(target).pathname);
  if(target==="https://api.resend.com/emails"){
    mail.push({payload,headers:init.headers});
    if(mode==="timeout")throw Error("redact this token");
    if(mode==="provider")return reply({message:"sensitive diagnostic"},403);
    if(mode==="missing_id")return reply({});
    return reply({id:crypto.randomUUID()});
  }
  assert.equal(new URL(target).origin,url);
  if(target.startsWith(url+"/rest/v1/rpc/")){
    assert.equal(init.headers.apikey,secret);
    if(target.endsWith("runnit_test_erasure_gate")) return reply(true);
    assert.ok(target.endsWith("/runnit_test_receipt"));
    const {p_user,p_session,p_proof,p_job,p_duel,p_step}=payload;
    const block=()=>reply({state:"blocked"});
    if(p_step==="prepare"){
      if(bound || p_user!==uid || p_session!==session || p_duel!==control || !/^[a-f0-9]{64}$/.test(p_proof))return block();
      bound=p_proof;return reply({state:"prepared"});
    }
    if(p_step==="take"){
      if(stored || !p_user || mode==="residual" || !bound || p_user!==uid || p_proof!==bound || !done || p_duel!==control)return block();
      stored=job;return reply({state:"dispatching",job,permitted:mode!=="simulated"});
    }
    if(p_job!==job || settled || !stored || mode==="lost_ack")return block();
    settled=p_step;return reply({state:settled});
  }
  assert.equal(init.headers.apikey,pub);
  if(target.endsWith("/auth/v1/user")){
    if(done && mode!=="active")return reply({error_code:mode==="unrelated_error"?"unknown":"user_not_found"},403);
    return reply({id:uid,email_confirmed_at:"yes",email:"runnit-test-"+tag+"@example.com",app_metadata:{runnit_qa:tag},
      identities:[{provider:mode==="oauth"?"apple":"email"}]});
  }
  assert.ok(target.endsWith("/duels?select=id,expires_at&id=eq."+control));
  return reply((done && mode!=="visible") || mode==="missing_control"?[]:[{id:control,expires_at:new Date(Date.now()+300000).toISOString()}]);
 };
 // Load the checked-in worker with an isolated Deno environment and mock transport.
 runInNewContext(source,{
   Deno:{serve:f=>{handler=f},env:{get:k=>variables[k]}},fetch:mock,timingSafeEqual,
   URL,TextEncoder,Request,Response,crypto,AbortSignal,atob
 });
 const request=async (body,key=secret)=>{
  const r=await handler(new Request(url+"/functions/v1/runnit-test-erasure-receipt",{method:"POST",headers:{apikey:key,"content-type":"application/json"},body:JSON.stringify(body)}));
  const answer=await r.json();assert.deepEqual(Object.keys(answer),["state"]);
  return [r.status,answer.state];
 };
 return {mail,events,request,after(){done=true},settled:()=>settled};
}
for(const mode of ["success","oauth","missing_control","project","residual","active","visible","unrelated_error","simulated","timeout","provider","missing_id","no_address","lost_ack"]){
 test("receipt service: "+mode,async()=>{
 const s=await setup(mode);
 assert.deepEqual(await s.request(a,pub),[403,"blocked"]);
 assert.equal(s.events.length,0);
 if(mode==="project"){assert.deepEqual(await s.request(a),[403,"blocked"]);return;}
 assert.deepEqual(await s.request({phase:"check"}),[200,"ready"]);
 assert.deepEqual(await s.request({...a,to:"someone@example.invalid"}),[400,"blocked"]);
 assert.deepEqual(await s.request({...a,token:makeToken({...claims,exp:1})}),[409,"blocked"]);
 if(["oauth","missing_control"].includes(mode)){assert.deepEqual(await s.request(a),[409,"blocked"]);assert.equal(s.mail.length,0);return;}
 assert.deepEqual(await s.request(a),[200,"prepared"]);
 assert.deepEqual(await s.request(a),[409,"blocked"]);
 assert.deepEqual(await s.request(b),[409,"blocked"]);
 s.after();
 assert.deepEqual(await s.request({...b,token:token+"other"}),[409,"blocked"]);
 const out=await Promise.all([s.request(b),s.request(b)]);
 assert.ok(out.some(x=>x[1]==="blocked"));
 if(["active","visible","unrelated_error","residual"].includes(mode)) {
   assert.equal(s.mail.length,0);assert.ok(out.every(v=>v[1]==="blocked"));return;
 }
 if(mode==="simulated"){assert.equal(s.mail.length,0);assert.equal(s.settled(),"simulated");return;}
 const accepted=mode==="success";
 assert.ok(out.some(x=>x[1]===(accepted?"accepted":"review")));
 assert.equal(s.settled(),mode==="lost_ack"?null:accepted?"accepted":"review");
 assert.deepEqual(await s.request(b),[409,"blocked"]);
 assert.equal(s.mail.length,mode==="no_address"?0:1);
 if(s.mail.length){
  const {payload,headers}=s.mail[0];
  assert.equal(headers["Idempotency-Key"],"runnit-test-erasure-v1-"+job);
  assert.deepEqual(payload.to,["test@example.invalid"]);
  assert.equal(payload.from,"RUNNIT <noreply@runnitapp.com>");
  assert.match(payload.subject,/^TEST/);
  for(const s of [uid,control,tag,job,token,"re_dummy",secret,"<img","<script"])assert.ok(!JSON.stringify(payload).includes(s));
 }
 });
}
