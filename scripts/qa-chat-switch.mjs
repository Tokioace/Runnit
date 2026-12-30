// Scenario for qa-runner-switch.mjs --inbox. No real accounts or network.
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

const uuid=n=>'35000000-0000-4000-8000-'+String(n).padStart(12,'0')

export function chatSwitch({page,first,renewed,second,errors}){
  const one={id:uuid(1),name:'Skyline',version:uuid(2),state:'accepted'}
  const two={id:uuid(3),name:'Orbit',version:uuid(4),state:'accepted'}
  const group={id:uuid(5),revision:uuid(6),title:'Aero Striders',role:'owner',members:[
    {id:second.user.id,name:'Pilot2',state:'owner'},{id:two.id,name:two.name,state:'member'}]}
  const message={id:15,sender_id:two.id,client_id:uuid(7),sent_at:'2026-12-01T10:00:00.000Z',text:'Heute am Fluss?'}
  const release=Promise.withResolvers()
  const held=new Set()
  const trace=[]
  let selected=false,reads=0,received=0
  async function respond(route,owner,name){
    const args=route.request().postDataJSON()
    const p_user_id=owner.user.id
    const other=owner===second
    const peer=other?two:one
    const ok=body=>route.fulfill({json:{ok:true,...body}})
    trace.push([Date.now(),name,args.p_action??args.p_read,selected])
    try{
      if(name==='contacts'){
        assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:null,p_version:null})
        return ok({contacts:[peer]})
      }
      if(name==='inbox'||name==='crew_inbox'){
        if(owner===renewed){
          held.add(name)
          await release.promise
        }
        if(name==='crew_inbox'){
          assert.deepEqual(args,{p_user_id,p_action:'list',p_delivery:[]})
          return ok({crews:[{crew_id:other?group.id:uuid(8),revision:other?group.revision:uuid(9),
            unread:other?4:3,latest_us:1798560000000000}],delivery:[]})
        }
        assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:null,p_version:null,p_through:null})
        const unread=other?1:2
        return ok({requests:0,plans:0,unread,threads:[{peer_id:peer.id,version:peer.version,unread,plan:false}]})
      }
      assert.equal(owner,second)
      if(name==='crews'){
        assert.deepEqual(args,{p_user_id,p_action:'list',p_crew_id:null,p_revision:null,p_peer_id:null,p_version:null,p_title:null})
        return ok({crews:[group]})
      }
      assert.ok(selected,'Conversation requested outside the selected chat')
      if(name==='reporting_available'){
        assert.deepEqual(args,{})
        return route.fulfill({json:true})
      }
      if(name==='messages'){
        assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:two.id,p_version:two.version,p_before:null,p_text:null,p_client_id:null})
        reads++
        return ok({messages:[message],more:false})
      }
      assert.equal(name,'chat_receipts')
      assert.deepEqual(args,{p_user_id,p_peer_id:two.id,p_crew_id:null,p_revision:two.version,
        p_received:[message.id],p_sent:[],p_read:[]})
      received++
      return ok({statuses:[]})
    }catch(error){
      errors.push(name+' '+error.message)
      return route.abort()
    }
  }
  async function run(start,change,capture){
    const room=page.locator('.chat-lobby')
    const row=room.locator('.chat-lobby-row')
    const count=room.locator('.lobby-tabs strong')
    async function portrait(){
      const img=room.locator('.lobby-portrait [data-view=portrait] image')
      await img.waitFor({timeout:8000})
      return img.getAttribute('href')
    }
    const check=async(peer,n,crew)=>{
      await row.filter({hasText:peer.name}).getByText(n+' neu',{exact:true}).waitFor({timeout:8000})
      await count.filter({hasText:new RegExp('^'+crew+'$')}).waitFor({timeout:8000})
      assert.equal(await row.count(),1)
      assert.equal(await page.locator('.account-chat,.account-contacts,.chat-orb').count(),0)
      assert.deepEqual(errors,[])
      assert.equal(reads+received,0)
    }
    await start('/rivals?tab=contacts&open=inbox')
    await check(one,2,3)
    const firstLook=await portrait()
    await capture('private-a')
    await change(renewed,await room.elementHandle())
    try{
      for(let i=0;i<100 && held.size<2;i++)await delay(50)
      assert.equal(held.size,2,'Waiting for the renewed session’s two counters')
      assert.equal(await room.locator('strong').count(),0,'Previous login badges remained')
      await change(second,await room.elementHandle())
      await check(two,1,4)
    }finally{
      release.resolve()
    }
    await page.waitForTimeout(1450)
    await check(two,1,4)
    const secondLook=await portrait()
    assert.ok(secondLook && secondLook!==firstLook,'The personal portrait did not change')
    await capture('private-b')
    await room.locator('.lobby-tabs a').last().tap()
    await row.filter({hasText:group.title}).getByText('4 neu',{exact:true}).waitFor({timeout:8000})
    assert.ok(await portrait()===secondLook,'Crew lobby changed the current Runner')
    await capture('crew-b')
    await room.locator('.lobby-tabs a').first().tap()
    await check(two,1,4)
    assert.ok(await portrait()===secondLook,'Private lobby changed the current Runner')
    selected=true
    const text=page.getByText(message.text,{exact:true})
    await Promise.all([
      page.waitForResponse(r=>r.url().endsWith('/rpc/rival_chat_receipts') && r.ok(),{timeout:8000}),
      row.tap(),text.waitFor({timeout:8000}),
    ])
    const old=await text.elementHandle()
    selected=false
    trace.push([Date.now(),'before logout'])
    await change(null,old)
    trace.push([Date.now(),'after logout'])
    await page.waitForTimeout(1450)
    assert.equal(await page.locator('.chat-lobby,.account-chat,.chat-orb').count(),0)
    assert.equal(await text.count(),0)
    assert.deepEqual([reads,received],[1,1])
    if(errors.length)console.error(trace.slice(-10))
    assert.deepEqual(errors,[])
    console.log('Two logins of A, held private and crew counts, B, logout during reading delay. Only one selected conversation and one delivery, no read.')
  }
  return {respond,run}
}
