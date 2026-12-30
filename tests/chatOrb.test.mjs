import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import * as positions from '../src/lib/chatPosition.ts'
import * as entry from '../src/lib/chatEntry.ts'
import {preferenceKey} from '../src/street/motion/settings.ts'

test('all account menus can show the orb, while a race or conversation owns its own screen',()=>{
  const visible=url=>{
    const {pathname,searchParams}=new URL(url,'https://test.invalid')
    return positions.chatMenu(pathname,searchParams)
  }
  for(const path of ['/races','/map','/routes?create=1','/runner','/dna','/settings','/profile',
    '/leaderboard','/stats','/rivals','/rivals?tab=contacts','/rivals?tab=crew','/rivals?tab=calendar','/ghost-run'])
    assert.equal(visible(path),true,path)
  // Home and the coach menu share Dashboard's existing inbox instead.
  for(const path of ['/home','/coach','/intro','/demo','/start','/routes?run=one','/rivals?tab=contacts&chat=1'])
    assert.equal(visible(path),false,path)
})

test('dragging is relative to the grab point and constrained on both axes at each size',()=>{
  const start={x:.25,y:.75},area={width:300,height:600}
  assert.deepEqual(positions.moveChat(start,75,-150,area),{x:.5,y:.5})
  assert.deepEqual(positions.moveChat(start,-1000,1000,area),{x:0,y:1})
  assert.deepEqual(positions.moveChat(start,1000,-1000,area),{x:1,y:0})
  assert.deepEqual(positions.moveChat(start,75,-75,{width:600,height:300}),{x:.375,y:.5})
  assert.deepEqual(positions.moveChat(start,0,0,{width:0,height:0}),start)
})

test('a map event keeps its full touch area while the orb preserves its resting position',()=>{
  const area={left:12,top:12,width:248,height:431}
  const corner={area,diameter:48,eventPanel:{left:39,right:281,top:247,bottom:444}}
  for(const point of [positions.chatSpawn,{x:.18,y:.9}]){
    const projected=positions.clearChatCorner(point,corner)
    assert.ok(area.top+projected.y*area.height+48+8<corner.eventPanel.top)
    assert.equal(projected.x,point.x<.5?0:1)
    assert.equal(positions.clearChatCorner(projected,corner),projected)
    assert.equal(positions.clearChatCorner(point,{area,diameter:48}),point)
  }
  const wide={...corner,area:{...area,width:768,height:264},eventPanel:{left:10,right:300,top:66,bottom:326}}
  assert.equal(positions.clearChatCorner({x:.2,y:.5},wide),positions.chatSpawn)
  const clear={x:.8,y:.3}
  assert.equal(positions.clearChatCorner(clear,wide),clear)
})

test('Home keeps Crew and the map clear without replacing the saved position',()=>{
  const area={left:12,top:12,width:314,height:702}
  const corner={area,diameter:52,crew:{left:334,top:16,right:381,bottom:60},
    map:{left:304,top:144,right:381,bottom:174}}
  const point=Object.freeze({x:300/314,y:21/702})
  const below=positions.clearChatCorner(point,corner)
  assert.equal(below.x,point.x)
  assert.ok(area.top+below.y*area.height-6>corner.crew.bottom)
  assert.ok(area.top+below.y*area.height+56<corner.map.top)
  const compact={...corner,map:{...corner.map,top:85}}
  const left=positions.clearChatCorner(point,compact)
  assert.ok(area.left+left.x*area.width+57<compact.map.left)
  assert.equal(left.y,point.y)
  for(const clear of [positions.chatSpawn,{x:0,y:0},{x:1,y:.3},below])
    assert.equal(positions.clearChatCorner(clear,corner),clear)
  assert.equal(positions.clearChatCorner(point),point)
})

