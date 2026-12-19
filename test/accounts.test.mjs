import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import {createAccounts} from '../backend/server/accounts.mjs'
import {createApi} from '../backend/server/api.mjs'
import {createCovers} from '../backend/server/covers.mjs'
import {generate} from '../backend/server/generate.mjs'
import {loadPlans,savePlans} from '../frontend/src/plan.js'

const user = {username:'蓝图Maker',password:'testing-only-123'}

function fixture(t,run,covers,searchTaobao,catalog) {
  const accounts = createAccounts(':memory:')
  t.after(()=>accounts.close())
  const prompts = []
  let keyReads = 0
  const api = createApi(async (prompt,options)=>{
    prompts.push(prompt)
    return run ? run(options,prompt) : {title:'台灯'}
  },()=>{keyReads++;return 'test-only'},null,accounts,covers,undefined,searchTaobao,catalog)
  async function request(action,body={},cookie='',headers={},method) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    const host = '127.0.0.1:5173'
    req.socket = {remoteAddress:'127.0.0.1',localPort:5173}
    req.headers = {host,origin:'http://'+host,'content-type':'application/json',cookie,...headers}
    req.url = action.startsWith('/')?action:['plan','refine','chat'].includes(action)?'/api/'+action:'/api/auth/'+action
    req.method = method || (action==='session'?'GET':'POST')
    const res = new EventEmitter()
    const result = {}
    res.writeHead = (status,headers)=>{
      result.status=status
      result.header=headers['Set-Cookie']
      result.cookie=result.header?.split(';')[0]
      result.type=headers['Content-Type']
      result.source=headers['X-Blueprint-Source']
      assert.match(headers['Cache-Control'],req.url.startsWith('/api/taobao/image') && status===200?/private/:/no-store/)
    }
    res.end = data=>{result.body=result.type==='image/jpeg'?Buffer.from(data):JSON.parse(data)}
    await api(req,res,()=>assert.fail('Unexpected fallthrough'))
    return result
  }
  return {request,prompts,keyReads:()=>keyReads}
}

test('淘宝查询仅允许登录后的同源请求，不走方案生成或付费生图',async t=>{
  const calls=[]
  const {request,keyReads}=fixture(t,assert.fail,undefined,async q=>{calls.push(q);return []})
  const path='/api/taobao/search',body={query:'ESP32-C3'}
  assert.equal((await request(path,body)).status,401)
  const {cookie}=await request('register',user)
  assert.equal((await request(path,body,cookie,{origin:'https://other.example'})).status,403)
  assert.equal((await request(path,body,cookie,{},'GET')).status,405)
  assert.deepEqual((await request(path,body,cookie)).body,{items:[]})
  assert.deepEqual(calls,[body.query])
  assert.equal(keyReads(),0)
})

test('元件自动匹配和本地商品图只允许登录后同源访问，拒绝非法物料或图片编号',async t=>{
  const id='a'.repeat(64),photo=Buffer.from('test-photo')
  let calls=0
  const catalog={
    resolve:parts=>{calls++;return parts.map(()=>({status:'pending'}))},
    image:key=>key===id?{mime:'image/jpeg',image:photo}:null
  }
  const {request,keyReads}=fixture(t,assert.fail,undefined,undefined,catalog)
  const path='/api/taobao/catalog',img='/api/taobao/image?id='+id,body={parts:[{name:'红外感应',model:'HC-SR501'}]}
  const {cookie}=await request('register',user)
  assert.equal((await request(path,body)).status,401)
  assert.equal((await request(path,body,cookie,{origin:'https://example.com'})).status,403)
  assert.equal((await request(path,{parts:[null]},cookie)).status,400)
  assert.equal((await request(path,{parts:Array(81).fill(body.parts[0])},cookie)).status,400)
  assert.deepEqual((await request(path,body,cookie)).body,{items:[{status:'pending'}]})
  assert.equal((await request(img,{},'',{},'GET')).status,401)
  assert.equal((await request(img+'x',{},cookie,{},'GET')).status,404)
  assert.deepEqual((await request(img,{},cookie,{},'GET')).body,photo)
  assert.equal(calls,1)
  assert.equal(keyReads(),0)
})

