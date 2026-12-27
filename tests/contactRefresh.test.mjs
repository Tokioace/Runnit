import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subscribeContactRefresh, subscribePrivateVisit } from '../src/lib/contactRefresh.ts';

function setup(online=true) {
  const win=Object.assign(new EventTarget(),{navigator:{onLine:online}});
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
  const events=[];
  const observer=subscribeContactRefresh((...args)=>{
    assert.deepEqual(args,[],'only reload the list on recovery');
    events.push('list');
  },offline=>events.push(offline?'offline':'hide'),win,doc);
  observer.refresh();
  return {observer,events,
    page:type=>win.dispatchEvent(new Event(type)),
    visible:value=>{
      doc.visibilityState=value?'visible':'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
    },
    connect:value=>{
      win.navigator.onLine=value;
      win.dispatchEvent(new Event(value?'online':'offline'));
    },
  };
}

test('contacts retire stale controls offline and only re-read the list on reconnect',()=>{
  const {observer,events,connect,page}=setup();
  connect(false);
  assert.deepEqual(events,['list','offline']);
  assert.equal(observer.available(),false);
  observer.refresh();
  page('focus');
  assert.equal(events.filter(value=>value==='list').length,1);
  connect(true);
  assert.equal(observer.available(),true);
  assert.equal(events.filter(value=>value==='list').length,2);
  observer.dispose();
});

test('contacts stay retired after pagehide even with visible focus and reconnect',()=>{
  const {observer,events,connect,page,visible}=setup();
  page('pageshow');
  page('pagehide');
  assert.deepEqual(events,['list','hide']);
  page('focus');
  connect(false);
  connect(true);
  visible(false);
  visible(true);
  assert.equal(observer.available(),false);
  assert.equal(events.filter(value=>value==='list').length,1);
  page('pageshow');
  assert.equal(observer.available(),true);
  assert.equal(events.filter(value=>value==='list').length,2);
  observer.dispose();
});

test('offline startup waits for both connection and foreground and unmount suppresses all recovery',()=>{
  const {observer,events,connect,page,visible}=setup(false);
  assert.deepEqual(events,['offline']);
  visible(false);
  connect(true);
  assert.equal(events.includes('list'),false);
  visible(true);
  assert.equal(events.at(-1),'list');
  const count=events.length;
  observer.dispose();
  page('pagehide');
  page('pageshow');
  connect(false);
  connect(true);
  visible(false);
  visible(true);
  observer.refresh();
  assert.equal(observer.available(),false);
  assert.equal(events.length,count);
});

function appointment(online=true) {
  const account=new AbortController();
  const win=Object.assign(new EventTarget(),{navigator:{onLine:online}});
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
  const views=[],retired=[];
  const close=subscribePrivateVisit(account.signal,signal=>views.push(signal),offline=>{
    assert.ok(views.every(view=>view.aborted),'check-in still active during retirement');
    retired.push(offline);
  },win,doc);
  return {views,retired,close,account,
    scene:type=>doc.dispatchEvent(new Event(type)),
    page:type=>win.dispatchEvent(new Event(type)),
    connect(value){
      win.navigator.onLine=value;
      win.dispatchEvent(new Event(value?'online':'offline'));
    },
    visible(value){
      doc.visibilityState=value?'visible':'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('scene suspension cancels a private appointment while the page is still visible',()=>{
  const {views,retired,close,scene,page,connect}=appointment();
  scene('pause');
  scene('pause');
  assert.ok(views[0].aborted);
  assert.deepEqual(retired,[false]);
  page('focus');
  connect(false);
  connect(true);
  assert.equal(views.length,1);
  scene('resume');
  page('focus');
  assert.equal(views.length,2);
  assert.ok(!views[1].aborted);
  close();
  assert.ok(views[1].aborted);
  scene('pause');
  scene('resume');
  assert.equal(views.length,2);
  assert.deepEqual(retired,[false,true]);
});

test('appointment retires check-in offline and waits for pageshow before one private read',()=>{
  const {views,retired,close,page,connect,visible}=appointment();
  page('focus');
  page('online');
  assert.equal(views.length,1);
  connect(false);
  assert.deepEqual(retired,[true]);
  assert.ok(views[0].aborted);
  page('pagehide');
  visible(false);
  visible(true);
  connect(true);
  page('focus');
  assert.equal(views.length,1);
  page('pageshow');
  page('online');
  page('focus');
  assert.equal(views.length,2);
  assert.ok(!views[1].aborted);
  assert.ok(views[0].aborted);
  close();
  assert.ok(views[1].aborted);
  connect(false);
  connect(true);
  assert.equal(views.length,2);
});

test('appointment reopening offline and a hidden reconnect wait for visibility and the same login',()=>{
  const {views,retired,close,page,connect,visible,account}=appointment(false);
  assert.deepEqual(retired,[true]);
  page('pagehide');
  page('pageshow');
  visible(false);
  connect(true);
  assert.equal(views.length,0);
  visible(true);
  assert.equal(views.length,1);
  account.abort();
  assert.ok(views[0].aborted);
  visible(false);
  visible(true);
  connect(false);
  connect(true);
  assert.equal(views.length,1);
  close();
});

test('quick reconnect creates one independent visit and disposal is final',()=>{
  const {views,retired,close,connect,page,account}=appointment();
  const first=views[0],cancelled=[];
  first.addEventListener('abort',()=>cancelled.push('first'));
  connect(false);
  connect(true);
  page('online');
  page('focus');
  assert.equal(views.length,2);
  assert.deepEqual(cancelled,['first']);
  assert.ok(!views[1].aborted);
  close();
  assert.ok(views[1].aborted);
  account.abort();
  page('offline');
  assert.deepEqual(retired,[true]);
});

test('private appointments wait for the login check and reject a late close after logout',()=>{
  const account=new AbortController();
  const win=Object.assign(new EventTarget(),{navigator:{onLine:true}});
  const dialog=()=>Object.assign(new EventTarget(),{open:true});
  let modal;
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible',querySelector:()=>modal?.open?modal:null});
  const visits=[];
  const close=subscribePrivateVisit(account.signal,signal=>visits.push(signal),()=>{},win,doc);
  const emit=type=>win.dispatchEvent(Object.assign(new Event(type),{persisted:true}));
  const checked=()=>{modal.open=false;modal.dispatchEvent(new Event('close'));};
  emit('pagehide');
  assert.ok(visits[0].aborted);
  modal=dialog();
  emit('pageshow');
  emit('focus');
  emit('online');
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(visits.length,1);
  checked();
  emit('focus');
  emit('online');
  assert.equal(visits.length,2);
  assert.ok(!visits[1].aborted);
  emit('pagehide');
  modal=dialog();
  emit('pageshow');
  account.abort();
  checked();
  assert.ok(visits[1].aborted);
  assert.equal(visits.length,2);
  close();
});

test('a calendar opened during Auth cannot start an automatic or manual read before confirmation',()=>{
  const modal=Object.assign(new EventTarget(),{open:true});
  const win=Object.assign(new EventTarget(),{navigator:{onLine:true}});
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible',querySelector:()=>modal});
  let reads=0;
  const observer=subscribeContactRefresh(()=>reads++,()=>{},win,doc);
  observer.refresh();
  win.dispatchEvent(new Event('online'));
  assert.equal(observer.available(),false);
  assert.equal(reads,0);
  modal.open=false;
  modal.dispatchEvent(new Event('close'));
  assert.equal(observer.available(),true);
  assert.equal(reads,1);
  observer.dispose();
});
