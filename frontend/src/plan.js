import {apiURL} from './api.js'
import {requestsPreview} from '../../shared/previewIntent.js'

// Anonymous v1 plans have no owner. Never assign them to the next person who signs in.
const historyKey = accountId => 'blueprint.plans.v2.' + accountId

export function loadPlans(accountId) {
  if (!accountId) return []
  try {
    const items = JSON.parse(localStorage.getItem(historyKey(accountId)))
    if (Array.isArray(items)) return items.filter(p => p?.plan?.title && Array.isArray(p.plan.parts) && Array.isArray(p.plan.wiring) && p.prompt)
  } catch { /* 存储不可用时仍可临时生成。 */ }
  return []
}

export function savePlans(accountId, items) {
  if (!accountId) return false
  try {
    localStorage.setItem(historyKey(accountId), JSON.stringify(items))
    return true
  } catch { return false }
}

async function projectRequest(path, method='GET', body, signal) {
  let response
  try {
    response = await fetch(apiURL(path), {credentials:'include', method, headers: body === undefined ? {} : {'Content-Type':'application/json'}, body: body === undefined ? undefined : JSON.stringify(body), signal})
  } catch {
    throw new Error('无法连接本地项目库，请检查蓝图服务是否已启动。')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = new Error(data?.error || '本地项目库暂不可用。')
    error.code = data?.code
    throw error
  }
  return data
}

// Server-backed project persistence. The browser history remains the fallback so
// older local data can still be opened when the local project database is empty.
export async function listServerProjects(signal) {
  const data = await projectRequest('/api/projects', 'GET', undefined, signal)
  const rows = Array.isArray(data.projects) ? data.projects : []
  const details = await Promise.all(rows.map(row => projectRequest('/api/projects/'+encodeURIComponent(row.id), 'GET', undefined, signal).then(result => result.project).catch(() => null)))
  return details.filter(Boolean)
}

export async function getServerProject(id, signal) {
  if (!id) throw new Error('项目编号不能为空。')
  const data = await projectRequest('/api/projects/'+encodeURIComponent(id), 'GET', undefined, signal)
  return data.project
}

export async function createServerProject(project, signal) {
  // /api/plan already creates the initial snapshot in the local project DB;
  // hydrate it here. The POST fallback keeps this compatible with older servers.
  try {
    const current = await projectRequest('/api/projects/'+encodeURIComponent(project.id), 'GET', undefined, signal)
    return current.project || project
  } catch {
    const data = await projectRequest('/api/projects', 'POST', {project}, signal)
    return data.project || project
  }
}

export async function saveServerProject(project, signal) {
  const path='/api/projects/'+encodeURIComponent(project.id)+'/revisions'
  try {
    const data = await projectRequest(path, 'POST', {project, expectedRevision:project.revision}, signal)
    return data.project || project
  } catch (error) {
    // Another tab may have advanced the revision. Rebase this complete local
    // snapshot onto the latest server revision, then create a new immutable one.
    if (error.code !== 'CONFLICT' && !/其他窗口|已在其他窗口/.test(error.message)) throw error
    const latest=await projectRequest('/api/projects/'+encodeURIComponent(project.id), 'GET', undefined, signal)
    const data=await projectRequest(path, 'POST', {project, expectedRevision:latest.project?.revision}, signal)
    return data.project || project
  }
}

export async function listServerRevisions(id, signal) {
  const data = await projectRequest('/api/projects/'+encodeURIComponent(id)+'/revisions', 'GET', undefined, signal)
  return Array.isArray(data.revisions) ? data.revisions : []
}

export async function restoreServerProject(id, revision, signal) {
  const data = await projectRequest('/api/projects/'+encodeURIComponent(id)+'/restore', 'POST', {revision}, signal)
  return data.project
}

async function postDesign(path, body, signal) {
  let response
  try {
    response = await fetch(apiURL(path), {
      credentials:'include',
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify(body), signal
    })
  } catch {
    throw new Error('无法连接本地服务，请检查蓝图网站是否已启动。')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = new Error(data?.error || '没有收到有效结果，请确认本地服务已更新后重试。')
    error.code = data?.code
    throw error
  }
  return data
}

export async function requestRefinement(prompt, accountId, signal) {
  const {refinement} = await postDesign('/api/refine',{prompt,accountId},signal)
  if (!refinement?.summary || refinement.questions?.length!==3 ||
      !refinement.questions.every(q=>q.question && Array.isArray(q.options) && q.options.length===3)) {
    throw new Error('未收到完整的需求摘要和问题，请重试。')
  }
  return refinement
}

export function rebuildAssembly(accountId,plan,nodes,cover,signal) {
  return postDesign('/api/layout',{accountId,
    context:{summary:plan.summary,structure:plan.structure,nodes},
    cover:cover.source && !cover.stale ? {id:cover.id,source:cover.source} : undefined
  },signal)
}

export async function askProject(project,accountId,prompt,mode,signal,base) {
  const {plan,answers,chat=[]}=project
  const redraw=requestsPreview(prompt,mode)
  if (mode==='image' && !redraw) mode='auto'
  const useImage=redraw || /预览|图中|图上|图片|效果图|外观|配色|颜色|外壳|视角|背景|造型|材质/.test(prompt)
  const requestId=crypto.getRandomValues(new Uint32Array(4)).join('-')
  let data
  try {
    data=await postDesign('/api/chat',{
      accountId,requestId,prompt,cover:useImage?base:undefined,
      context:{mode,original:project.prompt,plan,answers,history:chat.slice(-12),
        previousImageEdit:project.imageEdit?.instruction}
    },signal)
  } finally {
    // A browser can keep its HTTP connection alive after cancelling fetch.
    if (signal?.aborted) {
      await postDesign('/api/chat/stop',{accountId,requestId},AbortSignal.timeout?.(2000)).catch(()=>{})
    }
  }
  if (!data.reply || !['answer','edit','image'].includes(data.kind) ||
      (data.kind==='edit' && (!data.plan || mode==='ask' || mode==='image')) ||
      (data.kind==='image' && (!data.imageEdit || mode==='ask'))) {
    throw new Error('未收到有效回复，当前方案未改变。')
  }
  return data
}