test('新方案生成后自动提交物料，元件库不可用也正常交付原方案',async t=>{
  const plan={title:'提醒器',parts:[{name:'感应模块',model:'HC-SR501',unitPrice:5}]}
  const received=[]
  const catalog={resolve:parts=>{received.push(parts);throw new Error('库不可用')}}
  const {request}=fixture(t,()=>plan,undefined,undefined,catalog)
  const {cookie}=await request('register',user)
  const result=await request('plan',{prompt:'提醒器'},cookie)
  assert.deepEqual(result.body.plan,plan)
  assert.deepEqual(received,[plan.parts])
})

test('DeepSeek 拆解需求和生成方案各一次，缺少物料时仍用方案异步生成 Seedream 概览图',async t=>{
  const stages=[]
  const questions=['颜色','摆放','交互'].map(question=>({question,options:['甲','乙','丙']}))
  const covers=createCovers({filename:':memory:',render:async prompt=>{
    stages.push('seedream')
    assert.match(prompt,/白色圆角外壳/)
    assert.doesNotMatch(prompt,/原始提示|物料与数量/)
    return Buffer.from('mock-image')
  }})
  t.after(()=>covers.close())
  const {request}=fixture(t,(options,prompt)=>generate(prompt,{...options,request:async(url,req)=>{
    stages.push(options.stage)
    assert.equal(url,'https://api.deepseek.com/chat/completions')
    const body=JSON.parse(req.body)
    assert.equal(body.model,'deepseek-flash')
    assert.equal(body.response_format.type,'json_object')
    assert.ok(!('safety_check' in body))
    const content=JSON.stringify(options.stage==='refine'?{summary:'设计桌面时钟',questions}:
      {title:'桌面时钟',summary:'白色圆角外壳与黑色显示屏',parts:[],wiring:null})
    return Response.json({choices:[{finish_reason:'stop',message:{content}}]})
  }}),covers)
  const {body,cookie}=await request('register',user)
  const task={accountId:body.user.id,prompt:'原始提示：做一款桌面时钟'}
  const first=await request('refine',task,cookie)
  assert.deepEqual(stages,['refine'])
  const refinement={summary:first.body.refinement.summary,answers:questions.map(({question})=>({question,answer:null}))}
  const result=await request('plan',{...task,refinement},cookie)
  assert.equal(result.status,200)
  assert.deepEqual(result.body.plan.parts,[])
  assert.equal(result.body.plan.title,'桌面时钟')
  await new Promise(resolve=>setImmediate(resolve))
  const image=await request('/api/cover?id='+result.body.id,{},cookie,{},'GET')
  assert.equal(image.body.toString(),'mock-image')
  assert.deepEqual(stages,['refine','plan','seedream'])
})

test('方案先返回，追问不生图，只有当前账号才能查看和补生成自己的概览图',async t=>{
  const latch=Promise.withResolvers()
  const prompts=[]
  const covers=createCovers({filename:':memory:',render:async prompt=>{
    prompts.push(prompt)
    return latch.promise
  }})
  t.after(()=>covers.close())
  const plan={title:'台灯',summary:'亮度可调',parts:[{name:'灯罩'}],structure:['桌面']}
  const {request}=fixture(t,()=>plan,covers)
  const one=await request('register',user)
  const auth=one.cookie
  const payload={accountId:one.body.user.id,prompt:'阅读灯',refinement:{answers:[{question:'控制？',answer:'旋钮'}]}}
  await request('refine',payload,auth)
  assert.equal(prompts.length,0)
  const result=await request('plan',payload,auth)
  assert.deepEqual(result.body.plan,plan)
  assert.match(prompts[0],/亮度可调/)
  assert.doesNotMatch(prompts[0],/旋钮|阅读灯|灯罩/)
  const url='/api/cover?id='+result.body.id
  const read=cookie=>request(url,{},cookie,{},'GET')
  assert.equal((await read(auth)).status,202)
  assert.equal((await read('')).status,401)
  assert.equal((await request(url,payload)).status,401)
  assert.equal((await request(url,payload,auth,{origin:'https://other.example'})).status,403)
  const other=await request('register',{...user,username:'另一位创客'})
  assert.equal((await request(url,payload,other.cookie)).status,401)
  const bytes=Buffer.from('mock-jpeg')
  latch.resolve(bytes)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual((await read(auth)).body,bytes)
  assert.deepEqual((await read(other.cookie)).body,{status:'idle'})
  assert.equal((await request(url,payload,auth)).body.status,'ready')
  assert.equal(prompts.length,1)
  const old=await request('/api/cover?id=old-project',{...payload,plan},auth)
  assert.equal(old.status,202)
  assert.equal(prompts.length,2)
})

