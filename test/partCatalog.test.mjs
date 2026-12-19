import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createPartCatalog} from '../backend/server/partCatalog.mjs'
import {bestListing,parseListings,partSpec,productPhoto,publicSearch} from '../backend/server/productSearch.mjs'

const pir=Object.freeze({name:'人体红外感应模块',model:'HC-SR501 PIR 模块（3–5V，可调延时）',reason:'不上传',quantity:3,unitPrice:21})
const led={name:'灯罩',model:'定制外壳'}
const listing={title:'HC-SR501 人体红外感应模块',shop:'测试电子',price:2.95,
  image:'https://img.alicdn.com/bao/uploaded/i1/photo.jpg',source:'https://tao.hooos.com/goods_test.html'}
const jpeg=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(512),Buffer.from([255,217])])
const photo=async()=>({type:'image/jpeg',bytes:jpeg})

test('缺件检索仅使用公开规格，避免近似型号、电池和电池座、封装与电压混淆',()=>{
  assert.equal(partSpec(pir).query,'HC-SR501')
  for (const model of ['A4988','74HC595','1N4148','MAX30102']) {
    assert.equal(partSpec({name:'元器件',model}).query,model)
  }
  assert.equal(partSpec({name:'红外避障模块',model:'待确认'}).query,'红外避障模块')
  assert.equal(partSpec(led),null)
  assert.equal(partSpec({name:'传感器',model:'https://example.org/?token=123'}),null)
  assert.equal(partSpec({name:'主控',model:'待核实'}),null)
  const select=(part,...titles)=>bestListing(partSpec(part),titles.map(title=>({...listing,title})))?.title
  assert.equal(select(pir,'HC-SR501B 模块','HC-SR501 支架','HC-SR501 模块'),'HC-SR501 模块')
  assert.equal(select({name:'纽扣电池',model:'CR2032 3V'},'CR2032 3V 电池座','CR2032 纽扣电池 3V'),'CR2032 纽扣电池 3V')
  assert.equal(select({name:'纽扣电池座',model:'CR2032'},'CR2032 电池'),undefined)
  assert.equal(select({name:'电容',model:'100nF 0603'},'100nF 0805 贴片电容','100nF 0603 贴片电容'),'100nF 0603 贴片电容')
  assert.equal(select({name:'喇叭',model:'8Ω 0.5W 直径20mm'},'20mm 4欧 0.5W 扬声器'),undefined)
  assert.equal(select({name:'电池',model:'CR2032 3V'},'CR2032 电池 6V'),undefined)
  assert.equal(select({name:'控制板',model:'STM32L031K6T6 最小系统板'},'STM32L031K6T6 原装芯片'),undefined)
})

test('公开收录页只取同一条淘宝商品的图、店铺和在售价，跳过券后价及天猫行',async()=>{
  const card='<li><a href="/goods_test.html"><i><img loading="lazy" src="'+listing.image+'" alt="商品"><u>测试</u></i><em><b>1.95</b><i>券后价</i><s>2.95</s></em><h4>'+listing.title+'</h4><p b><i>销量</i><i>'+listing.shop+'</i></p></a></li>'
  const html=card+card.replace('<p b>','<p m>')+card.replace('<s>2.95</s>','')+card.replace('img.alicdn.com','evil.invalid')
  assert.deepEqual(parseListings(html),[listing])
  const results=await publicSearch('HC-SR501 模块',async(url,options)=>{
    assert.equal(url,'https://tao.hooos.com/search?w=HC-SR501%20%E6%A8%A1%E5%9D%97')
    assert.equal(options.redirect,'error')
    return new Response('<html>'+html+'</html>')
  })
  assert.deepEqual(results,[listing])
})

test('图片仅从固定来源下载，拒绝站外重定向、过大图片和非图片内容',async()=>{
  const result=await productPhoto(listing.image,async(url,opts)=>{
    assert.equal(opts.redirect,'error')
    assert.equal(url,listing.image)
    return new Response(jpeg)
  })
  assert.deepEqual(result,await photo())
  for(const bad of ['http://127.0.0.1','https://img.alicdn.com.evil.test/bao/uploaded/a.jpg','https://img.alicdn.com/bao/uploaded/../../a.jpg']) {
    await assert.rejects(productPhoto(bad,assert.fail),/地址无效/)
  }
  await assert.rejects(productPhoto(listing.image,async()=>new Response('x'.repeat(300))),/非商品图片/)
  await assert.rejects(productPhoto(listing.image,async()=>new Response(Buffer.alloc(1500001))),/资源过大/)
})

test('内置件不搜索，重复行和并发方案只查一次；重开数据库可离线复用图片，不改动预算',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'blueprint-catalog-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const filename=join(folder,'goods.sqlite')
  const requests=[]
  const cache=createPartCatalog({filename,delay:0,search:async q=>{requests.push(q);return [listing]},photo,
    clock:()=>Date.parse('2026-12-18T20:34:00Z')})
  const alias={name:'红外模块',model:'hc-sr501'}
  const parts=[{name:'温湿度模块',model:'DHT11'},pir,alias,led]
  assert.deepEqual(cache.resolve(parts),[null,{status:'pending'},{status:'pending'},{status:'skipped'}])
  cache.resolve([pir])
  await cache.settled()
  const rows=cache.resolve(parts)
  assert.deepEqual(requests,['HC-SR501'])
  assert.equal(rows[1].status,'ready')
  assert.deepEqual(rows[1],rows[2])
  assert.equal(rows[1].product.price,2.95)
  assert.equal(rows[1].product.date,'2026-12-19')
  assert.equal(pir.unitPrice,21)
  cache.close()
  const reopened=createPartCatalog({filename,search:assert.fail,photo:assert.fail})
  assert.deepEqual(reopened.resolve([alias])[0],rows[1])
  const id=new URL(rows[1].product.image,'https://example.test').searchParams.get('id')
  assert.deepEqual(Buffer.from(reopened.image(id).image),jpeg)
  reopened.close()
})

test('无匹配、断网和坏图不入库，短时间不重复搜索，冷却后可恢复',async()=>{
  let now=0,requests=0
  const catalog=createPartCatalog({filename:':memory:',delay:0,clock:()=>now,
    search:async()=>{
      requests++
      if(requests===1) throw new Error('network')
      if(requests===2) return [{...listing,title:'HC-SR502'}]
      return [listing]
    },photo:async()=>{if(requests===3)throw new Error('bad photo');return photo()}
  })
  for(const [status,elapsed] of [['unavailable',61000],['missing',7*3600000],['unavailable',61000],['ready',0]]){
    assert.equal(catalog.resolve([pir])[0].status,'pending')
    await catalog.settled()
    assert.equal(catalog.resolve([pir])[0].status,status)
    now+=elapsed
  }
  assert.equal(requests,4)
  catalog.close()
})
