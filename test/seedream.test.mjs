import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {createCovers} from '../backend/server/covers.mjs'
import {generateImage,productPrompt,structurePrompt} from '../backend/server/seedream.mjs'

const project={
  prompt:'一台桌面打印机',accountId:'private-account',
  plan:{title:'小型 3D 打印机',summary:'开放铝型材框架',features:['移动热床'],
    structure:['左侧出线'],appearance:{tags:['橙色打印头']},
    parts:[{name:'丝杆',model:'T8',quantity:2,unitPrice:100}],sourcing:['private-source']},
  answers:[{question:'挤出机安装？',answer:'轻量化直驱'},{question:'控制方式？',answer:null}]
}
const jpeg=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(128),Buffer.from([255,217])])

test('效果图只取当前方案，原始输入、问答、物料和采购数据不进入提示词',()=>{
  const prompt=productPrompt(project)
  for (const keyword of ['小型 3D 打印机','开放铝型材框架','左侧出线','橙色打印头','移动热床']) {
    assert.ok(prompt.includes(keyword))
  }
  assert.doesNotMatch(prompt,/一台桌面打印机|轻量化直驱|丝杆|控制方式|private-|unitPrice|null/)
  assert.equal(prompt,productPrompt({plan:{...project.plan,parts:undefined}}))
  assert.match(productPrompt({plan:{title:'桌面湿度计',summary:'木纹方壳'}}),/木纹方壳/)
  assert.throws(()=>productPrompt({prompt:'任意内容'}),{status:400})
})

test('仅向方舟官方接口请求一张 Seedream 5.0 Flash 图片，返回 JPEG 而非临时链接',async()=>{
  let calls=0
  const output=await generateImage('一台打印机',{
    getKey:async name=>{assert.equal(name,'ARK_API_KEY');return 'mock-key'},
    request:async(url,options)=>{
      calls++
      assert.equal(url,'https://ark.cn-beijing.volces.com/api/v3/images/generations')
      assert.equal(options.headers.Authorization,'Bearer mock-key')
      assert.equal(options.redirect,'error')
      assert.deepEqual(JSON.parse(options.body),{
        model:'doubao-seedream-5-0-flash-260915',prompt:'一台打印机',size:'1792x1024',
        response_format:'b64_json',output_format:'jpeg',watermark:true
      })
      return Response.json({data:[{b64_json:jpeg.toString('base64')}]})
    }
  })
  assert.equal(calls,1)
  assert.deepEqual(output,jpeg)
})

test('上游限额和无效图片不会透传原文、密钥、临时网址或被自动重试',async()=>{
  const getKey=async()=>'mock-key'
  let calls=0
  await assert.rejects(generateImage('台灯',{getKey:async()=>'',request:()=>assert.fail()}),{status:503})
  for(const [status,payload,pattern] of [
    [429,{error:{code:'SetLimitExceeded',message:'mock-key'}},/用量上限/],
    [401,{error:{message:'mock-key'}},/密钥验证失败/],
    [200,{data:[{url:'https://private.example/mock-key'}]},/未收到有效/],
    [200,{data:[{b64_json:'not-an-image'}]},/未收到有效/],
    [200,{data:[{error:{code:'QuotaExceeded'}}]},/试用额度/]
  ]) {
    await assert.rejects(generateImage('台灯',{getKey,request:async()=>{
      calls++
      return Response.json(payload,{status})
    }}),e=>pattern.test(e.message) && !e.message.includes('mock-key'))
  }
  assert.equal(calls,5)
})

test('同项目并发和再次打开只生成一次，按账号隔离，失败时可手动重试',async t=>{
  let calls=0
  const covers=createCovers({filename:':memory:',render:async()=>{
    if (++calls===1) throw new Error('private failure')
    return jpeg
  }})
  t.after(()=>covers.close())
  assert.equal(covers.start('a','1',project),'pending')
  assert.equal(covers.start('a','1',project),'pending')
  await tick()
  assert.equal(calls,1)
  const failed=covers.lookup('a','1')
  assert.equal(failed.status,'failed')
  assert.ok(!failed.error.includes('private'))
  assert.equal(covers.start('a','1',project),'pending')
  await tick()
  assert.deepEqual(Buffer.from(covers.lookup('a','1').jpeg),jpeg)
  assert.equal(covers.start('a','1',project),'ready')
  assert.deepEqual(covers.lookup('b','1'),{status:'idle'})
  assert.equal(calls,2)
})

test('爆炸图、内部透视以同一份持久化概览 JPEG 为唯一参考，不采用浏览器提交的 URL 或换一份文生图',async t=>{
  const requests=[]
  const covers=createCovers({filename:':memory:',render:(prompt,options)=>generateImage(prompt,{
    ...options,getKey:async()=>'test-only',request:async(url,req)=>{
      const body=JSON.parse(req.body)
      requests.push(body)
      const image=Buffer.from(jpeg)
      image[4]=requests.length
      return Response.json({data:[{b64_json:image.toString('base64')}]})
    }
  })})
  t.after(()=>covers.close())
  covers.start('owner','printer',project)
  await tick()
  const original=covers.lookup('owner','printer')
  assert.match(original.source,/^[0-9a-f]{64}$/)
  assert.equal(requests[0].image,undefined)
  const views=[['exploded',/爆炸拆解图/],['cutaway',/内部透视剖视图/]]
  for(const [i,[view,pattern]] of views.entries()){
    const read=()=>covers.lookup('owner','printer',view,original.source)
    const start=()=>covers.start('owner','printer',{...project,image:'https://not-used.example'},view,original.source)
    assert.equal(read().status,'idle')
    assert.equal(start(),'pending')
    assert.equal(start(),'pending')
    await tick()
    assert.equal(read().status,'ready')
    assert.equal(start(),'ready')
    assert.equal(read().jpeg[4],i+2)
    assert.equal(requests[i+1].image,'data:image/jpeg;base64,'+Buffer.from(original.jpeg).toString('base64'))
    assert.match(requests[i+1].prompt,pattern)
    assert.match(requests[i+1].prompt,/左侧出线/)
    assert.doesNotMatch(requests[i+1].prompt,/丝杆|T8|轻量化直驱/)
    assert.doesNotMatch(requests[i+1].prompt,/not-used.example|private-account|不要拼图/)
  }
  assert.equal(requests.length,3)
  assert.deepEqual(covers.lookup('owner','printer'),original)
  assert.throws(()=>structurePrompt('unrecognized',project),{status:400})
})

