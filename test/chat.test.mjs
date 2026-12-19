import test from 'node:test'
import assert from 'node:assert/strict'
import {generate} from '../backend/server/generate.mjs'
import {needsPreview,planChanges,recordReply,resolveProposal,saveConversation} from '../frontend/src/projectChat.js'
import {cost,currentCoverId,formatPlan,loadPlans,savePlans} from '../frontend/src/plan.js'
import {requestsPreview} from '../shared/previewIntent.js'

const part={name:'旋钮',model:'A',quantity:1,unitPrice:8,reason:'旋转调光',alternative:'按键'}
const plan={
  title:'台灯',summary:'旋钮调光台灯',features:['调光'],assumptions:['桌面使用'],architecture:['旋钮接主控'],
  parts:[part],sourcing:['核实规格'],wiring:[{from:'旋钮',to:'主控',signal:'输入',note:'确认引脚'}],
  firmware:['读取旋钮'],structure:['前置旋钮'],tests:['调光测试'],risks:['尺寸待确认'],nextSteps:['打样']
}
const project={id:'same-title-1',prompt:'做一盏台灯',answers:[{question:'装在哪里？',answer:'桌面'}],plan}
const changed={name:'按键',model:'B',quantity:2,unitPrice:2,reason:'分档调光',alternative:'旋钮'}
const edit={kind:'edit',reply:'建议改用两个按键。',changes:{
  summary:'按键台灯',parts:[changed],wiring:[{from:'按键',to:'主控',signal:'按下',note:'确认接口'}],
  firmware:['按键消抖'],structure:['侧面开孔']
}}
const answer={kind:'answer',reply:'目前使用旋钮。'}
const context={mode:'auto',original:project.prompt,answers:project.answers,plan,history:[]}
function run(output,ctx=context,check=()=>{},prompt='请比较这两种方式') {
  return generate(prompt,{stage:'chat',context:ctx,key:'mock-only',request:async(_,req)=>{
    check(JSON.parse(req.body))
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]})
  }})
}

test('追问带当前方案、原始需求、设计选择和最近 12 轮记录，不发送其他账号数据',async()=>{
  const history=Array.from({length:13},(_,i)=>({question:'提问'+i,reply:'回答'+i,outcome:'answer',irrelevant:'hidden'}))
  const result=await run({...answer,plan:{title:'不能采用'}},{...context,mode:'ask',history,cookie:'secret'},body=>{
    const sent=JSON.parse(body.messages[1].content)
    assert.equal(sent.currentPlan.title,'台灯')
    assert.equal(sent.original,project.prompt)
    assert.deepEqual(sent.answers,project.answers)
    assert.equal(sent.history.length,12)
    assert.equal(sent.history[0].question,'提问1')
    assert.doesNotMatch(body.messages[1].content,/hidden|secret/)
    assert.match(body.messages[0].content,/只允许回答/)
  })
  assert.deepEqual(result,answer)
  const updated=recordReply(project,'提问',result)
  assert.equal(updated.plan,project.plan)
  assert.equal(updated.chat.length,1)
  assert.equal(updated.proposal,undefined)
})

test('预览与取消不改原件，确认才在原项目换件，联动成本、接线、结构、说明和下载',async()=>{
  const pending=recordReply(project,'改用按键',await run(edit))
  assert.equal(pending.plan,project.plan)
  const cancelled=resolveProposal(pending,false)
  assert.equal(cancelled.plan,project.plan)
  assert.equal(cancelled.chat[0].outcome,'cancelled')
  assert.equal(cancelled.coverStale,undefined)
  const applied=resolveProposal(pending,true)
  assert.equal(applied.id,project.id)
  assert.equal(applied.plan.title,plan.title)
  assert.equal(applied.plan.parts[0].name,'按键')
  assert.equal(cost(applied.plan.parts).amount,'¥4.00')
  assert.equal(applied.coverStale,undefined)
  assert.equal(currentCoverId(applied),project.id)
  const another=recordReply(applied,'切回旋钮并重新生成预览图',{kind:'edit',reply:'切回',plan})
  assert.equal(resolveProposal(another,true).imageRevision,1)
  assert.equal(resolveProposal(another,false).imageRevision,undefined)
  assert.equal(applied.proposal,undefined)
  assert.equal(applied.chat[0].outcome,'applied')
  assert.deepEqual(planChanges(plan,applied.plan).map(c=>c.key),['summary','parts','wiring','firmware','structure'])
  const file=formatPlan({...applied,createdAt:0})
  for(const value of ['按键 → 主控','侧面开孔','按键消抖','¥4.00']) assert.ok(file.includes(value))
  assert.equal(project.plan.parts[0].name,'旋钮')
  await run(answer,{...context,plan:applied.plan,history:applied.chat},body=>{
    const data=JSON.parse(body.messages[1].content)
    assert.equal(data.currentPlan.parts[0].model,'B')
    assert.equal(data.history[0].outcome,'applied')
  })
})