test('结构图接口仅允许本人按概览图指纹生成，GET 只查询且结果独立',async t=>{
  const images=[]
  const covers=createCovers({filename:':memory:',render:async(prompt,{reference})=>{
    images.push(reference)
    return Buffer.from(reference?'drawing':'original')
  }})
  t.after(()=>covers.close())
  const plan={title:'台灯',summary:'阅读灯',structure:['底座'],parts:[{name:'旋钮'}]}
  const {request}=fixture(t,()=>plan,covers)
  const {cookie,body}=await request('register',user)
  const input={prompt:'台灯',plan,accountId:body.user.id}
  const first=await request('plan',input,cookie)
  const url='/api/cover?id='+first.body.id
  const read=(path,auth=cookie)=>request(path,{},auth,{},'GET')
  await new Promise(resolve=>setImmediate(resolve))
  const main=await read(url)
  const view=url+'&view=exploded&source='+main.source
  assert.equal((await request(url+'&view=orthographic&source='+main.source,input,cookie)).status,400)
  assert.equal((await read(url+'&view=other')).status,400)
  assert.equal((await read(url+'&view=exploded')).status,400)
  assert.equal((await read(view,'')).status,401)
  assert.equal((await read(view)).body.status,'idle')
  const other=await request('register',{...user,username:'另一个账号'})
  assert.equal((await read(view,other.cookie)).status,409)
  assert.equal((await request(view,input,cookie,{origin:'https://other.example'})).status,403)
  assert.equal(images.length,1)
  assert.equal((await request(view,input,cookie)).status,202)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal((await read(view)).body.toString(),'drawing')
  assert.equal((await read(url)).body.toString(),'original')
  assert.equal(images.length,2)
  assert.deepEqual(Buffer.from(images[1]),main.body)
})

test('重建只使用本人已保存的原图，校验账号和指纹，不生成新方案或图片',async t=>{
  const original=Buffer.from('reference')
  const calls=[]
  let owner
  const {request}=fixture(t,options=>{
    calls.push(options)
    return {layout:[]}
  },{
    lookup:(userId,id)=>owner===userId && id==='printer'?{source:'current',jpeg:original}:{status:'idle'},
    start:()=>assert.fail('不应发起生图')
  })
  const a=await request('register',user)
  const b=await request('register',{...user,username:'另一位设计师'})
  owner=a.body.user.id
  const body={accountId:owner,cover:{id:'printer',source:'current'},context:{nodes:[]}}
  const post=(input,cookie)=>request('/api/layout',input,cookie)
  assert.equal((await post(body)).status,401)
  assert.equal((await post(body,b.cookie)).status,401)
  assert.equal((await post({...body,accountId:b.body.user.id},b.cookie)).status,409)
  assert.equal((await post({...body,cover:{id:'printer',source:'outdated'}},a.cookie)).status,409)
  assert.equal(calls.length,0)
  assert.deepEqual((await post(body,a.cookie)).body,{layout:[]})
  assert.equal(calls[0].stage,'layout')
  assert.deepEqual(calls[0].reference,original)
})

test('空库登录明确提示先注册，不会直接创建账号；已有账号时不泄露用户名是否存在',async t=>{
  const {request} = fixture(t)
  const first = await request('login',user)
  assert.equal(first.status,401)
  assert.match(first.body.error,/注册账号/)
  assert.equal(first.cookie,undefined)
  assert.equal((await request('register',user)).status,200)
  const unknown = await request('login',{...user,username:'另一个账号'})
  const wrong = await request('login',{...user,password:'wrong-password'})
  assert.equal(unknown.status,401)
  assert.equal(wrong.status,401)
  assert.deepEqual(unknown.body,wrong.body)
})

test('匿名、伪造或账号不匹配的生成请求都不能读取密钥或调用模型',async t=>{
  const {request,prompts,keyReads} = fixture(t)
  assert.deepEqual((await request('session')).body,{user:null})
  const {cookie} = await request('register',user)
  for (const action of ['plan','refine','chat']) {
    for (const bad of ['', 'blueprint_session=invalid']) {
      const response = await request(action,{prompt:'测试',accountId:'made-up'},bad)
      assert.equal(response.status,401)
      assert.equal(response.body.code,'AUTH_REQUIRED')
    }
    assert.equal((await request(action,{prompt:'测试',accountId:'different'},cookie)).status,401)
  }
  assert.deepEqual(prompts,[])
  assert.equal(keyReads(),0)
})

