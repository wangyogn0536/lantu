import test from 'node:test'
import assert from 'node:assert/strict'
import {partName,partNumber,placeCallouts} from '../frontend/src/mech/callouts.js'
import {initialLayout} from '../shared/mech/model.js'
import {normalizeAppearance} from '../shared/preview.js'

test('中文标注和装配树同名，同名部件用稳定序号区分，英文型号保留并补充中文',()=>{
  assert.equal(partName({name:'左侧升降电机',category:'执行器'}),'左侧升降电机')
  assert.equal(partName({name:'NEMA 17',category:'执行器'}),'步进电机 · NEMA 17')
  assert.equal(partName({name:'ZX99',category:'传感器'}),'传感器 · ZX99')
  assert.deepEqual([0,1,18,101].map(partNumber),['01','02','19','102'])
})

test('新造型的中文名与屏幕显示内容分开保存，旧造型使用原有名称',()=>{
  const box=['box',[0,20,0],[50,40,20],'#5588ff',[0,0,0]]
  const named=normalizeAppearance({objects:[
    [...box,'','前盖'],['screen',...box.slice(1),'12:30','时间显示屏'],[...box,'','后盖']
  ]})
  assert.deepEqual(named.objects[1].slice(5),['12:30','时间显示屏'])
  const plan={title:'闹钟',parts:[{name:'时间显示屏'},{name:'后盖'},{name:'前盖'}]}
  const nodes=initialLayout(plan,named)
  assert.deepEqual(nodes.map(n=>[n.name,n.bom]),[['前盖',2],['时间显示屏',0],['后盖',1]])
  assert.equal(initialLayout({...plan,parts:[]},normalizeAppearance({objects:[box]}))[0].name,'结构件 1')
})

test('挤在一起的同屏部件也按左右分栏避开工具栏；手机及桌面所有部件均可查看',()=>{
  for(const [width,height] of [[750,800],[480,640],[390,540],[320,448]]){
    const points=Array.from({length:160},(_,index)=>({id:'p'+index,index,x:width*.62,y:height*.52}))
    const input={points,width,height}
    const {pages}=placeCallouts(input)
    const all=new Set()
    for(let i=0;i<pages;i++){
      const {labels}=placeCallouts(input,i)
      const last=[-100,-100]
      for(const node of labels){
        assert.ok(!all.has(node.id))
        all.add(node.id)
        const side=node.left?0:1
        assert.ok(node.labelY >= (side===0?175:110))
        assert.ok(node.labelY <= height-88)
        assert.ok(node.labelY-last[side] >= (node.compact?22:27))
        assert.ok(node.left?node.labelX-node.maxWidth>=0:node.labelX+node.maxWidth<=width)
        last[side]=node.labelY
      }
    }
    assert.equal(all.size,160)
    assert.equal(placeCallouts(input,0,'p159').page,pages-1)
    assert.equal(placeCallouts({...input,points:points.slice(0,6)},pages-1).page,0)
  }
})
