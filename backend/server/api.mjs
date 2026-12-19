import { generate, readKey, PlanError } from './generate.mjs'
import { createAccounts } from './accounts.mjs'
import { createProjects } from './projects.mjs'
import { randomUUID } from 'node:crypto'

function corsHeaders(res) {
  const origin=res.blueprintCorsOrigin
  return origin ? {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Vary':'Origin'} : {}
}

function reply(res, code, data, cookie) {
  const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...corsHeaders(res)}
  if (cookie) headers['Set-Cookie'] = cookie
  res.writeHead(code, headers)
  res.end(JSON.stringify(data))
}

async function readBody(req,limit=16000) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new PlanError(413,'请求内容过长。')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new PlanError(400,'无法读取请求，请刷新后重试。') }
}

const routes = new Set(['/api/cover','/api/layout','/api/refine','/api/plan','/api/chat','/api/chat/stop','/api/auth/session','/api/auth/login','/api/auth/register','/api/auth/logout','/api/projects','/api/taobao/search','/api/taobao/catalog','/api/taobao/image'])
const requireLogin = res=>reply(res,401,{code:'AUTH_REQUIRED',error:'请登录后再生成方案。'})

// Tests and embedders get an isolated in-memory library unless Vite injects
// the persistent local store explicitly.
export function createApi(run = generate, getKey = readKey, lanHost = null, accounts = createAccounts(), covers, projects = createProjects(':memory:'), searchTaobao, catalog, options = {}) {
  const allowedOrigins = new Set((options.allowedOrigins || []).filter(origin => typeof origin === 'string' && /^https?:\/\//.test(origin)))
  let active = null
  const handler = async function(req,res,next) {
    const path = req.url?.split('?')[0]
    const projectPath = path?.match(/^\/api\/projects(?:\/([a-zA-Z0-9-]{7,72})(?:\/(revisions|restore))?)?$/)
    const isProject = Boolean(projectPath)
    if (!routes.has(path) && !isProject) return next()
    const {host,origin} = req.headers
    const expectedOrigin=(req.socket.encrypted?'https://':'http://') + host
    const allowedHost = lanHost
      ? host === lanHost + ':' + req.socket.localPort
      : /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
    const crossOrigin=Boolean(origin && origin!==expectedOrigin)
    const allowedCrossOrigin=!crossOrigin || allowedOrigins.has(origin)
    const fetchSite=req.headers['sec-fetch-site']
    const allowedFetchSite=!fetchSite || ['same-origin','none'].includes(fetchSite) || allowedOrigins.has(origin)
    res.blueprintCorsOrigin=allowedOrigins.has(origin) ? origin : null
    if (!allowedHost || !allowedCrossOrigin || !allowedFetchSite) {
      return reply(res,403,{error:'仅允许从当前蓝图页面发起请求。'})
    }
    if (req.method==='OPTIONS' && res.blueprintCorsOrigin) {
      res.writeHead(204,{...corsHeaders(res),'Access-Control-Allow-Methods':'GET,POST,PATCH,PUT,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'})
      return res.end()
    }
    const session = path === '/api/auth/session'
    const cover = path === '/api/cover'
    const reading = session || path==='/api/taobao/image' || (cover && req.method==='GET') || (isProject && req.method==='GET')
    const allowedMethod = !isProject ? (reading ? 'GET' : 'POST')
      : req.method === 'GET' ? 'GET' : (!projectPath[2] && projectPath[1] ? ['PATCH','PUT'] : 'POST')
    if (Array.isArray(allowedMethod) ? !allowedMethod.includes(req.method) : req.method !== allowedMethod) {
      return reply(res,405,{error:'请求方式不正确。'})
    }
    if (!reading && !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
      return reply(res,415,{error:'请求内容格式不正确。'})
    }
    try {
      if (session) return reply(res,200,{user:accounts.current(req)})
      if (path === '/api/auth/logout') return reply(res,200,{user:null},accounts.logout(req))
      if (path === '/api/auth/login' || path === '/api/auth/register') {
        const {user,cookie} = await accounts.authenticate(req,await readBody(req),path === '/api/auth/register')
        return reply(res,200,{user},cookie)
      }
      const user = accounts.current(req)
      if (!user) return requireLogin(res)
      if (path === '/api/taobao/catalog') {
        if (!catalog) return reply(res,503,{error:'本机元件库暂不可用。'})
        const {parts} = await readBody(req,64000) || {}
        if (!Array.isArray(parts) || parts.length>80 || parts.some(p=>
          typeof p?.name!=='string' || !p.name.trim() || p.name.length>80 ||
          typeof p.model!=='string' || p.model.length>160)) {
          return reply(res,400,{error:'物料名称或型号无效。'})
        }
        return reply(res,200,{items:catalog.resolve(parts)})
      }
      if (path === '/api/taobao/image') {
        const id=new URL(req.url,'http://localhost').searchParams.get('id')
        const row=/^[a-f0-9]{64}$/.test(id) && catalog?.image(id)
        if (!row) return reply(res,404,{error:'未找到商品图。'})
        res.writeHead(200,{...corsHeaders(res),'Content-Type':row.mime,'Cache-Control':'private, max-age=86400',
          'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'})
        return res.end(row.image)
      }
      if (path === '/api/taobao/search') {
        if (!searchTaobao) return reply(res,503,{error:'站内查询不可用，请前往淘宝搜索。'})
        const body=await readBody(req,1024)
        return reply(res,200,{items:await searchTaobao(body?.query)})
      }
      if (isProject) {
        const id = projectPath[1]
        if (!id && req.method === 'GET') return reply(res,200,{projects:projects.list(user.id)})
        const body = req.method === 'GET' ? null : await readBody(req, 512000)
        if (!id && req.method === 'POST') {
          const snapshot = body?.project || body?.snapshot
          const created = projects.create(user.id, snapshot, body?.reason || '初始生成', body?.id)
          return reply(res,201,created)
        }
        if (!id) return reply(res,400,{error:'项目编号无效。'})
        if (req.method === 'GET') {
          const revision = new URL(req.url,'http://localhost').searchParams.get('revision')
          return reply(res,200,projects.get(user.id,id,revision === null ? undefined : revision))
        }
        if (projectPath[2] === 'restore') {
          const restored = projects.restore(user.id,id,body?.revision,body?.reason)
          return reply(res,200,restored)
        }
        if (projectPath[2] === 'revisions') {
          const snapshot = body?.project || body?.snapshot
          const saved = projects.save(user.id,id,snapshot,body?.reason || '修改方案',body?.expectedRevision)
          return reply(res,200,saved)
        }
        if (body?.project || body?.snapshot) {
          const snapshot = body.project || body.snapshot
          const saved = projects.save(user.id,id,snapshot,body.reason || '修改方案',body.expectedRevision)
          return reply(res,200,saved)
        }
        return reply(res,200,{metadata:projects.rename(user.id,id,body?.title)})
      }
      if (cover) {
        if (!covers) return reply(res,503,{error:'本机效果图服务未启动。'})
        const params = new URL(req.url,'http://localhost').searchParams
        const id = params.get('id')
        const view = params.get('view') ?? 'cover'
        const source = view==='cover'?'':params.get('source')
        if (!id || !/^[a-zA-Z0-9-]{7,72}$/.test(id)) return reply(res,400,{error:'项目编号无效。'})
        if (reading && params.get('versions')==='1') return reply(res,200,{versions:covers.versions(user.id,id)})
        if (!['cover','exploded','cutaway'].includes(view)) return reply(res,400,{error:'未知的结构视图。'})
        if (view!=='cover' && !/^[a-f0-9]{64}$/.test(source || '')) return reply(res,400,{error:'请先加载概览原图。'})
        if (!reading) {
          // Manual generation for a legacy plan or an explicit retry. Reads never generate.
          const body = await readBody(req,128000)
          if (body?.accountId!==user.id || accounts.current(req)?.id!==user.id) return requireLogin(res)
          const status = covers.start(user.id,id,body,view,source)
          return reply(res,status==='pending'?202:200,{status})
        }
        const result = covers.lookup(user.id,id,view,source)
        const {status,jpeg,error} = result
        if (jpeg) {
          res.writeHead(200,{...corsHeaders(res),'Content-Type':'image/jpeg','Cache-Control':'private, no-store',
            'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
            'X-Blueprint-Source':result.source})
          return res.end(jpeg)
        }
        return reply(res,status==='pending'?202:200,{status,error})
      }
      const chatting = path === '/api/chat'
      const layout = path === '/api/layout'
      const body = await readBody(req,chatting||layout?256000:16000)
      const stopping=path==='/api/chat/stop'
      if ((chatting || layout || stopping || body?.accountId) && body?.accountId !== user.id) return requireLogin(res)
      if (stopping) {
        if (active?.owner===user.id && active.requestId && body?.requestId===active.requestId) {
          active.controller.abort()
        }
        return reply(res,200,{})
      }
      if (active) return reply(res,429,{error:'已有请求正在处理，请稍后重试。'})
      const controller = new AbortController()
      const requestId=chatting && typeof body.requestId==='string' ? body.requestId : null
      const task={controller,owner:user.id,requestId}
      active=task
      controller.signal.addEventListener('abort',()=>{if (active===task) active=null},{once:true})
      res.once('close', () => controller.abort())
      try {
        const asking = path === '/api/refine'
        let reference
        if ((layout || chatting) && body?.cover) {
          const {id,source}=body.cover
          const match=typeof id==='string' && covers?.lookup(user.id,id)
          if(!match?.jpeg || !source || match.source!==source) throw new PlanError(409,'概览图已更改，请刷新后重试。')
          reference=match.jpeg
        }
        const result = await run(layout?'重新推断装配布局':body?.prompt,{
          key:await getKey(),signal:controller.signal,stage:layout?'layout':chatting?'chat':asking?'refine':'plan',
          refinement:path==='/api/plan'?body?.refinement:undefined,
          context:chatting||layout?body?.context:undefined,reference
        })
        if (res.destroyed) return
        if (controller.signal.aborted) return reply(res,200,{cancelled:true})
        // A generation can outlive a session revoked from another tab.
        if (accounts.current(req)?.id !== user.id) return requireLogin(res)
        if (chatting||layout) return reply(res,200,result)
        if (asking) return reply(res,200,{refinement:result})
        // Populate in the background even if the browser leaves before the
        // workspace opens. The UI joins the same jobs and handles later edits.
        if (catalog && result.parts?.length) {
          try { catalog.resolve(result.parts) }
          catch { /* A catalog failure must not prevent plan delivery. */ }
        }
        if (!covers) return reply(res,200,{plan:result})
        const id=randomUUID()
        const createdAt=Date.now()
        const snapshot={id,createdAt,prompt:body.prompt,plan:result,answers:body.refinement?.answers}
        try { projects.create(user.id,id ? snapshot : snapshot,'初始生成',id) } catch (e) {
          if (e instanceof PlanError) return reply(res,e.status,{error:e.message})
          return reply(res,500,{error:'项目保存失败，请重试。'})
        }
        let coverError
        try {
          covers.start(user.id,id,{plan:result})
        } catch(e) {
          coverError=e instanceof PlanError?e.message:'效果图暂不可用，请稍后重试。'
        }
        reply(res,200,{id,projectId:id,revision:0,plan:result,coverError})
      } finally { if (active===task) active=null }
    } catch (e) {
      if (res.destroyed) return
      if (e instanceof PlanError) return reply(res,e.status,{code:e.code,error:e.message})
      reply(res,500,{error:'本机服务处理失败，请稍后重试。'})
    }
  }
  handler.close = () => {catalog?.close();projects.close()}
  return handler
}
