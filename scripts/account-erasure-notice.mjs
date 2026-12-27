// Server-side only. No account IDs, tokens, error bodies or addresses in output.
export const receiptProject = 'tbtizimkheozlldcjsbj';
const target = 'https://' + receiptProject + '.supabase.co';
export function createTestReceipt({url,ref,userId,key,control,token}, fetcher=fetch) {
  if (ref!==receiptProject || url!==target || typeof key!=='string' || key.length<24 ||
      typeof token!=='string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ||
      typeof control!=='string' || !/^[0-9a-f-]{36}$/i.test(control)) throw Error('Invalid receipt configuration');
  let sub;
  try { sub=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')).sub; }
  catch { throw Error('Missing receipt subject'); }
  if(typeof sub!=='string' || sub!==userId) throw Error('Receipt identity mismatch');
  let state='initial';
  const post=async phase=>{
    const response=await fetcher(target+'/functions/v1/runnit-test-erasure-receipt',{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
      body:JSON.stringify({phase,control,token}),
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000)
    });
    if(!response.ok)return 'review';
    const result=await response.json();
    return result?.state;
  };
  return {
    async prepare(){
      if(state!=='initial')throw Error('Receipt already attempted');
      state='used';
      let result;
      try { result=await post('prepare'); } catch { throw Error('Unconfirmed receipt preparation'); }
      if(result!=='prepared')throw Error('Receipt preparation denied');
      state='prepared';
    },
    async complete(){
      if(state!=='prepared')return 'review';
      state='used';
      try {
        const s=await post('complete');
        return s==='accepted'||s==='simulated'?s:'review';
      } catch { return 'review'; }
    }
  };
}
