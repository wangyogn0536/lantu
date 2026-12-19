import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {parseEnv} from 'node:util'
import {createAccounts} from './server/accounts.mjs'
import {createApi} from './server/api.mjs'
import {createCovers} from './server/covers.mjs'
import {createPartCatalog} from './server/partCatalog.mjs'
import {createProjects} from './server/projects.mjs'
import {createTaobaoSearch} from './server/taobao.mjs'
import {lanNetwork} from './server/lan.mjs'

async function loadLocalEnv() {
  // Prefer backend/.env.local, then keep compatibility with the old root file.
  const files=[new URL('./.env.local',import.meta.url),new URL('../.env.local',import.meta.url)]
  for (const file of files) {
    try {
      const values=parseEnv(await readFile(file,'utf8'))
      for (const [key,value] of Object.entries(values)) if (!process.env[key]) process.env[key]=value
      return
    } catch { /* The other location may contain the local configuration. */ }
  }
}

await loadLocalEnv()

const port=Number(process.env.PORT || 5174)
const host=process.env.HOST || '127.0.0.1'
const lan=process.env.BLUEPRINT_LAN_MODE==='true' ? lanNetwork() : null
const accounts=createAccounts()
const covers=createCovers()
const projects=createProjects()
const searchTaobao=createTaobaoSearch(process.env)
const catalog=createPartCatalog({search:searchTaobao || undefined})
const allowedOrigins=(process.env.BLUEPRINT_FRONTEND_ORIGIN || 'http://127.0.0.1:5173,http://localhost:5173').split(',').map(origin=>origin.trim()).filter(Boolean)
const api=createApi(undefined,undefined,lan?.host,accounts,covers,projects,searchTaobao,catalog,{allowedOrigins})

const server=createServer((req,res)=>api(req,res,()=>{
  res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  res.end(JSON.stringify({error:'接口不存在。'}))
}))

function close() {
  api.close?.()
  accounts.close?.()
  covers.close?.()
  server.close(()=>process.exit(0))
}
process.once('SIGINT',close)
process.once('SIGTERM',close)
server.listen(port,host,()=>console.log(`蓝图后端已启动：http://${host}:${port}`))
