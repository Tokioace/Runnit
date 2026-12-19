import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subscribeContactRefresh } from '../src/lib/contactRefresh.ts';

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
