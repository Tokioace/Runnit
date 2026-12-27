// RUNNIT-TEST only. No account administration. No caller-supplied recipient.
// Use the project's default server API key on apikey, never a mobile client.
import { timingSafeEqual } from "node:crypto";
const origin = "https://tbtizimkheozlldcjsbj.supabase.co";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encode = value => new TextEncoder().encode(value);
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2,"0")).join("");
const reply = (status,state) => Response.json({state},{status,headers:{"cache-control":"no-store"}});
function envKey(name, fallback) {
  const values = Deno.env.get(name);
  return (values && JSON.parse(values).default) || Deno.env.get(fallback) || "";
}
function matches(supplied, expected) {
  if (!expected || expected.length < 24 || !supplied || supplied.length > 4096) return false;
  const x = encode(supplied), y = encode(expected);
  return x.length === y.length && timingSafeEqual(x,y);
}
function readSessionClaims(value) {
  if (typeof value !== "string" || value.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) throw Error();
  const part=value.split(".")[1].replaceAll("-","+").replaceAll("_","/");
  const claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));
  if (typeof claims.sub!=="string" || typeof claims.session_id!=="string" || !uuid.test(claims.sub) || !uuid.test(claims.session_id) || claims.iss!==origin+"/auth/v1" ||
      claims.role!=="authenticated" || !Number.isSafeInteger(claims.exp) || claims.exp*1000<=Date.now()+30000) throw Error();
  // Decoded claims are never trusted on their own. Verify through Auth at preparation,
  // bind the exact token to that request and require explicit denial after erasure.
  return claims;
}
async function request(path,key,token,data) {
  const headers={apikey:key,Accept:"application/json","x-client-info":"runnit/sprint-60-v1"};
  if (token) headers.Authorization="Bearer "+token;
  if (data) headers["Content-Type"]="application/json";
  const res=await fetch(origin+path,{method:data?"POST":"GET",headers,
    body:data?JSON.stringify(data):undefined,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
  return {status:res.status,value:await res.json()};
}
async function invoke(key,fn,payload) {
  const r=await request("/rest/v1/rpc/"+fn,key,key.startsWith("eyJ")?key:null,payload);
  if(r.status!==200) throw Error();
  return r.value;
}
async function notify(job) {
  // A separate short-lived database permit AND a server-side test destination are required.
  const to=Deno.env.get("RUNNIT_TEST_RECEIPT_TO")||"";
  const key=Deno.env.get("RESEND_API_KEY")?.trim()||"";
  if (!/^[a-zA-Z0-9_+.-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(to) || to.length>254 ||
      !/^re_[a-zA-Z0-9_-]+$/.test(key)) return "review";
  const title="Das Testkonto wurde gelöscht.";
  const detail="RUNNIT hat das eigens für diesen Test angelegte Konto gelöscht. Die bisherige Sitzung hat keinen Zugriff mehr auf die geprüften Daten.";
  const note="Dein eigenes Konto bleibt unverändert. Du musst nichts tun.";
  const message={from:"RUNNIT <noreply@runnitapp.com>",to:[to],subject:"TEST – RUNNIT · Löschung des Testkontos bestätigt",
    text:["RUNNIT · Testbestätigung",title,detail,note,"Dein RUNNIT-Team"].join("\n\n"),
    html:'<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<body style="margin:0;background:#eff5fc;color:#12243f;font:16px/1.5 Arial,sans-serif">'+
    '<div style="max-width:510px;margin:24px auto;background:#fff;border-radius:20px;overflow:hidden">'+
    '<div style="padding:20px 24px;background:#102441;color:#fff;font:bold italic 21px Arial">RUNNIT<span style="color:#67e8f9">.</span></div>'+
    '<div style="padding:24px"><strong style="color:#036473;font-size:12px;letter-spacing:1.5px">TESTBESTÄTIGUNG</strong>'+
    '<h1 style="font-size:25px;line-height:1.22">'+title+'</h1><p>'+detail+'</p>'+
    '<p style="background:#e8f9fd;padding:15px;border-radius:12px">'+note+'</p><p>Dein RUNNIT-Team</p></div></div></body></html>'};
  try {
    const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,
      "Content-Type":"application/json","Idempotency-Key":"runnit-test-erasure-v1-"+job,"User-Agent":"RUNNIT-Test/1.0"},
      body:JSON.stringify(message),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
    return res.ok && uuid.test((await res.json())?.id) ? "accepted" : "review";
  } catch {return "review";}
}
Deno.serve(async req=>{
  let claimed=false;
  try {
    if(req.method!=="POST" || new URL(req.url).search || Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")!==origin)
      return reply(403,"blocked");
    const key=envKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
    if(!matches(req.headers.get("apikey"),key)) return reply(403,"blocked");
    if(!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||"") || Number(req.headers.get("content-length"))>10000)
      return reply(400,"blocked");
    const body=await req.json();
    if(body?.phase==="check" && Object.keys(body).length===1) {
      const ready=await invoke(key,"runnit_test_erasure_gate",{});
      const blocked=await invoke(key,"runnit_test_receipt",{p_step:"take",p_user:null,p_session:null,p_proof:null,p_duel:null,p_job:null});
      return ready===true && blocked?.state==="blocked"?reply(200,"ready"):reply(409,"blocked");
    }
    if(!body || Object.keys(body).sort().join(",")!=="control,phase,token" || !["prepare","complete"].includes(body.phase) ||
       typeof body.control!=="string" || !uuid.test(body.control)) return reply(400,"blocked");
    const {token,control,phase}=body;
    const c=readSessionClaims(token);
    const pub=envKey("SUPABASE_PUBLISHABLE_KEYS","SUPABASE_ANON_KEY");
    if(!pub || pub===key) return reply(409,"blocked");
    const before=phase==="prepare";
    const auth=await request("/auth/v1/user",pub,token);
    if(before){
      const u=auth.value,tag=u?.app_metadata?.runnit_qa;
      if(auth.status!==200 || u?.id!==c.sub || !u.email_confirmed_at || !uuid.test(tag) ||
         u.email!=="runnit-test-"+tag+"@example.com" || u.is_anonymous===true ||
         !Array.isArray(u.identities) || u.identities.length!==1 || u.identities[0].provider!=="email") return reply(409,"blocked");
    }else if(![401,403,404].includes(auth.status) || !["session_not_found","user_not_found"].includes(auth.value?.error_code)){
      return reply(409,"blocked");
    }
    const race=await request("/rest/v1/duels?select=id,expires_at&id=eq."+control,pub,token);
    if(before){
      if(race.status!==200 || !Array.isArray(race.value) || race.value.length!==1 ||
         race.value[0]?.id!==control || !(Date.parse(race.value[0].expires_at)>Date.now()+30000)) return reply(409,"blocked");
    }else if(!(race.status===200 && Array.isArray(race.value) && race.value.length===0) &&
             !([401,403].includes(race.status) && race.value?.code==="42501")) return reply(409,"blocked");
    const proof=hex(await crypto.subtle.digest("SHA-256",encode(token)));
    if(c.exp*1000<=Date.now()+30000) return reply(409,"blocked");
    const row=await invoke(key,"runnit_test_receipt",{p_step:before?"prepare":"take",p_user:c.sub,p_session:c.session_id,
      p_proof:proof,p_duel:control,p_job:null});
    if(before) return row?.state==="prepared"?reply(200,"prepared"):reply(409,"blocked");
    if(row?.state!=="dispatching" || typeof row.job!=="string" || !uuid.test(row.job) || typeof row.permitted!=="boolean") return reply(409,"blocked");
    claimed=true;
    const status=row.permitted ? await notify(row.job) : "simulated";
    const settled=await invoke(key,"runnit_test_receipt",{p_step:status,p_user:null,p_session:null,p_proof:null,p_duel:null,p_job:row.job});
    if(settled?.state!==status || status==="review") return reply(409,"review");
    return reply(200,status);
  } catch {return reply(409,claimed?"review":"blocked");}
});
