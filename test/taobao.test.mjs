import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {taobaoProduct,snapshotDate} from '../shared/taobao.js'
import catalog from '../shared/taobaoCatalog.json' with {type:'json'}
import {cost,searchTaobao} from '../frontend/src/plan.js'
import {createTaobaoSearch} from '../backend/server/taobao.mjs'

test('展示样本保留同一商品的图、标价、店铺和收录页，离线图完整',()=>{
  assert.match(snapshotDate,/^\d{4}-\d{2}-\d{2}$/)
  assert.ok(Object.keys(catalog.products).length>0)
  for (const [id,item] of Object.entries(catalog.products)) {
    assert.ok(item.shop && item.title && Number.isFinite(item.price) && item.price>0,id)
    assert.ok(item.image.startsWith('/taobao/'+id+'.'))
    assert.equal(new URL(item.originalImage).origin,'https://img.alicdn.com')
    assert.equal(new URL(item.source).protocol,'https:')
    const bytes=readFileSync(new URL('../frontend/public'+item.image,import.meta.url))
    assert.ok(bytes.length>1000 && (bytes[0]===255 || bytes[0]===137 || bytes.toString('ascii',8,12)==='WEBP'),id)
  }
})

test('按主型号和封装找参考商品，区分裸片、模块、不同电压和尺寸',()=>{
  for (const [name,model,id] of [
    ['主控模组','ESP32-C3-MINI-1-N4','esp32-c3-mini-1'],
    ['开发板','ESP32-C3 SuperMini','esp32-c3-supermini'],
    ['触摸芯片','TTP223-BA6','ttp223'],
    ['触摸按键模块','TTP223','ttp223-module'],
    ['主控MCU','STM32G030F6P6 TSSOP-20','stm32g030f6p6'],
    ['显示模块','1.3英寸 128x64 I2C/SPI单色OLED','oled-13'],
    ['显示模块','0.96寸 OLED SSD1306','oled-096'],
    ['温湿度传感器','SHT31-DIS','sht3x'],
    ['滤波电容','10 µF 16 V 0805','capacitor-0805'],
    ['功率电感','22μH 1A 屏蔽电感','inductor-22uh'],
    ['USB-C CC 下拉电阻','5.1kΩ 1% 0603','resistor-0603'],
    ['保险丝','PPTC 1A 6V 0805','pptc-1a'],
    ['保险丝','PPTC 500mA 6V','pptc-500ma']
  ]) assert.equal(taobaoProduct({name,model}),catalog.products[id],model)
  for(const [name,model] of [
    ['灯罩'],['主控模组','ESP32-C3-MINI-1-N4X'],['开发板','STM32G030F6P6'],
    ['主控','ESP32-S3-WROOM-1-N16R8'],['外壳','ESP32-C3 SuperMini'],
    ['显示屏','1.54寸 OLED'],['电源适配器','USB 15V 2A'],['贴片电阻','5.1K 0805'],
    ['自恢复保险丝','PPTC 0.1A 6V 0805'],['温湿度传感器','DHT110'],['舵机支架','SG90']
  ]) assert.equal(taobaoProduct({name,model}),null,name)
})

test('淘宝整包标价不参与单台预算，也不为缺价旧方案虚构单价',()=>{
  const part=Object.freeze({name:'LED 驱动',model:'PT4115',quantity:2,unitPrice:2})
  const listing=taobaoProduct(part)
  assert.equal(listing.info,'10 只装')
  assert.equal(listing.price,2.5)
  assert.equal(cost([part]).amount,'¥4.00')
  assert.equal(cost([{name:'主控'}]).amount,'待确认')
  assert.equal(cost([{...part,unitPrice:null}]).amount,'待询价')
})

const env={TAOBAO_APP_KEY:'key',TAOBAO_APP_SECRET:'not-for-client',TAOBAO_ADZONE_ID:'12345678'}
test('直查只提交搜索词，未配置不联网，非法输入、上游失败不泄露凭据',async t=>{
  assert.equal(createTaobaoSearch({},assert.fail),null)
  const search=createTaobaoSearch(env,async()=>Response.json({error_response:{msg:env.TAOBAO_APP_SECRET}}))
  await assert.rejects(search(' '),{status:400})
  await assert.rejects(search('x'.repeat(101)),{status:400})
  await assert.rejects(search('DHT11'),e=>e.status===502&&!e.message.includes(env.TAOBAO_APP_SECRET))
  const original=globalThis.fetch
  t.after(()=>{globalThis.fetch=original})
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/api/taobao/search')
    assert.deepEqual(JSON.parse(options.body),{query:'温度模块 DHT11'})
    return Response.json({items:[]})
  }
  assert.deepEqual(await searchTaobao({name:'温度模块',model:'DHT11',reason:'不上传',quantity:3,unitPrice:0.2}),[])
})

test('淘宝联盟只取同一条淘宝结果的销售价和商品图，过滤非商品域名、错平台和失效价格',async()=>{
  const info={title:'温湿度模块',shop_title:'电子店',pict_url:'//img.alicdn.com/bao/uploaded/i1/test.jpg',user_type:0}
  const item={item_basic_info:info,price_promotion_info:{zk_final_price:'4.20',reserve_price:'10.5'},
    publish_info:{click_url:'//item.taobao.com/item.htm?id=123456789&other=tracking'}}
  const search=createTaobaoSearch(env,async(url,{body})=>{
    assert.equal(url,'https://eco.taobao.com/router/rest')
    assert.equal(body.get('q'),'传感器 DHT11')
    assert.equal(body.get('timestamp'),'2026-01-02 02:00:00')
    assert.equal(body.get('method'),'taobao.tbk.dg.material.optional.upgrade')
    assert.match(body.get('sign'),/^[A-F0-9]{32}$/)
    assert(!body.toString().includes(env.TAOBAO_APP_SECRET))
    return Response.json({tbk_dg_material_optional_upgrade_response:{result_list:{map_data:[
      item,{...item,item_basic_info:{...info,user_type:1}},
      {...item,item_basic_info:{...info,pict_url:'//img.alicdn.com.example.com/item.jpg'}},
      {...item,price_promotion_info:{zk_final_price:'0'}},
      {...item,publish_info:{click_url:'https://example.org/item.htm?id=123'}}
    ]}}})
  },()=>Date.parse('2026-01-01T18:00:00Z'))
  const items=await search('传感器 DHT11')
  assert.equal(items.length,2)
  assert.deepEqual(items[0],{title:'温湿度模块',shop:'电子店',image:'https://img.alicdn.com/bao/uploaded/i1/test.jpg',
    price:4.2,url:'https://item.taobao.com/item.htm?id=123456789'})
  assert.equal(items[1].url,undefined)
})