test('对话接口按登录账号隔离、不创建新项目或请求生图',async t=>{
  const calls=[]
  const {request}=fixture(t,opts=>{
    calls.push(opts)
    return {kind:'answer',reply:'这是当前的显示器。'}
  },{start:()=>assert.fail('对话不得触发生图')})
  const {cookie,body}=await request('register',user)
  const input={prompt:'哪个是显示器？',context:{mode:'ask'},stage:'plan'}
  assert.equal((await request('chat',input,cookie)).status,401)
  input.accountId=body.user.id
  assert.equal((await request('chat',input,cookie,{origin:'https://other.example'})).status,403)
  const result=await request('chat',input,cookie)
  assert.equal(result.status,200)
  assert.deepEqual(result.body,{kind:'answer',reply:'这是当前的显示器。'})
  assert.equal(calls.length,1)
  assert.equal(calls[0].stage,'chat')
  assert.deepEqual(calls[0].context,{mode:'ask'})
})

test('停止回复仅取消当前账号对应请求，停止后可以立即发送新问题',async t=>{
  const started=Promise.withResolvers()
  const finish=Promise.withResolvers()
  let n=0
  const {request}=fixture(t,({signal})=>{
    if (n++>0) return {kind:'answer',reply:'下一轮'}
    started.resolve(signal)
    return finish.promise
  })
  const a=await request('register',user)
  const b=await request('register',{...user,username:'另一个账号'})
  const body={accountId:a.body.user.id,requestId:'request-A',prompt:'测试'}
  const first=request('chat',body,a.cookie)
  const signal=await started.promise
  await request('/api/chat/stop',{...body,accountId:b.body.user.id},b.cookie)
  await request('/api/chat/stop',{...body,requestId:'request-B'},a.cookie)
  assert.equal(signal.aborted,false)
  await request('/api/chat/stop',body,a.cookie)
  assert.equal(signal.aborted,true)
  const next=await request('chat',{...body,requestId:'request-C'},a.cookie)
  assert.equal(next.body.reply,'下一轮')
  finish.resolve({kind:'answer',reply:'迟到的回答'})
  assert.deepEqual((await first).body,{cancelled:true})
})

test('路由而非客户端指定分析和生成阶段；只有提交方案时传递选择',async t=>{
  const calls = []
  const {request} = fixture(t,({stage,refinement})=>{
    calls.push({stage,refinement})
    return stage==='refine'?{summary:'需求摘要'}:{title:'台灯'}
  })
  const {cookie} = await request('register',user)
  const refinement = {summary:'需求摘要',answers:[]}
  const first = await request('refine',{prompt:'台灯',stage:'plan',refinement},cookie)
  assert.deepEqual(first.body,{refinement:{summary:'需求摘要'}})
  assert.deepEqual(calls,[{stage:'refine',refinement:undefined}])
  const second = await request('plan',{prompt:'台灯',stage:'refine',refinement},cookie)
  assert.deepEqual(second.body,{plan:{title:'台灯'}})
  assert.deepEqual(calls[1],{stage:'plan',refinement})
})

test('注册、会话、生成、登出和再次登录；登出撤销原会话，密码不返回客户端',async t=>{
  const {request,prompts} = fixture(t)
  const registered = await request('register',user)
  assert.equal(registered.status,200)
  const {cookie,header,body} = registered
  assert.match(header,/HttpOnly/)
  assert.match(header,/SameSite=Strict/)
  assert.deepEqual(Object.keys(body.user).sort(),['id','username'])
  assert.equal(body.user.username,user.username)
  assert.deepEqual((await request('session',{},cookie)).body,body)
  const payload = {prompt:'一盏可调光的台灯', accountId:body.user.id}
  assert.equal((await request('plan',payload,cookie)).status,200)
  const logout = await request('logout',{},cookie)
  assert.match(logout.header,/Max-Age=0/)
  assert.equal((await request('session',{},cookie)).body.user,null)
  assert.equal((await request('plan',payload,cookie)).status,401)
  assert.deepEqual(prompts,[payload.prompt])
  assert.equal((await request('register',user)).status,409)
  assert.equal((await request('login',{...user,password:'not-correct'})).status,401)
  const login = await request('login',{...user,username:user.username.toLowerCase()})
  assert.equal(login.status,200)
  assert.deepEqual(login.body,body)
  assert.notEqual(login.cookie,cookie)
  const next = await request('register',{...user,username:'另一个账号'},login.cookie)
  assert.notEqual(next.body.user.id,body.user.id)
  assert.equal((await request('session',{},login.cookie)).body.user,null)
})