export async function requestPlan(prompt, accountId, signal, refinement) {
  const {id:projectId,revision=0,plan,coverError} = await postDesign('/api/plan',{prompt,accountId,refinement},signal)
  if (!plan?.title) throw new Error('没有收到有效方案，请重试。')
  // A phone on plain HTTP can use getRandomValues but may not have randomUUID.
  const id = projectId ?? crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
  return {id,projectId:id,revision,createdAt:Date.now(),prompt,plan,answers:refinement?.answers,coverError}
}

export function coverURL(id,view='cover',source='') {
  const params=new URLSearchParams({id})
  if (view!=='cover') {
    params.set('view',view)
    params.set('source',source)
  }
  return apiURL('/api/cover?'+params)
}

export function coverRevision(project) {
  return project.imageRevision ?? (project.coverStale?1:0)
}

export function currentCoverId(project) {
  const revision=coverRevision(project)
  return revision?project.id+'-v'+revision:project.id
}

export function requestCover(project,accountId,url=coverURL(currentCoverId(project))) {
  const {plan,imageEdit}=project
  const {title,summary,features,structure,appearance}=plan
  return postDesign(url,{accountId,imageEdit:url===coverURL(currentCoverId(project))?imageEdit:undefined,
    plan:{title,summary,features,structure,appearance:{tags:appearance?.tags}}})
}

export function designChoices(answers) {
  if (!Array.isArray(answers)) return []
  return answers.filter(item=>item?.answer).map(({question,answer})=>question+' '+answer)
}

export function taobaoQuery({name, model}) {
  const spec = /^(待核实|待定|未知|待确认|未指定|暂无)$/.test(model?.trim()) ? '' : model
  return [name, spec].filter(Boolean).join(' ').trim()
}

export function taobaoSearch(part) {
  const url = new URL('https://s.taobao.com/search')
  url.searchParams.set('q', taobaoQuery(part))
  return url.href
}

export async function searchTaobao(part,signal) {
  const query=taobaoQuery(part).slice(0,100)
  const {items}=await postDesign('/api/taobao/search',{query},signal)
  return Array.isArray(items) ? items : []
}

export async function resolveProducts(parts,signal) {
  const {items}=await postDesign('/api/taobao/catalog',{parts},signal)
  if (!Array.isArray(items) || items.length!==parts.length) throw new Error('元件库返回的物料行数不一致。')
  return items
}

export function cost(parts) {
  const known = parts.filter(p => Number.isFinite(p.unitPrice) && Number.isFinite(p.quantity))
  const cents = known.reduce((total,p) => total + Math.round(p.unitPrice * 100) * p.quantity, 0)
  const unknown = parts.length - known.length
  return {
    amount:known.length ? '¥' + (cents / 100).toFixed(2) : (!parts.length || parts.some(p=>p.quantity==null))?'待确认':'待询价',
    label:unknown ? '已估价物料小计' : '单台物料估算',
    unknown
  }
}

export function localDate(timestamp) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false
  })
}

export function formatPlan({plan:p,prompt,createdAt,answers}) {
  const price = cost(p.parts)
  const choices = designChoices(answers)
  const list = a => a.map(s => '- ' + s).join('\n')
  const priceText = n => Number.isFinite(n) ? '约 ' + n.toFixed(2) + ' 元' : '待询价'
  return [
    '# ' + p.title,
    '蓝图 · ' + localDate(createdAt) + ' · 深度求索闪速版生成的设计初稿，未经实物验证。',
    '原始需求：' + prompt,
    ...(choices.length ? ['设计选择：',list(choices)] : []),
    p.summary,
    '## 一、需求分析', list(p.features), '### 设计假设', list(p.assumptions),
    '## 二、硬件架构',list(p.architecture),
    '## 三、器件选型',
    p.parts.map((part,i) => (i+1) + '. ' + part.name + '：' + (part.model||'待核实') + ' × ' + (part.quantity??'待确认') + '，单价' + priceText(part.unitPrice) +
      '\n   - 选型理由：' + (part.reason||'待确认') + '\n   - 备选方案：' + (part.alternative||'待确认')).join('\n') || '物料清单待补充。',
    '## 四、供应链与成本',
    price.label + '：' + price.amount + (price.unknown?'，另有 ' + price.unknown + ' 项待确认数量或单价。':'。')+'仅供预算参考，非实时报价。',
    '淘宝优先。下单前请核对型号、版本和包装数量。',
    list(p.parts.map(part => part.name + ' × ' + (part.quantity??'待确认') + ' · [去淘宝搜索](' + taobaoSearch(part) + ')')),
    list(p.sourcing),
    '## 五、电路与固件','### 接线建议',
    list(p.wiring.map(w => w.from + ' → ' + w.to + '（' + w.signal + '）：' + w.note)) || '接线信息待补充。',
    '### 固件实现思路',list(p.firmware),
    '## 六、结构设计',list(p.structure),
    '## 七、验证与测试',list(p.tests),'### 风险与待确认项',list(p.risks),
    '## 八、打样准备',list(p.nextSteps)
  ].join('\n\n')
}

export function downloadPlan(project) {
  const blob = new Blob([formatPlan(project)], {type:'text/markdown;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = '蓝图-' + project.plan.title.replace(/[^\p{L}0-9_-]/gu,'').slice(0,48) + '.md'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