test('rotation only offsets a colliding resting point beside Routes and above 100 m',()=>{
  const preferred=Object.freeze({x:300/314,y:21/702})
  const regular={area:{left:12,top:12,width:314,height:702},diameter:52,
    routes:{left:171,top:39,right:261,bottom:83},hundred:{left:256,top:102,right:374,bottom:146}}
  const compact={area:{left:12,top:12,width:248,height:431},diameter:48,
    routes:{left:168,top:14,right:250,bottom:58},hundred:{left:210,top:70,right:306,bottom:114}}
  const p=positions.clearChatCorner(preferred,compact)
  assert.ok(compact.area.left+compact.area.width*p.x-4>compact.routes.right)
  assert.ok(compact.area.top+compact.area.height*p.y+52<compact.hundred.top)
  assert.equal(positions.clearChatCorner(preferred,regular),preferred)
  for(const clear of [positions.chatSpawn,{x:.1,y:.3},{x:1,y:0},{x:.5,y:1},p])
    assert.equal(positions.clearChatCorner(clear,compact),clear)
})

test('only the default orb clears the scrollable duel button and rank in the reserved header slot',()=>{
  const compact={area:{left:12,top:12,width:248,height:431},diameter:48,
    routes:{left:168,top:14,right:250,bottom:58},hundred:{left:210,top:70,right:306,bottom:114},
    results:{left:8,right:312,top:169,bottom:496}}
  const spawn={...positions.chatSpawn}
  assert.deepEqual(positions.clearChatCorner(spawn,compact),{x:1,y:0})
  const moved={x:.95,y:.53}
  assert.equal(positions.clearChatCorner(moved,compact),moved)
  const tight={...compact,routes:{...compact.routes,right:267}}
  assert.equal(positions.clearChatCorner(spawn,tight),spawn)
  assert.equal(positions.clearChatCorner(spawn),spawn)
})

test('a saved right-edge position keeps the badge and tail off the map and 100 m after rotation',()=>{
  const saved=Object.freeze({x:1,y:.17})
  const home={area:{left:12,top:12,width:314,height:702},diameter:52,
    crew:{left:334,top:16,right:381,bottom:60},map:{left:304,top:144,right:381,bottom:174}}
  const compact={area:{left:12,top:12,width:248,height:431},diameter:48,
    routes:{left:168,top:14,right:250,bottom:58},hundred:{left:210,top:70,right:306,bottom:114}}
  for(const corner of [home,{...home,crew:{...home.crew,bottom:92}},
    compact,{...compact,routes:{...compact.routes,right:272}}]){
    const p=positions.clearChatCorner(saved,corner)
    const {area,diameter}=corner
    const x=area.left+p.x*area.width,y=area.top+p.y*area.height
    for(const box of [corner.crew,corner.map,corner.routes,corner.hundred].filter(Boolean)){
      assert.ok(x-4>=box.right || x+diameter+5<=box.left || y-6>=box.bottom || y+diameter+4<=box.top)
    }
    assert.equal(positions.clearChatCorner(p,corner),p)
  }
  assert.equal(positions.clearChatCorner(saved),saved)
})

test('the Creator keeps swatches and Sets free without moving the bubble in the next menu',()=>{
  for(const [width,height,size,rail] of [[320,568,48,54],[390,844,52,59],[440,956,56,67]]){
    const area={left:12,top:12,width:width-24-size,height:height-size-105}
    const studio={
      header:{left:8,right:width-8,top:8,bottom:86},
      sets:{left:width-52,right:width-8,top:8,bottom:52},
      gallery:{left:width-rail-8,right:width-8,top:height<600?52:112,bottom:height-145},
    }
    const corner={area,diameter:size,studio}
    for(const point of [positions.chatSpawn,Object.freeze({x:1,y:0})]){
      const projected=positions.clearChatCorner(point,corner)
      const x=area.left+projected.x*area.width,y=area.top+projected.y*area.height
      assert.ok(x>width/2 && x+size+5<studio.gallery.left)
      assert.ok(y-6>studio.header.bottom)
      assert.equal(positions.clearChatCorner(projected,corner),projected)
      assert.equal(positions.clearChatCorner(point),point)
    }
    const away={x:.25,y:.75}
    assert.equal(positions.clearChatCorner(away,corner),away)
  }
})

