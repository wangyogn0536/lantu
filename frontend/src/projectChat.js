import {cost,coverRevision,loadPlans,savePlans} from './plan.js'
import {normalizeAppearance} from '../../shared/preview.js'
import {requestsPreview} from '../../shared/previewIntent.js'

const sections={
  title:'项目名称',summary:'方案摘要',features:'功能与指标',assumptions:'设计假设',architecture:'硬件架构',
  parts:'物料',sourcing:'采购建议',wiring:'接线',firmware:'固件',structure:'结构与装配',appearance:'外观草图',
  tests:'测试计划',risks:'风险',nextSteps:'打样准备'
}

function describe(key,value) {
  if (key==='parts') return value.map(p=>[
    p.name,p.model+' × '+(p.quantity??'待确认'),p.unitPrice===null?'待询价':'¥'+p.unitPrice+'/件',p.reason,'备选：'+p.alternative
  ].join(' · '))
  if (key==='wiring') return value.map(w=>w.from+' → '+w.to+' · '+w.signal+' · '+w.note)
  if (key==='appearance') return value ? [value.tags.join(' · '),...value.objects.map(
    ([shape,pos,size,color,angle,label,partName])=>[partName,shape,size.join('×')+' mm','位置 '+pos.join(','),color,'角度 '+angle.join(','),label].filter(Boolean).join(' · ')
  )].filter(Boolean) : []
  return Array.isArray(value)?value:[value]
}

// Compare as multisets: two identical motors or leads must not collapse into one.
function difference(before,after) {
  const added=[...after],removed=[]
  for (const line of before) {
    const index=added.indexOf(line)
    if (index===-1) removed.push(line)
    else added.splice(index,1)
  }
  // For an order-only edit, show both sequences instead of an empty diff.
  return added.length || removed.length ? {removed,added} : {removed:before,added:after}
}

export function planChanges(before,after) {
  const changes=[]
  for (const [key,name] of Object.entries(sections)) {
    // Old geometry rows may omit rotation or screen text; the API adds defaults.
    const a=key==='appearance'?normalizeAppearance(before[key]):before[key]
    const b=key==='appearance'?normalizeAppearance(after[key]):after[key]
    if (JSON.stringify(a)!==JSON.stringify(b)) changes.push({key,name,...difference(describe(key,a),describe(key,b))})
  }
  return changes
}

export function estimate(plan) {
  const {amount,unknown}=cost(plan.parts)
  return unknown && unknown<plan.parts.length ? amount+' + '+unknown+' 项待确认' : amount
}

export function recordReply(project,question,result,mode='auto') {
  const turn={question,reply:result.reply}
  const requested=requestsPreview(question,mode)
  if (requested && result.imageEdit) turn.imageEdit=result.imageEdit
  if (result.kind==='image') {
    if (!requested) return {...project,chat:[...(project.chat || []),{...turn,outcome:'answer'}]}
    if (!turn.imageEdit) throw new Error('没有可确认的改图要求。')
    return {...project,proposal:{...turn,mode}}
  }
  if (result.kind==='edit') {
    if (!planChanges(project.plan,result.plan).length) throw new Error('没有可应用的变更。')
    return {...project,proposal:{...turn,mode,plan:result.plan}}
  }
  return {...project,chat:[...(project.chat || []),{...turn,outcome:'answer'}]}
}

export function needsPreview({proposal}) {
  return !!proposal && requestsPreview(proposal.question,proposal.mode)
}

export function resolveProposal(project,apply,base) {
  const {proposal,...current}=project
  const {question,reply,plan=current.plan}=proposal
  const changes=planChanges(current.plan,plan)
  const turn={question,reply,outcome:apply?'applied':'cancelled'}
  const chat=[...(current.chat || []),turn]
  if (!apply) return {...current,chat}
  const next={...current,plan,chat}
  if (changes.some(c=>['parts','structure','appearance','features'].includes(c.key))) next.mechanical=undefined
  if (!needsPreview(project)) return next
  const imageRevision=coverRevision(current)+1
  turn.imageVersion=imageRevision+1
  const instruction=proposal.imageEdit || ('按已确认的新方案更新外观：'+reply).slice(0,1200)
  // Persist the reference and instructions, never the JPEG or a temporary blob URL.
  const imageEdit=base?{base:{id:base.id,source:base.source},instruction}:undefined
  return {...next,coverStale:true,imageRevision,imageEdit}
}

// Only replace the current account's exact project. Never prepend a second project
// for a reply, or silently overwrite a newer change from a different tab.
export function saveConversation(accountId,project,next) {
  const rows=loadPlans(accountId)
  const index=rows.findIndex(row=>row.id===project.id)
  if (!accountId || !project.id || next.id!==project.id) throw new Error('无法定位当前方案，请从「项目」重新打开。')
  if (index!==-1 && (rows[index].chatVersion || 0)!==(project.chatVersion || 0)) {
    throw new Error('其他窗口已更新此方案，请重新打开最新版本后再试。')
  }
  const updated={...next,chatVersion:(project.chatVersion || 0)+1}
  if (index!==-1) rows[index]=updated
  const saved=index!==-1 && savePlans(accountId,rows)
  return {updated:saved?updated:next,saved,rows}
}
