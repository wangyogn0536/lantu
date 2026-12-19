import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {EventEmitter} from 'node:events'
import {lanNetwork} from '../server/lan.mjs'
import {createApi} from '../server/api.mjs'

const ip = '192.168.5.42'
const lan = lanNetwork({
  utun0:[{family:'IPv4',address:'10.1.1.3',cidr:'10.1.1.3/24'}],
  en1:[{family:'IPv4',address:ip,cidr:ip+'/24'}]
}, '')
const host = ip + ':5173'

async function simulate({client='192.168.5.86',target=host,origin='http://'+target,local=false,signedIn=true}={}) {
  let calls=0
  const req=Readable.from([Buffer.from('{"prompt":"台灯"}')])
  req.url='/api/plan'
  req.method='POST'
  req.socket={remoteAddress:client,localPort:5173}
  req.headers={host:target,origin,'content-type':'application/json'}
  const res=new EventEmitter()
  res.writeHead=status=>{res.status=status}
  res.end=()=>{}
  const accounts={current:()=>signedIn?{id:'lan-test'}:null}
  const api=createApi(async()=>{calls++;return {title:'台灯'}},async()=>'test',local?null:lan.host,accounts)
  let response
  const next=()=>{response=api(req,res,()=>assert.fail())}
  if(local) next()
  else lan.guard(req,res,next)
  await response
  return [res.status,calls]
}

test('局域网仅选择私网地址，网段按实际掩码判定',()=>{
  assert.equal(lan.host,ip)
  assert.throws(()=>lanNetwork({en1:[{family:'IPv4',address:'203.0.113.5',cidr:'203.0.113.5/24'}]},''))
  const short=lanNetwork({en1:[{family:'IPv4',address:ip,cidr:ip+'/26'}]},ip)
  let accepted=false
  short.guard({socket:{remoteAddress:'192.168.5.43',localPort:5173},headers:{host}},null,()=>{accepted=true})
  assert.ok(accepted)
  short.guard({socket:{remoteAddress:'192.168.5.100',localPort:5173},headers:{host}},
    {writeHead:status=>assert.equal(status,403),end(){}},()=>assert.fail())
})

test('同网设备登录后可生成，其他网段、伪造主机和跨站来源均在调用模型前被拒绝',async()=>{
  assert.deepEqual(await simulate(),[200,1])
  assert.deepEqual(await simulate({signedIn:false}),[401,0])
  for(const args of [{client:'192.168.6.5'},{client:'203.0.113.5'},{target:'localhost:5173'},
    {target:ip+':4173'},{target:'site.example:5173'},{origin:'http://elsewhere.example'}]) {
    assert.deepEqual(await simulate(args),[403,0])
  }
})

test('本机开发模式仍只接受本机地址',async()=>{
  assert.deepEqual(await simulate({local:true,target:'127.0.0.1:5173'}),[200,1])
  assert.deepEqual(await simulate({local:true}),[403,0])
})
