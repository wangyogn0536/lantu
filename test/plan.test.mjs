import test from 'node:test'
import assert from 'node:assert/strict'
import {generate, parsePlan, parseRefinement} from '../backend/server/generate.mjs'
import {cost,formatPlan,taobaoSearch} from '../frontend/src/plan.js'
import {normalizeAppearance,projectAppearance} from '../shared/preview.js'

const example = {
  title:'台灯',summary:'亮度可调的阅读灯',assumptions:['桌面使用'],features:['调光'],
  architecture:['旋钮反馈给主控'],sourcing:['请核实库存'],firmware:['按键消抖'],
  structure:['背面留孔'],tests:['测试调光范围'],risks:['尺寸待核实'],nextSteps:['准备样件'],
  parts:[{name:'旋钮',model:'待核实',quantity:3,unitPrice:0.1,reason:'调节亮度',alternative:'按键'}],
  wiring:[{from:'旋钮',to:'主控',signal:'输入',note:'核实接口'}]
}
const response = (value,finish_reason='stop') => Response.json({
  choices:[{finish_reason,message:{content:value}}]
})

const brief = {
  summary:'做一盏亮度可调的桌面阅读灯。',
  questions:[
    {question:'如何调节亮度？',options:['旋钮','触摸','按键']},
    {question:'灯具如何固定？',options:['桌面底座','夹在桌沿','磁吸支架']},
    {question:'希望使用哪种光色？',options:['暖白','自然白','可调色温']}
  ]
}

test('先请求 AI 摘要和三个不同问题；每题三个具体选项，Other 由界面添加',async()=>{
  const calls=[]
  const result = await generate('做一盏可调光台灯',{
    stage:'refine',key:'test-only',request:async(url,options)=>{
      calls.push(JSON.parse(options.body))
      const questions=brief.questions.map((q,i)=>({...q,options:[...q.options,['Other...','其他（请填写）','Other…'][i]]}))
      return response(JSON.stringify({...brief,questions,extra:'忽略'}))
    }
  })
  assert.equal(calls.length,1)
  assert.match(calls[0].messages[0].content,/三个.*问题/)
  assert.equal(calls[0].messages[1].content,'做一盏可调光台灯')
  assert.deepEqual(result,brief)
})

test('不展示畸形、重复或缺项问题，保留模型澄清提示',()=>{
  const [a,b,c]=brief.questions
  for (const questions of [[a,b],[a,b,c,c],[a,b,b],[a,b,null],
    [a,b,{...c,options:['白','白','黄']}],[a,b,{...c,options:['白','黄','其他']}],
    [a,b,{...c,options:['白','黄','红','蓝']}]]) {
    assert.throws(()=>parseRefinement(JSON.stringify({...brief,questions})),{status:502})
  }
  assert.throws(()=>parseRefinement('{"summary":"台灯"}'),{status:502})
  assert.throws(()=>parseRefinement('{"clarification":"请补充用途"}'),{status:422,message:'请补充用途'})
})

test('原始需求、摘要、已选项和手填内容进入最终请求；未答保留 null，不传未选项',async()=>{
  const prompt='灯'.repeat(2000)
  const answers=brief.questions.map(({question},i)=>({question,answer:['旋钮','固定在书架侧面',null][i]}))
  const refinement={summary:brief.summary,answers}
  let sent
  const plan=await generate(prompt,{key:'test-only',refinement:{...refinement,irrelevant:true},
    request:async(url,options)=>{
      sent=JSON.parse(options.body).messages
      return response(JSON.stringify(example))
    }
  })
  assert.match(sent[0].content,/明确的设计约束/)
  assert.deepEqual(JSON.parse(sent[1].content),{prompt,...refinement})
  const md=formatPlan({plan,createdAt:0,prompt,answers})
  assert.match(md,/如何调节亮度？ 旋钮/)
  assert.match(md,/固定在书架侧面/)
  assert.doesNotMatch(md,/希望使用哪种光色|Other|null/)
})

test('自填空白、过长或缺少问答时不调用模型；可明确全部跳过',async()=>{
  const defaults=brief.questions.map(({question})=>({question,answer:null}))
  for (const answers of [[],...['  ','a'.repeat(241),42].map(answer=>[{...defaults[0],answer},...defaults.slice(1)])]) {
    await assert.rejects(generate('台灯',{key:'test-only',refinement:{summary:brief.summary,answers},
      request:()=>assert.fail()}),{status:400})
  }
  const result=await generate('台灯',{key:'test-only',refinement:{summary:brief.summary,answers:defaults},
    request:async()=>response(JSON.stringify(example))})
  assert.deepEqual(result,example)
})

test('仅向指定模型发送需求，返回规范化方案，不传回密钥和额外字段',async()=>{
  const result = await generate(' 可调光台灯 ',{
    key:'test-only', request: async (url,options)=>{
      const body=JSON.parse(options.body)
      assert.equal(url,'https://api.deepseek.com/chat/completions')
      assert.equal(body.model,'deepseek-flash')
      assert.match(body.messages[0].content,/采购默认以淘宝为主/)
      assert.match(body.messages[0].content,/appearance/)
      assert.equal(options.headers.Authorization,'Bearer test-only')
      assert.equal(body.messages[1].content,'可调光台灯')
      assert.equal(body.response_format.type,'json_object')
      return response(JSON.stringify({...example,extra:'忽略'}))
    }
  })
  assert.deepEqual(result,example)
})