test('不能把回答当修改，拒绝非法字段、空清单、无效数量以及不完整的对话',async()=>{
  await assert.rejects(run(edit,{...context,mode:'ask'}),{status:502})
  await assert.rejects(run(edit,{...context,original:null}),{status:400})
  for(const changes of [{id:'other'},{parts:[]},{parts:[{...part,quantity:0}]},{appearance:{objects:[]}},{}]){
    await assert.rejects(run({...edit,changes}),{status:502})
  }
  const nothing=await run({...edit,changes:{title:plan.title}})
  assert.equal(nothing.kind,'answer')
  const diff=planChanges({...plan,parts:[part,part]},plan)
  assert.equal(diff[0].removed.length,1)
})

test('旧项目的三维行没有旋转角时仍可预览修改，补齐默认值不计为外观变更',async()=>{
  const old={...plan,appearance:{objects:[['box',[0,5,0],[90,10,70],'#333333']]}}
  const result=await run(edit,{...context,plan:old})
  const pending=recordReply({...project,plan:old},'改成按键',result)
  assert.equal(planChanges(old,pending.proposal.plan).some(c=>c.key==='appearance'),false)
})

test('同名项目、不同账号的聊天与待确认修改隔离，重开后可继续，过期窗口不能覆盖',async t=>{
  const values=new Map()
  const prev=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)
  }})
  t.after(()=>{if(prev)Object.defineProperty(globalThis,'localStorage',prev);else delete globalThis.localStorage})
  const second={...project,id:'same-title-2'}
  savePlans('a',[second,project])
  savePlans('b',[project])
  const pending=recordReply(project,'改用按键',await run(edit))
  saveConversation('a',project,pending)
  const reopened=loadPlans('a')[1]
  assert.deepEqual(reopened.proposal,pending.proposal)
  assert.throws(()=>saveConversation('a',project,pending),/其他窗口/)
  saveConversation('a',reopened,resolveProposal(reopened,true))
  assert.equal(loadPlans('a').length,2)
  assert.deepEqual(loadPlans('a')[0],second)
  assert.equal(loadPlans('a')[1].plan.summary,'按键台灯')
  assert.deepEqual(loadPlans('b'),[project])
})

test('只改图不改工程：参考图传给 DeepSeek，确认后才切换图片编号并记住参考图',async()=>{
  const image={kind:'image',reply:'建议只改外壳颜色。',imageEdit:'外壳改成哑光蓝，其他保持不变。'}
  const base={id:project.id,source:'a'.repeat(64)}
  const before={...project,mechanical:{selected:1}}
  const proposal=await generate('修改预览图',{stage:'chat',context:{...context,mode:'image'},
    reference:Buffer.from('previous'),key:'tests-only',request:async(_,req)=>{
      const body=JSON.parse(req.body)
      const content=body.messages[1].content
      assert.equal(content[1].image_url.url,'data:image/jpeg;base64,'+Buffer.from('previous').toString('base64'))
      assert.match(body.messages[0].content,/imageEdit/)
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(image)}}]})
    }})
  const pending=recordReply(before,'只改图',proposal)
  assert.equal(pending.imageRevision,undefined)
  assert.equal(resolveProposal(pending,false,base).imageEdit,undefined)
  const updated=resolveProposal(pending,true,base)
  assert.equal(updated.imageRevision,1)
  assert.equal(updated.plan,before.plan)
  assert.equal(updated.mechanical,before.mechanical)
  assert.equal(updated.chat[0].imageVersion,2)
  assert.deepEqual(updated.imageEdit,{instruction:image.imageEdit,base})
  await assert.rejects(run(image,{...context,mode:'ask'}),{status:502})
  await assert.rejects(run(edit,{...context,mode:'image'},undefined,'修改预览图'),{status:502})
  await assert.rejects(run({...image,imageEdit:' '},context,undefined,'修改预览图'),{status:502})
})

