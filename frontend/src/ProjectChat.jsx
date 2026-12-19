import React,{useEffect,useRef,useState} from 'react'
import {
  ArrowUp,CaretDown,CaretRight,ChatCircleDots,Check,CircleNotch,Eraser,List,Sidebar,Stop,X
} from '@phosphor-icons/react'
import {Emblem} from './Brand.jsx'
import {askProject} from './plan.js'
import {estimate,needsPreview,planChanges,recordReply,resolveProposal} from './projectChat.js'
import './projectChat.css'

function Message({question,reply,outcome,imageVersion}) {
  return <div className="chat-turn">
    <p className="user-message">{question}</p>
    <p className="ai-message">{reply}</p>
    {outcome==='applied' && <small className="chat-applied"><Check size={14}/>{imageVersion?'已确认修改 · 预览图第 '+imageVersion+' 版':'已应用到当前方案'}</small>}
    {outcome==='cancelled' && <small>已取消，方案未改变</small>}
  </div>
}

function Proposal({project,cover,decide}) {
  const {proposal,plan}=project
  const changes=proposal.plan?planChanges(plan,proposal.plan):[]
  const redraw=needsPreview(project)
  const waiting=redraw && ['checking','pending'].includes(cover.status)
  const noBase=redraw && !proposal.plan && !cover.base
  return <section className="chat-proposal" aria-label="待确认的修改">
    <h3>{redraw?'确认预览图修改':'待确认的修改'} {changes.length>0 && <span>方案变更 {changes.length} 项</span>}</h3>
    {redraw && proposal.imageEdit && <div className="image-instruction">{proposal.imageEdit}</div>}
    {changes.some(c=>c.key==='parts') && <p>预估成本：{estimate(plan)} → {estimate(proposal.plan)}</p>}
    {changes.map(({key,name,removed,added})=>
      <details key={key}>
        <summary><CaretRight size={12}/>{name}<small>−{removed.length}　+{added.length}</small></summary>
        {removed.map((line,i)=><div className="removed" key={'old'+i}>− {line}</div>)}
        {added.map((line,i)=><div className="added" key={'new'+i}>+ {line}</div>)}
      </details>)}
    {redraw ? <>
      <p>{waiting?'请等待当前图片生成完成。':noBase?'请先在概览中生成第一张预览图。':
        (cover.base?'基于第 '+cover.base.version+' 版修改，保留原图。':'根据新方案绘制。')+'确认后调用 Seedream 生成 1 张图，按张计费。'}</p>
      {!proposal.plan && <p>只改预览图，不修改工程方案。</p>}
    </> : <p>确认后更新当前方案，不生成新图。</p>}
    <div className="chat-actions">
      <button onClick={()=>decide(false)}>取消修改</button>
      <button disabled={waiting||noBase} onClick={()=>decide(true)}>{redraw?'确认并生成新图':'确认应用'}</button>
    </div>
  </section>
}

