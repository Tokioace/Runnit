import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emailLoginOptions } from '../src/lib/authRedirect.ts';
import { createMeasurementLifetime } from '../src/lib/measurementLifetime.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('Email login requests callback on same HTTPS origin', () => {
  const hook = read('src/hooks/useSupabaseUser.ts');
  const redirect = read('src/lib/authRedirect.ts');
  assert.match(hook, /options: emailLoginOptions\(window\.location\.href, window\.location\.origin\)/);
  assert.deepEqual(emailLoginOptions('https://runnit.example/login','https://runnit.example'), {
    emailRedirectTo:'https://runnit.example/auth/callback', shouldCreateUser:true,
  });
  assert.deepEqual(emailLoginOptions('capacitor://localhost/login','null'), {shouldCreateUser:false});
  assert.throws(()=>emailLoginOptions('http://runnit.example/login','http://runnit.example'), /HTTPS/);
  assert.match(redirect, /AUTH_CALLBACK_PATH = '\/auth\/callback'/);
  assert.doesNotMatch(hook, /http:\/\/localhost:3000/);
});

test('Email OTP verification is delegated to Supabase Auth and requires six digits', () => {
  const hook = read('src/hooks/useSupabaseUser.ts');
  assert.match(hook, /supabase\.auth\.verifyOtp\(/);
  assert.match(hook, /type: 'email'/);
  assert.match(hook, /if \(!\/\^\\d\{6\}\$\/\.test\(cleanToken\)\)/);
  assert.match(hook, /token: cleanToken/);
  assert.doesNotMatch(hook, /localStorage\.setItem|console\.log\(.*token/);
});

test('Welcome UI accepts code in the same browser without requiring email link navigation', () => {
  const welcome = read('src/components/auth/WelcomeAuthScreen.tsx');
  assert.match(welcome, /verifyEmailOtp\(verificationEmail, otpCode\)/);
  assert.match(welcome, /autoComplete="one-time-code"/);
  assert.match(welcome, /inputMode="numeric"/);
  assert.match(welcome, /pattern="\[0-9\]\{6\}"/);
  assert.match(welcome, /name="one-time-code"/);
  assert.match(welcome, /verificationEmail && \(/);
  assert.match(welcome, /Mit Code anmelden/);
});

test('OTP uses email address that requested the code, not a later changed address', () => {
  const welcome = read('src/components/auth/WelcomeAuthScreen.tsx');
  assert.match(welcome, /setRequestedEmail\(email\.trim\(\)\)/);
  assert.match(welcome, /const verificationEmail = requestedEmail === email.trim\(\) \? requestedEmail : null/);
  assert.match(welcome, /if \(!verificationEmail\) return;/);
  assert.match(welcome, /setEmail\(e.target.value\); setOtpCode\(''\); setError\(null\);/);
  assert.match(welcome, /setOtpCode\(''\)/);
});

test('Existing Apple Google Facebook and password login remain available', () => {
  const welcome = read('src/components/auth/WelcomeAuthScreen.tsx');
  assert.match(welcome, /id: 'apple'/);
  assert.match(welcome, /id: 'google'/);
  assert.match(welcome, /id: 'facebook'/);
  assert.match(welcome, /<AccountAuthPanel signIn=\{signIn\} signUp=\{signUp\}/);
});


test('email, OTP and provider actions share a synchronous gate and retire old form responses',async()=>{
 const src=read('src/components/auth/WelcomeAuthScreen.tsx');
 const start=src.indexOf('const runAuthRequest =');
 const end=src.indexOf('\n  return (',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replace('kind: string, action: (isLive: () => boolean) => Promise<void>','kind, action')
  .replace('provider: SocialProvider','provider')
  .replaceAll('event: FormEvent<HTMLFormElement>','event')
  .replace('next: EmailMode','next');
 for(const kind of ['email','otp','apple']){
  for(const outcome of ['success','failure','retired-success','retired-failure','reopened']){
   let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
   const lifetime={current:createMeasurementLifetime()},submitting={current:false};
   lifetime.current.open();
   const calls=[],state={pending:null,error:null,notice:null,cooldown:0,verification:null,otp:'123456',mode:'initial'};
   const action=(...args)=>{calls.push(args);return promise;};
   const set=k=>v=>{state[k]=v;};
   const api=new Function('lifetime','submitting','setPending','setError','setNotice','authErrorMessage',
    'signInWithProvider','sendMagicLink','verifyEmailOtp','emailResendCooldown','email','verificationEmail','otpCode',
    'nativeAuth','setEmailResendCooldown','setRequestedEmail','setOtpCode','setEmailMode',
    body+'\nreturn {startProvider,submitEmail,submitOtpCode,switchEmailMode,openEmail};')(
    lifetime,submitting,set('pending'),set('error'),set('notice'),()=> 'public error',
    action,action,action,0,' test@example.invalid ','code@example.invalid','123456',true,
    set('cooldown'),set('verification'),set('otp'),set('mode'));
   const event={preventDefault(){}};
   const request=kind==='email'?api.submitEmail(event):kind==='otp'?api.submitOtpCode(event):api.startProvider('apple');
   await api.submitEmail(event);await api.submitOtpCode(event);await api.startProvider('google');
   assert.equal(calls.length,1);assert.equal(state.pending,kind);
   assert.deepEqual(calls[0],kind==='email'?[' test@example.invalid ']:kind==='otp'?['code@example.invalid','123456']:['apple']);
   api.switchEmailMode('password');api.openEmail();assert.equal(state.mode,'initial');
   const retired=outcome.startsWith('retired')||outcome==='reopened';
   if(retired)lifetime.current.close();
   if(outcome==='reopened'){lifetime.current.open();submitting.current=true;state.pending='new request';}
   if(outcome.endsWith('failure'))reject(Error('synthetic'));else resolve();
   await request;
   const emailSuccess=kind==='email'&&outcome==='success';
   assert.equal(state.cooldown,emailSuccess?60:0);
   assert.equal(state.verification,emailSuccess?'test@example.invalid':null);
   assert.equal(state.otp,emailSuccess?'':'123456');
   assert.equal(Boolean(state.notice),emailSuccess);
   assert.equal(state.error,outcome==='failure'?'public error':null);
   assert.equal(state.pending,retired?(outcome==='reopened'?'new request':kind):null);
   assert.equal(submitting.current,retired);
   if(!retired){
     api.switchEmailMode('password');
     assert.equal(state.mode,'password');
     assert.equal(state.otp,'');
     assert.equal(state.verification,emailSuccess?'test@example.invalid':null);
   }
  }
 }
 assert.match(src,/useLayoutEffect\(\(\) => \{\s*lifetime.current.open\(\);[\s\S]*?return \(\) => lifetime.current.close\(\)/);
 assert.match(src,/if \(emailResendCooldown > 0\) return;/);
 assert.match(src,/disabled=\{Boolean\(pending\)\} onClick=\{\(\) => switchEmailMode\('password'\)\}/);
});
