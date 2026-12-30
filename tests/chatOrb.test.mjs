import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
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
  for(const path of ['/home','/coach','/intro','/demo','/start','/routes?run=one','/rivals?tab=contacts&chat=1',
    '/rivals?tab=contacts&open=inbox','/rivals?tab=crew&open=inbox'])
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

test('landscape race controls, including Ghost removal, stay clear of the resting orb',()=>{
  const area={left:12,top:12,width:488,height:184}
  const mapTools=[{left:300,right:550,top:8,bottom:112},
    {left:506,right:550,top:114.42,bottom:158.42},
    {left:300,right:550,top:161,bottom:252}]
  const point=positions.clearChatCorner(positions.chatSpawn,{area,diameter:56,mapTools})
  assert.equal(point.x,0)
  assert.equal(point.y,positions.chatSpawn.y)
  // The actual 125% layout has a Back button and a distance picker on
  // the other side. Only the gap above the picker is available.
  mapTools.push({left:12,right:56,top:9,bottom:53},{left:22,right:104,top:157,bottom:201})
  const narrow=positions.clearChatCorner(positions.chatSpawn,{area,diameter:56,mapTools})
  assert.equal(narrow.x,0)
  const top=area.top+narrow.y*area.height
  assert.ok(top-6>=53 && top+56+4<=157)
  assert.deepEqual(positions.clearChatCorner(narrow,{area,diameter:56,mapTools}),narrow)
  assert.equal(positions.clearChatCorner(positions.chatSpawn,{area,diameter:56}),positions.chatSpawn)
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

test('a saved bubble leaves Locate reachable after rotating an open map event',()=>{
  const saved=Object.freeze({x:.96,y:.206})
  const landscape={
    // 844 × 390, 47 px side insets, 21 px bottom inset and a 56 px dock.
    area:{left:59,top:12,width:670,height:233},diameter:56,
    mapTools:[{left:693,right:741,top:64,bottom:112}],
    eventPanel:{left:47,right:337,top:66,bottom:305},
  }
  const portrait={
    area:{left:12,top:59,width:314,height:622},diameter:52,
    mapTools:[{left:261,right:309,top:171,bottom:219}],
    eventPanel:{left:40,right:350,top:510,bottom:705},
  }
  assert.equal(positions.clearChatCorner(saved,portrait),saved)
  for(const view of [landscape,{...landscape,eventPanel:undefined},{
    area:{left:12,top:12,width:248,height:431},diameter:48,
    mapTools:[{left:193,right:241,top:124,bottom:172}],
    eventPanel:{left:13,right:307,top:224,bottom:463},
  }]){
    const point=view.diameter===48?{x:.77,y:.25}:view.eventPanel?saved:{x:.94,y:.206}
    const p=positions.clearChatCorner(point,view)
    const {area,diameter}=view
    const x=area.left+p.x*area.width,y=area.top+p.y*area.height
    assert.ok(p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1)
    for(const box of [...view.mapTools,view.eventPanel].filter(Boolean)){
      assert.ok(x-4>=box.right || x+diameter+5<=box.left || y-6>=box.bottom || y+diameter+4<=box.top)
    }
    assert.equal(positions.clearChatCorner(p,view),p)
    assert.equal(positions.clearChatCorner(point),point)
  }
  assert.equal(positions.clearChatCorner(saved,portrait),saved)
})

test('moving out of a side card also clears Locate on a short landscape display',()=>{
  const view={area:{left:12,top:12,width:488,height:184},diameter:56,
    eventPanel:{left:10,right:249,top:66,bottom:256},mapTools:[{left:454,right:502,top:64,bottom:112}]}
  const p=positions.clearChatCorner({x:.18,y:.65},view)
  assert.equal(p.x,1)
  assert.ok(view.area.top+p.y*view.area.height-6>view.mapTools[0].bottom)
  assert.equal(positions.clearChatCorner(p,view),p)
  assert.equal(positions.clearChatCorner(positions.chatSpawn,{...view,eventPanel:undefined}).x,1)
})

test('a bubble displaced by Locate, tilt or compass clears every other map control',()=>{
  const area={left:12,top:12,width:314,height:702}
  const mapTools=[
    {left:261,right:309,top:124,bottom:172},
    {left:317,right:365,top:124,bottom:172},
    {left:317,right:365,top:180,bottom:228},
  ]
  const corner={area,diameter:52,mapTools}
  for(const point of [{x:.935,y:.215},{x:.99,y:.16},{x:.78,y:.181},{x:.87,y:.14}]){
    const safe=positions.clearChatCorner(point,corner)
    const x=area.left+safe.x*area.width,y=area.top+safe.y*area.height
    assert.notEqual(point,safe)
    for(const box of mapTools)
      assert.ok(x-4>=box.right || x+52+5<=box.left || y-6>=box.bottom || y+52+4<=box.top)
    assert.equal(positions.clearChatCorner(safe,corner),safe)
    assert.equal(positions.clearChatCorner(point),point)
  }
  assert.equal(positions.clearChatCorner(positions.chatSpawn,corner),positions.chatSpawn)
})

test('location guidance and a bottom tile warning leave the preferred map side intact',()=>{
  const area={left:12,top:12,width:314,height:702},diameter=52
  const mapTools=[{left:0,right:390,top:0,bottom:120},{left:317,right:365,top:124,bottom:172}]
  const preferred=Object.freeze({x:298/314,y:23/702})
  for(const [top,bottom,expected] of [[184,480,490],[665,723,182]]){
    const alert={left:12,right:378,top,bottom}
    const moved=positions.clearChatCorner(preferred,{area,diameter,mapTools:[...mapTools,alert]})
    assert.equal(moved.x,preferred.x)
    assert.equal(Math.round(area.top+moved.y*area.height),expected)
    assert.equal(positions.clearChatCorner(preferred,{area,diameter}),preferred)
  }
})

test('A/B editor clears coordinate entry and map tools without rewriting a resting bubble',()=>{
  // 390×844, two stops, current GPS fix. The manual editor shrinks the
  // map and moves the coordinate summary directly under the default orb.
  const area={left:12,top:12,width:314,height:703},diameter=52
  const course={left:12,right:378,top:151,bottom:377}
  const mapTools=[
    {left:21,right:109,top:161,bottom:206}, // locate
    {left:323,right:369,top:161,bottom:339}, // tilt, zoom, fit
    {left:12,right:378,top:380,bottom:398}, // credit
    {left:12,right:192,top:403,bottom:451}, // use GPS
    {left:198,right:378,top:403,bottom:451}, // coordinates
    {left:227,right:367,top:464,bottom:508}, // undo, reverse, close
  ]
  for(const scroll of [0,155]){
    const shift=box=>({...box,top:box.top-scroll,bottom:box.bottom-scroll})
    const corner={area,diameter,course:shift(course),mapTools:mapTools.map(shift)}
    for(const preferred of [positions.chatSpawn,{x:1,y:.3},{x:.05,y:.23},{x:.1,y:.57}]){
      const saved=Object.freeze({...preferred})
      const safe=positions.clearChatCorner(saved,corner)
      const x=area.left+safe.x*area.width,y=area.top+safe.y*area.height
      if(safe!==saved){
        assert.ok(y>=Math.max(area.top,corner.course.top) && y+diameter<corner.course.bottom)
        assert.ok(x<course.left+30)
      }
      for(const box of corner.mapTools)
        assert.ok(x-4>=box.right || x+diameter+5<=box.left || y-6>=box.bottom || y+diameter+4<=box.top)
      assert.equal(positions.clearChatCorner(safe,corner),safe)
      assert.equal(positions.clearChatCorner(saved,{area,diameter}),saved)
    }
  }
})

test('a wide route reserves its start pin even in the usual left bubble slot',()=>{
  const area={left:12,top:12,width:314,height:703},diameter=52
  const course={left:12,right:378,top:151,bottom:377}
  const tools=[
    {left:21,right:109,top:161,bottom:206},
    {left:323,right:369,top:161,bottom:339},
    {left:12,right:378,top:380,bottom:398},
    {left:198,right:378,top:403,bottom:451},
  ]
  const pick=mapTools=>positions.clearChatCorner(positions.chatSpawn,{area,diameter,course,mapTools})
  const original=pick(tools)
  for(const bottom of [274,312]){
    const pin={left:38,right:84,top:230,bottom}
    const adjusted=pick([...tools,pin])
    assert.notDeepEqual(adjusted,original)
    const x=area.left+adjusted.x*area.width,y=area.top+adjusted.y*area.height
    assert.ok(x>=course.left && x+diameter<=course.right && y>=course.top && y+diameter<=course.bottom)
    for(const box of [...tools,pin])
      assert.ok(x-4>=box.right || x+diameter+5<=box.left || y-6>=box.bottom || y+diameter+4<=box.top)
    assert.deepEqual(pick(tools),original)
  }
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

test('Crew places the default bubble beside its title without changing a dragged position or other menus',()=>{
  const area={left:12,top:12,width:314,height:702}
  const socialTitle={left:130,top:127,right:260,bottom:175}
  const corner={area,diameter:52,socialTitle}
  const moved=positions.clearChatCorner(positions.chatSpawn,corner)
  assert.ok(area.top+area.height*moved.y+52+4<socialTitle.bottom)
  assert.equal(moved.x,1)
  const narrow={...corner,area:{...area,width:248,height:431},diameter:48,
    socialTitle:{left:100,right:220,top:101,bottom:139}}
  const compact=positions.clearChatCorner(positions.chatSpawn,narrow)
  assert.ok(area.top+431*compact.y+48+4<narrow.socialTitle.bottom)
  const dragged={x:.4,y:.64}
  assert.equal(positions.clearChatCorner(dragged,corner),dragged)
  assert.equal(positions.clearChatCorner(positions.chatSpawn,{area,diameter:52}),positions.chatSpawn)
})

test('a saved orb clears the distance controls in both orientations without moving other menus',()=>{
  const preferred=Object.freeze({x:300/314,y:21/702})
  for(const [width,height] of [[314,702],[248,431],[760,228]]){
    const ranking={area:{left:12,top:12,width,height},diameter:52,ranking:true,
      rail:{left:12,top:72,right:width+64,bottom:124}}
    const p=positions.clearChatCorner(preferred,ranking)
    assert.deepEqual(p,{x:1,y:0})
    assert.equal(positions.clearChatCorner(preferred),preferred)
    assert.ok(ranking.area.top+ranking.area.height*p.y+56<ranking.rail.top)
  }
})

test('rotating a saved position across a landscape rail only corrects its height',()=>{
  const ranking={area:{left:12,top:12,width:764,height:245},diameter:56,ranking:true,
    rail:{left:12,top:119,right:367,bottom:171}}
  const saved={x:.45,y:.52}
  assert.deepEqual(positions.clearChatCorner(saved,ranking),{x:.45,y:0})
  assert.equal(positions.clearChatCorner(saved),saved)
})

test('the default orb clears the standings but leaves free manual positions alone',()=>{
  const compact={area:{left:12,top:12,width:248,height:431},diameter:48,ranking:true,
    rail:{left:10,top:72,right:306,bottom:124}}
  const spawn={...positions.chatSpawn}
  assert.deepEqual(positions.clearChatCorner(spawn,compact),{x:1,y:0})
  for(const moved of [{x:.95,y:.53},{x:0,y:.3},{x:1,y:0}])
    assert.equal(positions.clearChatCorner(moved,compact),moved)
  assert.equal(positions.clearChatCorner(spawn),spawn)
})

test('a saved right-edge position keeps the badge and tail off the map and 100 m after rotation',()=>{
  const saved=Object.freeze({x:1,y:.17})
  const home={area:{left:12,top:12,width:314,height:702},diameter:52,
    crew:{left:334,top:16,right:381,bottom:60},map:{left:304,top:144,right:381,bottom:174}}
  const compact={area:{left:12,top:12,width:248,height:431},diameter:48,
    ranking:true,rail:{left:10,top:72,right:306,bottom:124}}
  for(const corner of [home,{...home,crew:{...home.crew,bottom:92}},
    compact,{...compact,rail:{...compact.rail,right:272}}]){
    const p=positions.clearChatCorner(saved,corner)
    const {area,diameter}=corner
    const x=area.left+p.x*area.width,y=area.top+p.y*area.height
    for(const box of [corner.crew,corner.map,corner.rail].filter(Boolean)){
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
const load=new Function('exports','require','document','window','MutationObserver',ts.transpileModule(source,{compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,
}}).outputText)
test('history, route detail and weather controls keep the resting orb outside their hit targets',()=>{
  for(const [pathname,expected] of [
    ['/stats',['.account-history','.st-filters','.st-history-head','.account-courses']],
    ['/routes',['[data-route-view=detail]','.rt-titlebar','button','input','a']],
    ['/map',['.map-weather-switch']],
  ]){
    let update,selected=[],selector=''
    const exports={},controls=[]
    const document={body:{},querySelector:()=>null,querySelectorAll:value=>{selector=value;return controls}}
    const deps={
      react:{useLayoutEffect:run=>run(),useState:value=>[typeof value==='function'?value():value,next=>{
        if(Array.isArray(value))selected=next(selected)
      }]},'react/jsx-runtime':jsx,'react-router-dom':{useLocation:()=>({pathname})},
      '../hooks/useRivalInbox':{useRivalInbox:()=>undefined},
    }
    load(exports,name=>deps[name],document,{},class{constructor(fn){update=fn}observe(){}})
    exports.MenuChatOrb({session:new AbortController().signal,userId:'owner'})
    for(const part of expected)assert.ok(selector.includes(part),pathname+' missing '+part)
    // The failed sprint request inserts a retry and moves the filters after mount.
    for(const [width,height,diameter] of [[320,568,48],[390,844,52]]){
      const area={left:12,top:12,width:width-24-diameter,height:height-89-diameter}
      const y=area.top+area.height*positions.chatSpawn.y
      controls.splice(0,controls.length,
        {left:width-68,right:width-10,top:12,bottom:62},
        {left:12,right:width-12,top:y-2,bottom:y+52},
        {left:12,right:width-12,top:y+131,bottom:y+190})
      update([{type:'attributes'}])
      assert.deepEqual(selected,controls)
      const corner={area,diameter,mapTools:selected}
      for(const preferred of [positions.chatSpawn,{x:1,y:0}]){
        const safe=positions.clearChatCorner(preferred,corner)
        const top=area.top+safe.y*area.height
        assert.ok(controls.every(box=>top-6>=box.bottom || top+diameter+4<=box.top))
        assert.equal(positions.clearChatCorner(preferred),preferred)
      }
    }
  }
})
function mount(t,inbox,crewCounts){
  storage(t)
  const session=new AbortController(),routes=[],sounds=[],exports={}
  const refs=[],layouts=[]
  let location,refIndex,layoutIndex,handlers
  positions.saveChatPosition('owner',session.signal,{x:.25,y:.75})
  const deps={
    react:{useRef:current=>refs[refIndex++]??={current},useState:v=>[typeof v==='function'?v():v,()=>{}],
      useLayoutEffect(run,deps){
        const index=layoutIndex++,previous=layouts[index]
        if(previous && deps.every((d,i)=>Object.is(d,previous.deps[i])))return
        previous?.cleanup?.()
        layouts[index]={deps,cleanup:run()}
      },useEffect(){}},'react/jsx-runtime':jsx,
    'react-router-dom':{useNavigate:()=>(route,options)=>{
      assert.deepEqual(options,{state:{fromChatOrb:true}})
      routes.push(route)
    },useLocation:()=>location},
    '../hooks/useChatReceipts':{useCrewInbox:()=>crewCounts},'../lib/chatPosition':positions,'../lib/chatEntry':entry,'../street/motion/Runner':{default:()=>null},
    '../lib/chatTransition':{openBubble:(_el,_session,open)=>open()},
    '../street/motion/bubbleSound':{playBubbleSound(effect,signal){
      assert.equal(signal,session.signal)
      sounds.push(effect)
    }},
    'lucide-react':{MessageCircleMore:'svg'},
  }
  const document=Object.assign(new EventTarget(),{querySelector:()=>null})
  load(exports,name=>deps[name],document,new EventTarget())
  t.after(()=>layouts.forEach(effect=>effect.cleanup?.()))
  const render=(pathname,search='')=>{
    location={pathname,search}
    refIndex=layoutIndex=0
    const view=exports.ChatOrb({session:session.signal,userId:'owner',inbox})
    view.ref.current={querySelector:()=>null,getBoundingClientRect:()=>({width:300,height:600})}
    handlers=view.props.children[0].props
    return handlers
  }
  render('/home')
  const portrait=handlers.children[0].props.children[0].props
  assert.ok(portrait.portrait && portrait.imageOnly)
  const touch=(x=0,y=0)=>({clientX:x,clientY:y,isPrimary:true,pointerId:1,button:0,currentTarget:{setPointerCapture(){}}})
  const click=()=>handlers.onClick({stopPropagation(){},preventDefault(){}})
  return {session,handlers,touch,click,routes,sounds,render,document}
}

test('a lone native resume retires a held drag before the next finger taps the orb',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const {handlers,touch,click,session,routes,sounds,document}=mount(t,{unread:1})
  handlers.onPointerDown(touch())
  t.mock.timers.tick(positions.holdToDismissMs)
  handlers.onPointerMove(touch(75,136))
  // The WebView can return without a pause, visibility change or pointercancel.
  document.dispatchEvent(new Event('resume'))
  const fresh={...touch(),pointerId:2}
  handlers.onPointerDown(fresh)
  handlers.onPointerUp(fresh)
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts&open=inbox'])
  assert.deepEqual(sounds,['tap'])
  assert.equal(entry.isChatDismissed(session.signal),false)
  assert.deepEqual(positions.chatPosition('owner',session.signal),{x:.25,y:.75})
})

test('switching rival tabs cancels an unfinished tap or drag, but the next tap opens the lobby',t=>{
  const {render,touch,click,session,routes,sounds}=mount(t,{unread:1})
  const crew=render('/rivals','?tab=crew')
  crew.onPointerDown(touch())
  const calendar=render('/rivals','?tab=calendar')
  calendar.onPointerUp(touch())
  click()
  assert.deepEqual(routes,[])
  calendar.onPointerDown(touch())
  calendar.onPointerMove(touch(75,-150))
  const contacts=render('/rivals','?tab=contacts')
  contacts.onPointerUp(touch(75,-150))
  click()
  assert.deepEqual(positions.chatPosition('owner',session.signal),{x:.25,y:.75})
  assert.deepEqual(sounds,[])
  contacts.onPointerDown(touch())
  // An ordinary update within the same menu must keep the new tap.
  render('/rivals','?tab=contacts').onPointerUp(touch())
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts&open=inbox'])
  assert.deepEqual(sounds,['tap'])
})

test('dragging, pointer cancellation and stale taps cannot enter the lobby',t=>{
  const {handlers,touch,click,session,routes,sounds}=mount(t,{unread:2})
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
  handlers.onPointerDown(touch())
  handlers.onPointerUp(touch(2,1))
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts&open=inbox'])
  assert.deepEqual(sounds,['tap'])
  session.abort()
  click()
  assert.equal(routes.length,1)
  assert.deepEqual(sounds,['tap'])
})

for(const senders of [undefined,0,1,2])test('only the lobby opens with '+(senders??'unknown')+' unread senders',t=>{
  const inbox=senders===undefined?undefined:{
    requests:1,plans:0,unread:senders*2,
    threads:Array.from({length:senders},(_,i)=>({peer_id:'private-'+i,version:'v'+i,unread:2,plan:false})),
  }
  const {handlers,touch,click,routes,sounds}=mount(t,inbox)
  handlers.onPointerDown(touch())
  handlers.onPointerUp(touch())
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts&open=inbox'])
  assert.deepEqual(sounds,['tap'])
})

for(const unread of [undefined,0,1])test('the orb opens the lobby tab matching its badge with '+(unread??'unavailable')+' private unread',t=>{
  const inbox=unread===undefined?undefined:{requests:1,plans:0,unread,threads:[]}
  const counts=new Map([['first',{unread:2,latest_us:20}],['second',{unread:1,latest_us:13}]])
  const {handlers,touch,click,routes,sounds}=mount(t,inbox,counts)
  assert.equal(handlers.children[1].props.children,3+(unread??0))
  handlers.onPointerDown(touch())
  handlers.onPointerUp(touch())
  click()
  assert.deepEqual(routes,[unread?'/rivals?tab=contacts&open=inbox':'/rivals?tab=crew&open=inbox'])
  assert.deepEqual(sounds,['tap'])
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

test('a saved bubble five pixels from the cross can be dropped on it after a long hold',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const {handlers,touch,click,render,session,routes,sounds}=mount(t,{unread:2})
  // Park the bubble at (150,581) in the 300 x 600 travel area. This is a
  // normal drag. Only after a hold does the cross appear at (150,586).
  handlers.onPointerDown(touch())
  handlers.onPointerMove(touch(75,131))
  handlers.onPointerUp(touch(75,131))
  click()
  assert.equal(entry.isChatDismissed(session.signal),false)
  const parked=render('/races')
  assert.equal(parked.style.left,'50%')
  assert.ok(Math.abs(parseFloat(parked.style.top)*6-581)<.01)
  for(const stop of ['hold','drift','tremor','cancel']){
    parked.onPointerDown(touch())
    if(stop==='drift')parked.onPointerMove(touch(0,5))
    t.mock.timers.tick(positions.holdToDismissMs)
    if(stop==='cancel'){
      parked.onPointerMove(touch(0,5))
      parked.onPointerCancel(touch(0,5))
    }
    parked.onPointerUp(stop==='drift'?touch(0,5):stop==='tremor'?touch(.5,1):touch())
    click()
    assert.equal(entry.isChatDismissed(session.signal),false)
    assert.deepEqual(sounds,[])
  }
  parked.onPointerDown(touch())
  t.mock.timers.tick(positions.holdToDismissMs)
  parked.onPointerMove(touch(0,5))
  parked.onPointerUp(touch(0,5))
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

// Exercise the real transition with reduced motion and a delayed React commit.
// Neither a previously rendered thread nor ordinary contacts count as the lobby.
const transition=ts.transpileModule(readFileSync(new URL('../src/lib/chatTransition.ts',import.meta.url),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText
for(const end of ['ready','pause','popstate','logout'])test('lobby transition on '+end,t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const session=new AbortController(),exports={},frames=[]
  const window=Object.assign(new EventTarget(),{setTimeout,matchMedia:()=>({matches:true})})
  const classList={add(){},remove(){}}
  const button={isConnected:true,classList,getBoundingClientRect:()=>({left:80,top:50,width:48,height:48})}
  let pending,covered=false,entries=0,ready=false
  const document=Object.assign(new EventTarget(),{
    body:{append:()=>{covered=true}},
    createElement:()=>({append(){},setAttribute(){},classList,remove(){covered=false}}),
    querySelector:selector=>selector==='.orb-passage'?covered:
      selector==='.chat-lobby[data-inbox-ready]'?ready:selector.startsWith('.account-'),
  })
  runInNewContext(transition,{exports,window,document,location:{href:'/races'},clearTimeout,
    requestAnimationFrame:fn=>frames.push(fn),cancelAnimationFrame(){},
    MutationObserver:class {
      constructor(fn){pending=fn}
      observe(){}
      disconnect(){pending=undefined}
    },
  })
  const enter=()=>entries++
  exports.openBubble(button,session.signal,enter)
  exports.openBubble(button,session.signal,enter)
  assert.equal(entries,1)
  assert.ok(covered)
  assert.equal(frames.length,0)
  if(end==='pause')document.dispatchEvent(new Event('pause'))
  if(end==='popstate')window.dispatchEvent(new Event('popstate'))
  if(end==='logout')session.abort()
  ready=true
  pending?.()
  if(end==='ready'){
    frames.shift()()
    assert.ok(covered)
    frames.shift()()
  }
  assert.equal(covered,false)
  assert.equal(pending,undefined)
  assert.equal(frames.length,0)
  t.mock.timers.tick(5000)
  assert.equal(entries,1)
})