test('spawn is on the right, and only the bottom-centre drop circle accepts the orb',()=>{
  assert.equal(positions.chatSpawn.x,1)
  assert.ok(positions.chatSpawn.y>.49 && positions.chatSpawn.y<.56)
  for(const area of [{width:248,height:431},{width:314,height:702},{width:750,height:231}]){
    const centre={x:.5,y:1-14/area.height}
    assert.equal(positions.insideChatTarget(centre,area),true)
    assert.equal(positions.insideChatTarget({...centre,x:.5+48/area.width},area),false)
    assert.equal(positions.insideChatTarget({...centre,y:centre.y-48/area.height},area),false)
    assert.equal(positions.insideChatTarget(positions.chatSpawn,area),false)
  }
})

function storage(t){
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const rows=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(key,value)=>rows.set(key,value),getItem:key=>rows.get(key)??null,
  }})
  t.after(()=>{
    if(before)Object.defineProperty(globalThis,'localStorage',before)
    else delete globalThis.localStorage
  })
  return rows
}
test('device preference contains only normalized coordinates and is isolated by owner and login',t=>{
  const rows=storage(t),first=new AbortController(),second=new AbortController()
  const key=preferenceKey('owner','chatPosition')
  positions.saveChatPosition('owner',first.signal,{x:.25,y:3,text:'Private',id:1})
  assert.deepEqual(JSON.parse(rows.get(key)),{x:.25,y:1})
  assert.deepEqual(positions.chatPosition('owner',second.signal),{x:.25,y:1})
  assert.equal(positions.chatPosition('other',second.signal),undefined)
  first.abort()
  positions.saveChatPosition('owner',first.signal,{x:0,y:0})
  assert.equal(positions.chatPosition('owner',first.signal),undefined)
  assert.deepEqual(JSON.parse(rows.get(key)),{x:.25,y:1})
  for(const invalid of ['?', '{"x":0}', '{"x":1,"y":-1}', '{"x":"0","y":0}']){
    rows.set(key,invalid)
    assert.equal(positions.chatPosition('owner',second.signal),undefined)
  }
})

// Drive the production pointer handlers without the device or a backend.
const source=readFileSync(new URL('../src/screens/ChatOrb.tsx',import.meta.url),'utf8')
const load=new Function('exports','require','document',ts.transpileModule(source,{compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,
}}).outputText)
function mount(t,inbox){
  storage(t)
  const session=new AbortController(),routes=[],sounds=[],exports={}
  positions.saveChatPosition('owner',session.signal,{x:.25,y:.75})
  const deps={
    react:{useRef:current=>({current}),useState:v=>[typeof v==='function'?v():v,()=>{}],
      useLayoutEffect(){},useEffect(){}},'react/jsx-runtime':jsx,
    'react-router-dom':{useNavigate:()=>route=>routes.push(route),useLocation:()=>({pathname:'/home',search:''})},
    '../lib/chatPosition':positions,'../lib/chatEntry':entry,'../street/motion/Runner':{default:()=>null},
    '../lib/chatTransition':{openBubble:(_el,_session,open)=>open()},
    '../street/motion/bubbleSound':{playBubbleSound:effect=>sounds.push(effect)},
    'lucide-react':{MessageCircleMore:'svg'},
  }
  load(exports,name=>deps[name],{querySelector:()=>null})
  const view=exports.ChatOrb({session:session.signal,userId:'owner',inbox})
  view.ref.current={getBoundingClientRect:()=>({width:300,height:600})}
  const handlers=view.props.children[0].props
  const portrait=handlers.children[0].props.children[0].props
  assert.ok(portrait.portrait && portrait.imageOnly)
  const touch=(x=0,y=0)=>({clientX:x,clientY:y,isPrimary:true,pointerId:1,button:0,currentTarget:{setPointerCapture(){}}})
  const click=()=>handlers.onClick({stopPropagation(){},preventDefault(){}})
  return {session,handlers,touch,click,routes,sounds}
}

