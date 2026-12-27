import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { launchDestination } from '../src/lib/launchDestination.ts'

const root = {pathname:'/',search:'',hash:''}
const opening = {loadError:false,opening:true,playIntro:()=>true}
test('clean cold entry uses V172, returning from a route does not repeat the intro',()=>{
  assert.equal(launchDestination(root,opening),'/intro')
  assert.equal(launchDestination(root,{...opening,playIntro:()=>false}),'/home')
  assert.equal(launchDestination(root,{...opening,opening:false,playIntro:()=>assert.fail()}),'/home')
})
test('route, classic, callback, recovery and failed session reads never enter the intro or guest home',()=>{
  const guarded = {...opening,playIntro:()=>assert.fail()}
  for(const change of [{pathname:'/auth/callback'},{pathname:'/register'},{pathname:'/login'},
    {search:'?classic=1'},{search:'?code=fixture'},{hash:'#type=recovery'},{pathname:'/intro'}]){
    assert.equal(launchDestination({...root,...change},guarded),null)
  }
  assert.equal(launchDestination(root,{...guarded,loadError:true}),null)
})
test('the public intro follows the same restored session boundary as the existing login flow',()=>{
  const source=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8')
  const launch=source.indexOf('const destination = launchDestination(')
  assert.ok(launch>0)
  for(const guard of ['if (auth.loading) {','location.pathname === AUTH_CALLBACK_PATH','hasPendingWebRegistration()']){
    assert.ok(source.indexOf(guard)>=0 && source.indexOf(guard)<launch)
  }
  assert.match(source,/path="\/intro" element=\{<Intro key=\{auth.user\?\.id \?\? 'guest'\} userId=\{auth.user\?\.id\}/)
  assert.doesNotMatch(source.slice(launch,source.indexOf('if (auth.user && accountPage)')),/enterGuestMode|signIn|forgetWebRegistration|setItem/)
})

test('only the clean root or profile offers a session retry after callback and pending registration checks',()=>{
  const source=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8')
  const start=source.indexOf('if (auth.loadError && !auth.user')
  assert.ok(start>source.indexOf('hasPendingWebRegistration()'))
  const end=source.indexOf('const destination = launchDestination(',start)
  assert.ok(end>start)
  const retry=source.slice(start,end)
  assert.ok(retry.includes("!location.search && !location.hash &&"))
  assert.ok(retry.includes("(location.pathname === '/' || location.pathname === '/profile')"))
  assert.ok(retry.includes("location.pathname === '/profile' ? '/login?next=%2Fprofile' : '/login'"))
  assert.match(retry,/role="alert"/)
  assert.match(retry,/onClick=\{auth.retrySession\}/)
  assert.doesNotMatch(retry,/enterGuestMode/)
  assert.doesNotMatch(retry,/setItem|removeItem|signOut|window.location/)
})