test('跨站请求和无效注册被拒绝；会话过期后不能再生成',async t=>{
  const {request,keyReads} = fixture(t)
  for (const action of ['session','register','login','logout','refine','plan']) {
    assert.equal((await request(action,user,'',{origin:'https://other.example'})).status,403)
  }
  assert.equal((await request('register',{...user,password:'short'})).status,400)
  assert.equal((await request('register',{...user,username:'  '})).status,400)
  const {cookie} = await request('register',user)
  const later = Date.now()+8*86400000
  t.mock.method(Date,'now',()=>later)
  assert.equal((await request('plan',{prompt:'台灯'},cookie)).status,401)
  assert.equal(keyReads(),0)
})

test('在另一标签页退出后，不再下发正在生成的方案',async t=>{
  const started = Promise.withResolvers()
  const finished = Promise.withResolvers()
  const {request} = fixture(t,()=>{
    started.resolve()
    return finished.promise
  })
  const {cookie} = await request('register',user)
  const pending = request('plan',{prompt:'台灯'},cookie)
  await started.promise
  await request('logout',{},cookie)
  finished.resolve({title:'台灯'})
  const result = await pending
  assert.equal(result.status,401)
  assert.equal(result.body.plan,undefined)
})

test('本地历史按账号隔离，不读取或覆盖原匿名历史',t=>{
  const history = new Map([['blueprint.plans.v1','[]']])
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>history.get(key),setItem:(key,value)=>history.set(key,value)
  }})
  t.after(()=>{
    if (old) Object.defineProperty(globalThis,'localStorage',old)
    else delete globalThis.localStorage
  })
  const plans = [{prompt:'台灯',plan:{title:'台灯',parts:[],wiring:[]}}]
  assert.equal(savePlans(undefined,plans),false)
  assert.equal(savePlans('first',plans),true)
  assert.deepEqual(loadPlans('first'),plans)
  assert.deepEqual(loadPlans('second'),[])
  assert.deepEqual(loadPlans(),[])
  assert.equal(history.get('blueprint.plans.v1'),'[]')
})

test('聊天参考图与版本列表按账号隔离；对话不生图，确认请求才新增图片',async t=>{
  const inputs=[],draws=[]
  const covers=createCovers({filename:':memory:',render:async(prompt,{reference})=>{
    draws.push(reference)
    return Buffer.from('render-'+draws.length)
  }})
  t.after(()=>covers.close())
  const {request}=fixture(t,opts=>{
    inputs.push(opts.reference)
    return {kind:'image',reply:'确认后修改',imageEdit:'外壳改为深蓝色'}
  },covers)
  const one=await request('register',user)
  const other=await request('register',{...user,username:'另一个用户'})
  const root='original-image',url='/api/cover?id='+root
  const list=cookie=>request(url+'&versions=1',{},cookie,{},'GET')
  const plan={title:'阅读灯',summary:'浅色灯罩'}
  const accountId=one.body.user.id
  await request(url,{plan,accountId},one.cookie)
  await new Promise(r=>setImmediate(r))
  const first=await request(url,{},one.cookie,{},'GET')
  const base={id:root,source:first.source}
  const message={accountId,prompt:'修改预览图',cover:base}
  assert.equal((await request('chat',{...message,accountId:other.body.user.id},other.cookie)).status,409)
  assert.equal((await request('chat',{...message,cover:{...base,source:'wrong'}},one.cookie)).status,409)
  assert.equal(inputs.length,0)
  const change=await request('chat',message,one.cookie)
  assert.equal(change.body.kind,'image')
  assert.deepEqual(Buffer.from(inputs[0]),first.body)
  assert.equal(draws.length,1)
  assert.deepEqual((await list(other.cookie)).body.versions,[])
  assert.equal((await list('')).status,401)
  const approved={accountId,plan,imageEdit:{base,instruction:change.body.imageEdit}}
  await request(url+'-v1',approved,one.cookie)
  await new Promise(r=>setImmediate(r))
  assert.equal(draws.length,2)
  assert.deepEqual(Buffer.from(draws[1]),first.body)
  assert.deepEqual((await list(one.cookie)).body.versions,[{id:root,revision:0},{id:root+'-v1',revision:1}])
  assert.equal(draws.length,2)
})