test('dragging, pointer cancellation and stale taps cannot open or acknowledge a conversation',t=>{
  const {handlers,touch,click,session,routes,sounds}=mount(t,{unread:2})
  const peer={id:'a',version:'b',state:'accepted'}
  const take=()=>entry.takeChat(session.signal,[peer],{threads:[{peer_id:'a',version:'b',unread:2}]})
  handlers.onPointerDown(touch())
  handlers.onPointerMove(touch(75,-150))
  handlers.onPointerUp(touch(75,-150))
  click()
  assert.deepEqual(positions.chatPosition('owner',session.signal),{x:.5,y:.5})
  handlers.onPointerDown(touch())
  handlers.onPointerCancel(touch())
  click()
  assert.deepEqual(routes,[])
  assert.deepEqual(sounds,[])
  assert.equal(take(),undefined)
  handlers.onPointerDown(touch())
  handlers.onPointerUp(touch(2,1))
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts&open=inbox'])
  assert.deepEqual(sounds,['tap'])
  assert.equal(take(),peer)
  assert.equal(take(),undefined)
  session.abort()
  click()
  assert.equal(routes.length,1)
})

test('the orb without an inbox response still opens the lobby only',t=>{
  const {click,routes}=mount(t,undefined)
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts'])
})

test('cancelling above the cross or dragging past it onto the dock cannot dismiss the orb',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const {handlers,touch,click,session,routes,sounds}=mount(t,{unread:2})
  // In the 300 x 600 travel area the orb starts at (.25,.75). The centre
  // of the drop target is (.5,1) minus the 14 px bottom offset.
  const onTarget=touch(75,136)
  const hold=()=>{
    handlers.onPointerDown(touch())
    t.mock.timers.tick(positions.holdToDismissMs)
    handlers.onPointerMove(onTarget)
  }
  for(const interrupt of [handlers.onLostPointerCapture,handlers.onPointerCancel]){
    hold()
    interrupt(onTarget)
    handlers.onPointerUp(onTarget)
    click()
    assert.equal(entry.isChatDismissed(session.signal),false)
    assert.deepEqual(positions.chatPosition('owner',session.signal),{x:.25,y:.75})
  }
  hold()
  handlers.onPointerMove(touch(75,236))
  handlers.onPointerUp(touch(75,236))
  click()
  assert.equal(entry.isChatDismissed(session.signal),false)
  assert.deepEqual(positions.chatPosition('owner',session.signal),{x:.5,y:1})
  assert.deepEqual(routes,[])
  assert.deepEqual(sounds,[])
})

test('holding and releasing over the cross dismisses the orb and resets the next spawn',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const {handlers,touch,click,session,routes,sounds}=mount(t,{unread:2})
  handlers.onPointerDown(touch())
  t.mock.timers.tick(positions.holdToDismissMs)
  handlers.onPointerMove(touch(75,136))
  handlers.onPointerUp(touch(75,136))
  click()
  assert.equal(entry.isChatDismissed(session.signal),true)
  assert.deepEqual(positions.chatPosition('owner',session.signal),positions.chatSpawn)
  assert.deepEqual(routes,[])
  assert.deepEqual(sounds,['dismiss'])
})

test('keyboard dismissal plays the same single pop without opening chat',t=>{
  const {handlers,click,session,routes,sounds}=mount(t,{unread:0})
  handlers.onKeyDown({key:'Delete',preventDefault(){}})
  click()
  assert.equal(entry.isChatDismissed(session.signal),true)
  assert.deepEqual(routes,[])
  assert.deepEqual(sounds,['dismiss'])
})