test('无图、来源不一致或账号不符时拒绝生成；结构图失败不影响概览和其他视图',async t=>{
  let calls=0
  const covers=createCovers({filename:':memory:',render:async(prompt,{reference})=>{
    calls++
    if (reference && calls===2) throw new Error('internal details')
    return jpeg
  }})
  t.after(()=>covers.close())
  const start=(owner,id,source)=>covers.start(owner,id,project,'exploded',source)
  assert.throws(()=>start('a','p','abc'),{status:409})
  covers.start('a','p',project)
  await tick()
  const {source}=covers.lookup('a','p')
  assert.throws(()=>start('b','p',source),{status:409})
  assert.throws(()=>start('a','other',source),{status:409})
  assert.throws(()=>start('a','p','0'.repeat(64)),{status:409})
  assert.equal(calls,1)
  start('a','p',source)
  await tick()
  const failed=covers.lookup('a','p','exploded',source)
  assert.equal(failed.status,'failed')
  assert.doesNotMatch(failed.error,/internal details/)
  assert.equal(covers.lookup('a','p').status,'ready')
  assert.equal(covers.lookup('a','p','cutaway',source).status,'idle')
  assert.equal(calls,2)
  start('a','p',source)
  await tick()
  assert.equal(covers.lookup('a','p','exploded',source).status,'ready')
})

test('连续改图只用本账号同项目指定的旧图；保留初版和中间版，失败只手动重试',async t=>{
  const requests=[]
  const covers=createCovers({filename:':memory:',render:(prompt,options)=>generateImage(prompt,{
    ...options,getKey:async()=>'test-key',request:async(_,req)=>{
      requests.push(JSON.parse(req.body))
      if (requests.length===3) return Response.json({error:{code:'failed'}},{status:500})
      const image=Buffer.from(jpeg)
      image[4]=requests.length
      return Response.json({data:[{b64_json:image.toString('base64')}]})
    }
  })})
  t.after(()=>covers.close())
  const start=(target,id,source,owner='me')=>covers.start(owner,target,{...project,
    imageEdit:{instruction:'外壳改为哑光黑色',base:{id,source}},image:'https://not-used.example'})
  covers.start('me','project-1',project)
  await tick()
  const original=covers.lookup('me','project-1')
  const next=()=>start('project-1-v1','project-1',original.source)
  assert.throws(()=>start('project-1-v1','project-1',original.source,'other'),{status:409})
  assert.throws(()=>start('project-2-v1','project-1',original.source),{status:409})
  assert.throws(()=>start('project-1-v1','project-1','0'.repeat(64)),{status:409})
  assert.equal(requests.length,1)
  assert.equal(next(),'pending')
  assert.equal(next(),'pending')
  await tick()
  assert.equal(next(),'ready')
  assert.equal(requests.length,2)
  assert.match(requests[1].prompt,/外壳改为哑光黑色/)
  assert.equal(requests[1].image,'data:image/jpeg;base64,'+Buffer.from(original.jpeg).toString('base64'))
  const second=covers.lookup('me','project-1-v1')
  const again=()=>start('project-1-v2','project-1-v1',second.source)
  again()
  await tick()
  assert.equal(covers.lookup('me','project-1-v2').status,'failed')
  assert.deepEqual(covers.versions('me','project-1').map(v=>v.revision),[0,1])
  again()
  await tick()
  assert.equal(requests[3].image,'data:image/jpeg;base64,'+Buffer.from(second.jpeg).toString('base64'))
  assert.deepEqual(covers.versions('me','project-1').map(v=>v.revision),[0,1,2])
  assert.deepEqual(covers.versions('other','project-1'),[])
  assert.deepEqual(covers.lookup('me','project-1'),original)
  assert.deepEqual(covers.lookup('me','project-1-v1'),second)
})

test('同项目超过 20 张图片时按项目而不是按修订清理，保留第一版',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const covers=createCovers({filename:':memory:',render:async()=>jpeg})
  t.after(()=>covers.close())
  for(let n=0;n<=21;n++){
    covers.start('user',n?'first-project-v'+n:'first-project',project)
    await tick()
    now+=61000
  }
  assert.equal(covers.versions('user','first-project').length,22)
  assert.equal(covers.lookup('user','first-project').status,'ready')
  for(let n=1;n<=20;n++){
    covers.start('user','different-project-'+n,project)
    await tick()
    now+=61000
  }
  assert.deepEqual(covers.versions('user','first-project'),[])
  assert.equal(covers.lookup('user','different-project-1').status,'ready')
})