test('空需求、过长、缺少密钥不发起调用',async()=>{
  for (const [prompt,key,status] of [['  ','fake',400],['灯'.repeat(2001),'fake',400],['台灯','',503]]) {
    await assert.rejects(generate(prompt,{key,request:()=>assert.fail()}),{status})
  }
})

test('上游错误只返回中文信息，不回传鉴权内容',async()=>{
  for (const status of [401,402,429,503]) {
    await assert.rejects(generate('台灯',{key:'test-only',request:async()=>new Response('test-only',{status})}),
      e=>e.status===status && !e.message.includes('test-only') && /[一-龥]/.test(e.message))
  }
})

test('拒绝空内容、截断、缺少方案主体或模型要求用户澄清',async()=>{
  for (const value of ['   ','{','{}','{"title":"台灯"}']) {
    assert.throws(()=>parsePlan(value),{status:502})
  }
  await assert.rejects(generate('台灯',{key:'test-only',request:async()=>response(JSON.stringify(example),'length')}),{status:502})
  assert.throws(()=>parsePlan('{"clarification":"请补充需求"}'),{status:422})
})

test('只要有产品名称和方案摘要即可交付，不依赖物料、接线或硬件库',()=>{
  const compact=parsePlan(JSON.stringify({title:'小夜灯',summary:'暖色磨砂圆柱体'}))
  assert.deepEqual(compact.parts,[])
  assert.deepEqual(compact.wiring,[])
  assert.equal(cost(compact.parts).amount,'待确认')
  const md=formatPlan({plan:compact,prompt:'小夜灯',createdAt:0})
  assert.match(md,/物料清单待补充/)
  assert.match(md,/接线信息待补充/)
  assert.doesNotMatch(md,/undefined|null|NaN/)
  const result=parsePlan(JSON.stringify({...example,nextSteps:[],parts:[
    {...example.parts[0],quantity:'2',alternative:'',unitPrice:'3.50'},
    {name:'外壳',unitPrice:-1},null
  ],wiring:[null,{from:'灯',to:'主控'}]}))
  assert.equal(result.parts[0].quantity,2)
  assert.equal(result.parts[0].alternative,'待确认')
  assert.equal(result.parts[1].unitPrice,null)
  assert.equal(result.parts[1].quantity,null)
  assert.equal(cost(result.parts).amount,'¥7.00')
  assert.equal(result.wiring[0].note,'待确认')
})

test('按数量计算单台物料，未知不当作零价，下载文档包含所有阶段',()=>{
  const items = [...example.parts,{...example.parts[0],unitPrice:null}]
  assert.deepEqual(cost(items),{amount:'¥0.30',label:'已估价物料小计',unknown:1})
  assert.equal(cost(items.slice(1)).amount,'待询价')
  const md = formatPlan({plan:example,createdAt:0,prompt:'阅读台灯'})
  assert.equal(md.match(/^## /gm).length,8)
  assert.match(md,/阅读台灯/)
  assert.match(md,/旋钮 → 主控/)
})

test('淘宝搜索按名称和型号编码，旧方案缺型号时按名称搜索，导出链接与页面一致',()=>{
  const item = {...example.parts[0],model:'EC11 (A+B) & 15mm #1'}
  const url = new URL(taobaoSearch(item))
  assert.equal(url.origin + url.pathname, 'https://s.taobao.com/search')
  assert.deepEqual([...url.searchParams], [['q','旋钮 EC11 (A+B) & 15mm #1']])
  assert.equal(new URL(taobaoSearch(example.parts[0])).searchParams.get('q'), '旋钮')
  const md = formatPlan({plan:{...example,parts:[item,...example.parts]},createdAt:0,prompt:'阅读台灯'})
  assert.ok(md.includes('[去淘宝搜索](' + url.href + ')'))
  assert.equal(md.match(/去淘宝搜索/g).length,2)
})

test('独立造型随新方案保存，优先于同类参考图',()=>{
  const lamp=['cylinder',[0,8,0],[110,16,110],'#528877',[0,0,0],'']
  const appearance={tags:['绿色圆形底座'],objects:[lamp]}
  const parsed=parsePlan(JSON.stringify({...example,appearance}))
  assert.deepEqual(parsed.appearance,appearance)
  const result=projectAppearance({plan:parsed,prompt:'台灯与温湿度显示屏'})
  assert.deepEqual(result.objects,[lamp])
  assert.equal(result.reference,undefined)
})

test('异常外观数据不影响文本方案，旧方案根据物料与结构展示',()=>{
  const objects=[['box',[0,0,0],[0,4,1],'#000000'],['box',[0,0,0],[1,4,1],'url(fake)'],['script',[0,0,0],[1,2,3],'#ffffff']]
  assert.deepEqual(parsePlan(JSON.stringify({...example,appearance:{objects}})),example)
  assert.equal(normalizeAppearance({objects:Array(40).fill(['box',[1,2,3],[3,2,1],'#eeeeee'])}).objects.length,32)
  const old=projectAppearance({plan:example,prompt:'红色台灯'})
  assert.ok(old.objects.some(([type])=>type==='light'))
  assert.equal(old.objects[0][3],'#b44b42')
  const meter=projectAppearance({plan:{...example,title:'温湿度计',structure:['整机90×70×35mm']},prompt:'正面显示屏'})
  assert.deepEqual(meter.objects[0][2],[90,70,35])
  assert.equal(meter.source,'同类外观参考')
})