export default function ProjectChat({project,cover,accountId,update,login,mobile,sheet,openMenu,collapsed,toggle}) {
  const [mode,setMode]=useState('auto')
  const [draft,setDraft]=useState('')
  const [sending,setSending]=useState('')
  const [error,setError]=useState('')
  const [suggest,setSuggest]=useState(true)
  const [reauth,setReauth]=useState(false)
  const [clear,setClear]=useState(false)
  const input=useRef(null)
  const feed=useRef(null)
  const task=useRef(null)
  const {plan,chat=[],proposal}=project
  const firstPart=plan.parts[0]?.name

  useEffect(()=>()=>task.current?.abort(),[])
  function scrollLatest() {
    if (feed.current) feed.current.scrollTop=feed.current.scrollHeight
  }
  useEffect(()=>{scrollLatest()},[chat.length,sending,proposal,collapsed,mobile])

  function commit(next) {
    try {
      update(next)
      setError('')
      return true
    } catch(e) {
      setError(e.message)
      return false
    }
  }
  async function send(event) {
    event.preventDefault()
    const question=draft.trim()
    if (!question || task.current || proposal) return
    const controller=new AbortController()
    task.current=controller
    setSending(question)
    setError('')
    setReauth(false)
    setSuggest(false)
    setClear(false)
    try {
      const result=await askProject(project,accountId,question,mode,controller.signal,cover.base)
      if (controller.signal.aborted) return
      if (commit(recordReply(project,question,result,mode))) setDraft('')
    } catch(e) {
      if (!controller.signal.aborted) {
        setError(e.message)
        setReauth(e.code==='AUTH_REQUIRED')
      }
    } finally {
      if (task.current===controller) {
        task.current=null
        setSending('')
      }
    }
  }
  function decide(apply) {
    const next=resolveProposal(project,apply,cover.base)
    if (!commit(next) || !apply) return
    if (next.imageRevision!==project.imageRevision) cover.launch(next)
    if (mobile) sheet.current?.close()
  }
  function choose(text,type) {
    setDraft(text)
    setMode(type)
    input.current?.focus()
  }
  const panel=<section className="chat-panel" aria-label="项目 AI 对话">
    <header className="chat-header">
      {!mobile && <button title="打开导航" aria-label="打开导航" onClick={openMenu}><List size={19}/></button>}
      <Emblem/><strong title={plan.title}>{plan.title}</strong>
      <button title="清空对话" aria-label="清空对话" disabled={!!sending || !!proposal || !chat.length}
        onClick={()=>setClear(!clear)}><Eraser size={17}/></button>
      <button title="收起对话" aria-label="收起对话" onClick={mobile?()=>sheet.current.close():toggle}>
        {mobile?<X size={19}/>:<Sidebar size={19}/>}
      </button>
    </header>
    {clear && <div className="chat-clear">只清空这个项目的对话，不改变方案。
      <div className="chat-actions">
        <button onClick={()=>setClear(false)}>取消</button>
        <button onClick={()=>{if(commit({...project,chat:[]})) setClear(false)}}>确认清空</button>
      </div>
    </div>}
    <div className="chat-feed" ref={feed} role="log" aria-label="项目对话记录">
      <p className="user-message">{project.prompt}</p>
      <div className="chat-context">
        <b>当前方案</b>
        <p>{plan.summary}</p>
        <ul>{plan.features.slice(0,4).map((line,i)=><li key={i}>{line}</li>)}</ul>
      </div>
      {chat.map((turn,i)=><Message key={i} {...turn}/>)}
      {sending && <>
        <p className="user-message">{sending}</p>
        <p className="chat-loading" role="status"><CircleNotch size={16}/>正在分析当前方案…</p>
      </>}
      {proposal && <>
        <Message {...proposal}/>
        <Proposal project={project} cover={cover} decide={decide}/>
      </>}
    </div>
    {error && <div role="alert" className="chat-error">{error}
      {reauth && <button className="inline-link" onClick={()=>{setReauth(false);setError('');login()}}>重新登录</button>}
    </div>}
    {!proposal && <div className="chat-bottom">
      {!sending && <div className="chat-suggestions">
        <button aria-expanded={suggest} onClick={()=>setSuggest(!suggest)}>建议 <CaretDown size={13}/></button>
        {suggest && <div>
          {cover.base && <button onClick={()=>choose(draft,'image')}>修改预览图</button>}
          {firstPart && <button onClick={()=>choose('为什么选择'+firstPart+'？有没有更合适的替代品？','ask')}>为什么选择{firstPart}？</button>}
          <button onClick={()=>choose('帮我检查当前方案的供电和接线，有哪些风险？','ask')}>检查供电和接线</button>
          <button onClick={()=>choose('保留核心功能，帮我修改方案以降低成本。','edit')}>降低成本</button>
        </div>}
      </div>}
      <form className="chat-form" onSubmit={send}>
        <textarea ref={input} rows={2} aria-label="项目对话输入" placeholder={mode==='image'?'例如：外壳换成哑光黑，保留原来的造型…':'询问当前方案，或描述想修改的预览图…'}
          title="Enter 发送，Shift + Enter 换行" maxLength={2000} disabled={!!sending}
          value={sending?'':draft} onChange={e=>setDraft(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e)}}/>
        <div>
          <select value={mode} aria-label="对话模式" disabled={!!sending} onChange={e=>setMode(e.target.value)}>
            <option value="auto">自动识别</option>
            <option value="ask">只提问</option>
            <option value="edit">修改方案</option>
            <option value="image">修改预览图</option>
          </select>
          <small>DeepSeek Flash</small>
          {sending?<button type="button" key="stop" aria-label="停止回复" title="停止回复" onClick={()=>task.current?.abort()}><Stop size={15} weight="fill"/></button>
           :<button type="submit" key="send" aria-label="发送消息" title="发送消息" disabled={!draft.trim()}><ArrowUp size={17} weight="bold"/></button>}
        </div>
      </form>
    </div>}
  </section>

  if (mobile) return <dialog className="chat-sheet" aria-label="项目 AI 对话" ref={sheet}
    onToggle={e=>{if(e.currentTarget.open) scrollLatest()}}
    onClick={e=>{if(e.target===sheet.current) sheet.current.close()}}>{panel}</dialog>
  if (collapsed) return <aside className="folded-chat">
    <button aria-label="打开导航" title="打开导航" onClick={openMenu}><List size={19}/></button>
    <button aria-label="展开对话" title="展开对话" onClick={toggle}><ChatCircleDots size={21}/></button>
  </aside>
  return panel
}