test('固件变更不生图，明确要求换件并出图才保留绘图指令',async()=>{
  const update={kind:'edit',reply:'改成双击',changes:{firmware:['识别双击']}}
  const firmware=recordReply(project,'调整固件',await run(update))
  assert.equal(resolveProposal(firmware,true).imageRevision,undefined)
  const imageEdit='前面板的旋钮替换为两个按键'
  const prompt='换成按键，并生成新的效果图'
  const pending=recordReply(project,prompt,await run({...edit,imageEdit},context,undefined,prompt))
  const updated=resolveProposal(pending,true,{id:project.id,source:'hash'})
  assert.equal(updated.imageEdit.instruction,imageEdit)
  assert.equal(updated.plan.parts[0].name,'按键')
})

test('降预算即便联动改结构、外观或模型主动建议出图，也只应用方案并保留旧图',async()=>{
  const previous={...project,imageRevision:2,coverStale:true,imageEdit:{instruction:'上次改为红色'}}
  const prompt='预算有点高，帮我把外壳换成便宜的材料'
  const suggested={...edit,imageEdit:'新生成一个塑料壳的预览图',changes:{...edit.changes,
    appearance:{tags:['塑料外壳'],objects:[['box',[0,0,0],[20,20,20],'#ffffff']]}}}
  for (const mode of ['auto','edit','image']) {
    const result=await run(suggested,{...context,mode,previousImageEdit:'上次改为红色'},body=>{
      assert.match(body.messages[0].content,/本轮只讨论或修改方案/)
    },prompt)
    assert.equal(result.kind,'edit')
    assert.equal(result.imageEdit,undefined)
    const pending=recordReply(previous,prompt,{...result,imageEdit:suggested.imageEdit},mode)
    assert.equal(pending.proposal.imageEdit,undefined)
    assert.equal(needsPreview(pending),false)
    const applied=resolveProposal(pending,true)
    assert.equal(applied.plan.parts[0].unitPrice,2)
    assert.equal(applied.plan.structure[0],'侧面开孔')
    assert.equal(currentCoverId(applied),currentCoverId(previous))
    assert.equal(applied.imageEdit,previous.imageEdit)
    assert.equal(applied.chat.at(-1).imageVersion,undefined)
  }
  const oldProposal={...previous,proposal:{question:prompt,plan,reply:'降价',imageEdit:'改图'}}
  assert.equal(needsPreview(oldProposal),false)
  const unexpected={kind:'image',imageEdit:'换图',reply:'改图'}
  assert.equal((await run(unexpected,context,undefined,prompt)).kind,'answer')
  assert.equal(recordReply(project,prompt,unexpected).proposal,undefined)
})

test('出图以本轮明确请求为准；否定、咨询和只提问模式不能开启生图',()=>{
  for(const prompt of ['预算高了','降低成本','外壳改成蓝色','修改结构','看起来太贵了','修改一下价格和外观',
    '预览图里这个电机多少钱','只改方案，不需要生成效果图','先别改图','暂时不生图','降成本，图保持不变',
    '生图要多少钱','是否需要重新生成预览图？','不用改图，只改颜色','不要重绘，保持原图','图片不用重新生成','预览图不需要更新']) {
    assert.equal(requestsPreview(prompt),false,prompt)
  }
  for(const prompt of ['重新生图','帮我生成一张新的预览图','把预览图改为白色','降低成本，再出一张效果图','修改预览图','只改图','出一张修改后的效果图','生成预览图不要文字']) {
    assert.equal(requestsPreview(prompt),true,prompt)
    assert.equal(requestsPreview(prompt,'ask'),false,prompt)
  }
  const image={kind:'image',imageEdit:'只修改颜色',reply:'调整颜色'}
  const manual=recordReply(project,'外壳改成蓝色',image,'image')
  assert.equal(needsPreview(JSON.parse(JSON.stringify(manual))),true)
  assert.equal(requestsPreview('预算高了，外壳换塑料','image'),false)
  assert.equal(requestsPreview('外壳改成蓝色，不用生图','image'),false)
})
