import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import init from 'replicad-opencascadejs'
import {setOC,importSTEP} from 'replicad'
import {Box3} from 'three'
import {exportSolid} from '../frontend/src/mech/solid.js'
import {partMesh} from '../frontend/src/mech/geometry.js'
import {initialLayout,explode,applyLayout,moveParts,validLayout,childrenOf} from '../shared/mech/model.js'
import {projectAppearance} from '../shared/preview.js'
import {generate} from '../backend/server/generate.mjs'

const plan={title:'迷你 3D 打印机',summary:'打印 120×120×120 mm 小件',structure:['开放机架'],
  parts:['电机','电机','主板','显示屏','热床','型材','光轴','电源'].map(name=>({name,quantity:1}))}
const layout=initialLayout(plan,projectAppearance({plan,prompt:'打印机'}))
const simple={title:'台灯',summary:'落地灯',structure:['侧面开孔'],parts:[{name:'旋钮'},{name:'底座'}]}
const small=initialLayout(simple,projectAppearance({plan:simple,prompt:'阅读灯'}))

test('新旧方案按物料行和几何标识建立可追溯部件，稳定、无循环，重名不合并',()=>{
  for(const [p,nodes] of [[plan,layout],[simple,small]]){
    assert.ok(validLayout(nodes))
    assert.deepEqual(nodes.filter(n=>n.bom>=0).map(n=>n.bom).sort((a,b)=>a-b),p.parts.map((_,i)=>i))
    assert.equal(new Set(nodes.map(n=>n.id)).size,nodes.length)
    assert.ok(childrenOf(nodes,nodes[0].id).size>1)
    assert.equal(validLayout(nodes.map((n,i)=>i===0?{...n,parent:nodes[1].id}:n)),false)
  }
  assert.equal(layout.find(n=>n.name==='打印头').parent,layout.find(n=>n.name==='打印头横梁').id)
})

test('爆炸图 100% 零件包络互不相交，缩放分解程度不改装配原坐标',()=>{
  const original=structuredClone(layout)
  const changed=explode(layout,1)
  const halfway=explode(layout,.5)
  for(const [i,a] of changed.entries()){
    for(const b of changed.slice(i+1)){
      const distance=Math.hypot(...a.position.map((v,k)=>v-b.position[k]))
      assert.ok(distance>=(Math.hypot(...a.size)+Math.hypot(...b.size))/2)
    }
    assert.equal(halfway[i].position[0],layout[i].position[0]+(a.position[0]-layout[i].position[0])*.5)
  }
  assert.deepEqual(explode(layout,0),original)
  assert.deepEqual(layout,original)
})

test('多选只移动指定对象，布局拒绝循环、越界、重复和缺项',()=>{
  const moved=moveParts(layout,layout.slice(0,2).map(n=>n.id),[5,-3,1])
  assert.equal(moved[0].position[0],layout[0].position[0]+5)
  assert.equal(moved[1].position[2],layout[1].position[2]+1)
  assert.deepEqual(moved.slice(2),layout.slice(2))
  const nodes=small.slice(0,2)
  const a=[0,-1,'box',[15,12,0],[18,10,25],[0,0,0]]
  const b=[1,0,'cylinder',[0,10,5],[10,20,10],[0,90,0]]
  const updated=applyLayout(nodes,[b,a])
  assert.equal(updated[1].parent,updated[0].id)
  for(const rows of [[a],[a,a],[[0,1,...a.slice(2)],b],[a,[1,99,...b.slice(2)]],[a,[1,0,'unknown',...b.slice(3)]],[a,[1,0,'box',[NaN,1,2],b[4],b[5]]]])assert.equal(applyLayout(nodes,rows),null)
})

test('AI 重建仅采用指定参考图与受限坐标结果，不采用客户端图片地址',async()=>{
  const nodes=small.slice(0,2)
  const rows=nodes.map((n,i)=>[i,i-1,n.shape,n.position,n.size,n.rotation])
  const req=async data=>generate('重建',{stage:'layout',reference:Buffer.from('only-cover'),context:{nodes,image:'untrusted',summary:'台灯'},
    key:'test-key',request:async(url,opts)=>{
      const input=JSON.parse(opts.body).messages[1].content
      assert.equal(input[1].image_url.url,'data:image/jpeg;base64,'+Buffer.from('only-cover').toString('base64'))
      assert.ok(!input[0].text.includes('untrusted'))
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({layout:data})}}]})
    }})
  assert.deepEqual((await req(rows)).layout,rows)
  await assert.rejects(req([]),{status:502})
})

test('OpenCascade 实体按毫米写 STEP 并重开；与旋转后的 Three.js 包络一致，可导出二进制 STL',async()=>{
  setOC(await init({wasmBinary:readFileSync(new URL(import.meta.resolve('replicad-opencascadejs/wasm'))),print:()=>{},printErr:()=>{}}))
  const nodes=['box','cylinder','sphere','tube'].map((shape,i)=>({...layout[0],shape,name:'Part-'+i,
    position:[i*55,12,5],size:shape==='sphere'?[10,10,10]:[10,20,10],rotation:[90,0,0],color:'#2880ed'}))
  const step=exportSolid(nodes,'step')
  assert.match(await step.text(),/^ISO-10303-21;/)
  const back=await importSTEP(step)
  const box=new Box3()
  for(const n of nodes)box.expandByObject(partMesh(n))
  const cadBounds=back.boundingBox.bounds.flat()
  const expected=[...box.min.toArray(),...box.max.toArray()]
  for(const [i,v] of cadBounds.entries())assert.ok(Math.abs(v-expected[i])<.01)
  const stl=Buffer.from(await exportSolid(nodes,'stl').arrayBuffer())
  assert.equal(stl.length,84+stl.readUInt32LE(80)*50)
  back.delete()
})
