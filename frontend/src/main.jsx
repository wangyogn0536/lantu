import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowUp, ArrowUpRight, CaretDown, ClockCounterClockwise, Lightbulb, List, X, XCircle} from '@phosphor-icons/react'
import {loadPlans, savePlans, requestRefinement, requestPlan, localDate, listServerProjects, getServerProject, createServerProject, saveServerProject, listServerRevisions, restoreServerProject} from './plan.js'
import {Emblem, Frame, LineArt, Wordmark} from './Brand.jsx'
import {examples, Examples, LandingSections, Details} from './Landing.jsx'
import Workspace from './Workspace.jsx'
import {useCover} from './OverviewImage.jsx'
import AccountDialog, {accountRequest} from './Account.jsx'
import MemberLayout from './MemberLayout.jsx'
import Refinement, {GenerationStatus} from './Refinement.jsx'
import {saveConversation} from './projectChat.js'
import './styles.css'
import './chinese.css'
import './account.css'

function Composer({input,value,change,generate,suggest,busy,abort,error,showHistory}) {
  const [info,setInfo] = useState(false)
  function submit(e) {
    e.preventDefault()
    setInfo(false)
    generate()
  }
  return <form onSubmit={submit} className="prompt-shell" aria-label="硬件方案生成">
    <textarea ref={input} value={value} rows={1} maxLength={2000} disabled={busy}
      placeholder="描述你的想法，例如：温湿度计"
      aria-label="描述你的硬件需求" onChange={e=>change(e.target.value)}
      onKeyDown={e=>{if (!e.nativeEvent.isComposing && e.key==='Enter' && (e.ctrlKey||e.metaKey)) submit(e)}}/>
    <div className="prompt-toolbar">
      <button type="button" aria-label="找灵感" title="找灵感" disabled={busy} onClick={suggest}><Lightbulb size={17}/></button>
      <button type="button" aria-label="查看历史方案" title="查看历史方案" disabled={busy} onClick={showHistory}><ClockCounterClockwise size={17}/></button>
      <button type="button" aria-label="清空需求" title="清空需求" disabled={busy||!value} onClick={()=>{change('');input.current.focus()}}><XCircle size={17}/></button>
      <button type="button" className="model-select" aria-label="深度求索闪速版说明" aria-expanded={info} onClick={()=>setInfo(!info)}>Flash <CaretDown size={10}/></button>
      {busy ? <button type="button" key="cancel" className="send" aria-label="取消生成" onClick={abort}><X size={16}/></button>
        : value.trim() && <button type="submit" key="submit" className="send" aria-label="生成方案" title="生成方案"><ArrowUp size={16} weight="bold"/></button>}
    </div>
    {info && <p className="prompt-info">深度求索生成方案，Seedream 5.0 Flash 根据当前方案绘制效果图。方案保存在此浏览器，图片保存在本机服务端。按 ⌘ / Ctrl + Enter 开始。</p>}
    {busy && <GenerationStatus>正在整理需求和三个设计问题</GenerationStatus>}
    {error && <div role="alert" className="form-error"><XCircle size={18}/>{error}</div>}
  </form>
}

function HomeHeader({go,showMenu,toggle,login}) {
  const [scrolled,setScrolled]=useState(false)
  useEffect(()=>{
    const update=()=>setScrolled(window.scrollY>100)
    update()
    window.addEventListener('scroll', update, {passive:true})
    return ()=>window.removeEventListener('scroll',update)
  },[])
  return <header className={'site-header'+(scrolled?' scrolled':'')} onKeyDown={e=>{if(e.key==='Escape'&&showMenu)toggle()}}>
    <div className="nav-bar">
      <button className="menu-button" onClick={toggle} aria-label={showMenu?'关闭菜单':'打开菜单'} aria-expanded={showMenu}>
        {showMenu?<X size={16}/>:<List size={16}/>}
      </button>
      <a className="brand" href="#top" aria-label="蓝图首页" onClick={e=>{e.preventDefault();go('top')}}><Emblem/><Wordmark/></a>
      <nav className={showMenu?'is-open':''} aria-label="主导航">
        <button onClick={()=>go('how-it-works')}>使用方法</button>
        <button onClick={()=>go('plan')}>方案内容</button>
        <button onClick={()=>go('community')}>项目示例</button>
        <button onClick={()=>go('timeline')}>九十天计划</button>
      </nav>
      <button className="history-open login-open" aria-haspopup="dialog" onClick={login}>登录</button>
    </div>
  </header>
}

function RevisionDialog({project,revisions,busy,restore,close}) {
  const ref = useRef(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog aria-labelledby="revision-heading" className="modal" ref={ref} onCancel={close}>
    <div className="modal-heading"><h2 id="revision-heading">版本历史</h2><button aria-label="关闭" onClick={close}><X size={19}/></button></div>
    <p>{revisions.length ? '当前项目的服务端快照，可恢复为新的当前版本。' : '暂无服务端版本记录。'}</p>
    {revisions.map((item,i)=>{
      const number=item.revision ?? item.version ?? i
      const date=item.createdAt ? localDate(item.createdAt) : '未知时间'
      return <div className="history-item" key={String(number)+'-'+date}>
        <span><b>版本 {number}</b><small>{date}{item.reason?' · '+item.reason:''}</small></span>
        <button disabled={busy} onClick={()=>restore(number)}>恢复</button>
      </div>
    })}
  </dialog>
}

function HistoryDialog({plans,openProject,close}) {
  const ref = useRef(null)
  useEffect(()=>{ref.current.showModal()},[])
  return <dialog aria-labelledby="history-heading" className="modal" ref={ref} onCancel={close}>
    <div className="modal-heading"><h2 id="history-heading">我的方案</h2><button aria-label="关闭" onClick={close}><X size={19}/></button></div>
    <p>{plans.length ? '仅保留当前账号在此浏览器最近生成的二十份方案。' : '还没有方案。输入一个想法，生成后就能在这里查看。'}</p>
    {plans.map(p=><button key={p.id} className="history-item" onClick={()=>openProject(p)}>
      <span><b>{p.plan.title}</b><small>{localDate(p.createdAt)}</small></span><ArrowUpRight size={17}/>
    </button>)}
  </dialog>
}

function App() {
  const [details,setDetails] = useState(null)
  const [prompt,setPrompt] = useState('')
  const [showMenu,setShowMenu] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [user,setUser] = useState(null)
  const [authIntent,setAuthIntent] = useState(null)
  const [historyOpen,setHistoryOpen] = useState(false)
  const [revisionOpen,setRevisionOpen] = useState(false)
  const [revisions,setRevisions] = useState([])
  const [revisionBusy,setRevisionBusy] = useState(false)
  const [draft,setDraft] = useState(null)
  const [plans,setPlans] = useState([])
  const [project,setProject] = useState(null)
  const cover=useCover(user?project:null,user?.id)
  const [saved,setSaved] = useState(true)
  const input = useRef(null)
  const controller = useRef(null)
  const ideaIndex = useRef(1)
  const serverSync = useRef(null)

  function setProjectAddress(id) {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('project', id)
    else url.searchParams.delete('project')
    window.history.replaceState(null, '', url)
  }

  async function openProjectFromAddress(accountId) {
    const id = new URL(window.location.href).searchParams.get('project')
    if (!accountId || !id) return
    try {
      const remote = await getServerProject(id)
      if (!remote?.plan) return
      setPrompt(remote.prompt || '')
      setProject(remote)
      setSaved(true)
      const rows=[remote,...loadPlans(accountId).filter(item=>item.id!==remote.id)].slice(0,20)
      savePlans(accountId,rows)
      setPlans(rows)
    } catch { /* URL may point to another account or an old project. */ }
  }

  async function refreshServerProjects(accountId, signal) {
    if (!accountId) return
    try {
      const remote = await listServerProjects(signal)
      if (signal?.aborted) return
      const local = loadPlans(accountId)
      const byId = new Map(local.map(item=>[item.id,item]))
      for (const item of remote) if (item?.id && item.plan?.title) {
        const old = byId.get(item.id)
        byId.set(item.id, old && (old.chatVersion||0) > (item.chatVersion||0) ? old : item)
      }
      const merged = [...byId.values()].sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0)).slice(0,20)
      savePlans(accountId,merged)
      setPlans(merged)
      if (project) {
        const fresh=merged.find(item=>item.id===project.id)
        if (fresh && fresh.chatVersion !== project.chatVersion) setProject(fresh)
      }
    } catch { /* local browser history remains usable when the local DB is unavailable */ }
  }

  useEffect(()=>{
    document.title = project ? project.plan.title + ' · 蓝图' : '蓝图 · 智能硬件设计'
    window.scrollTo({top:0,behavior:'instant'})
  },[project?.id,user?.id])

  // Restore a server session without blocking the public homepage. Check again
  // when returning to a tab where another window may have changed accounts.
  useEffect(()=>{
    if (authIntent) return
    const task = new AbortController()
    async function refresh() {
      try {
        const current = await accountRequest('session',undefined,task.signal)
        if (task.signal.aborted) return
        if (current?.id!==user?.id) {
          controller.current?.abort()
          setProject(null)
          setDraft(null)
          setError('')
          setHistoryOpen(false)
          if (user) setPrompt('')
          setUser(current)
        }
        setPlans(loadPlans(current?.id))
        if (current?.id) {
          refreshServerProjects(current.id, task.signal)
          openProjectFromAddress(current.id)
        }
      } catch { /* The public page stays usable if the server is offline. */ }
    }
    if (!user) refresh()
    window.addEventListener('focus',refresh)
    return ()=>{task.abort();window.removeEventListener('focus',refresh)}
  },[user,authIntent])

  function signedIn(account) {
    if (user && user.id!==account.id) {
      setProject(null)
      setPrompt('')
    }
    setUser(account)
    setPlans(loadPlans(account.id))
    // A direct login should hydrate the local project rail immediately; the
    // session-focus effect only covers restores from another browser tab.
    refreshServerProjects(account.id)
    openProjectFromAddress(account.id)
    setAuthIntent(null)
    if (authIntent==='generate') generate(account)
    if (authIntent==='confirm') {
      if (draft.accountId===account.id) generate(account,draft.pending)
      else {setDraft(null);setPrompt('')}
    }
    if (authIntent==='history') setHistoryOpen(true)
  }

  async function logout() {
    await accountRequest('logout')
    controller.current?.abort()
    setHistoryOpen(false)
    setProject(null)
    setDraft(null)
    setPlans([])
    setPrompt('')
    setError('')
    setUser(null)
  }

  function edit(text) {
    if (controller.current) return
    setError('')
    setPrompt(text)
    setShowMenu(false)
    setProject(null)
    requestAnimationFrame(()=>{
      window.scrollTo({top:0,behavior:'instant'})
      input.current?.focus({preventScroll:true})
    })
  }
  function chooseExample() {
    edit(examples[ideaIndex.current].idea)
    ideaIndex.current=(ideaIndex.current+1)%examples.length
  }
  async function generate(account=user,refinement) {
    if (controller.current) return
    if (!prompt.trim()) {
      setError('请先描述你的硬件需求，或点击“找灵感”试试示例。')
      input.current?.focus()
      return
    }
    setShowMenu(false)
    setError('')
    if (!account) {
      setAuthIntent('generate')
      return
    }
    const task = new AbortController()
    controller.current=task
    setBusy(true)
    try {
      if (!refinement) {
        const brief = await requestRefinement(prompt.trim(),account.id,task.signal)
        if (!task.signal.aborted) setDraft({...brief,accountId:account.id})
        return
      }
      let item = await requestPlan(prompt.trim(),account.id,task.signal,refinement)
      if (task.signal.aborted) return
      try { item = await createServerProject(item,task.signal) } catch { /* keep the generated local snapshot */ }
      setDraft(null)
      const recent = [item,...loadPlans(account.id).filter(p=>p.id!==item.id)].slice(0,20)
      setSaved(savePlans(account.id,recent))
      setPlans(recent)
      setProject(item)
      setProjectAddress(item.id)
    } catch(e) {
      if (task.signal.aborted) return
      if (e.code==='AUTH_REQUIRED') {
        setUser(null)
        setPlans([])
        if (refinement) setDraft(prev=>({...prev,pending:refinement}))
        setAuthIntent(refinement?'confirm':'generate')
      } else setError(e.message)
    } finally {
      if (controller.current===task) {
        controller.current=null
        setBusy(false)
      }
    }
  }
  function go(id) {
    setShowMenu(false)
    if(id==='plan'||id==='timeline') { setDetails(id);return }
    if(project) {setProject(null);setPrompt('');setProjectAddress(null)}
    requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth'}))
  }
  async function showRevisions() {
    if (!project) return
    setRevisionOpen(true)
    try { setRevisions(await listServerRevisions(project.id)) }
    catch { setRevisions(Array.isArray(project.revisions) ? project.revisions : []) }
  }
  async function restoreRevision(number) {
    if (!project || revisionBusy) return
    setRevisionBusy(true)
    try {
      const restored=await restoreServerProject(project.id,number)
      if (restored?.plan) {
        const next={...restored,id:project.id}
        savePlans(user.id,[next,...loadPlans(user.id).filter(p=>p.id!==next.id)].slice(0,20))
        setProject(next); setPlans(loadPlans(user.id)); setRevisionOpen(false); setProjectAddress(next.id)
      }
    } catch (e) { setError(e.message) }
    finally { setRevisionBusy(false) }
  }

  function showHistory(){
    setShowMenu(false)
    if (user) setHistoryOpen(true)
    else setAuthIntent('history')
  }
  function openProject(p) {
    setHistoryOpen(false)
    setPrompt(p.prompt)
    setSaved(loadPlans(user.id).some(item=>item.id===p.id))
    setProject(p)
    setProjectAddress(p.id)
    // Migrate a browser-only legacy snapshot into the local server library on
    // first open; newly generated projects are already created by /api/plan.
    createServerProject(p).then(remote=>{
      if (!remote?.plan) return
      const rows=[remote,...loadPlans(user.id).filter(item=>item.id!==remote.id)].slice(0,20)
      savePlans(user.id,rows)
      setPlans(rows)
      setProject(current=>current?.id===remote.id?remote:current)
    }).catch(()=>{})
  }
  function updateProject(next) {
    const result=saveConversation(user.id,project,next)
    setProject(result.updated)
    setSaved(result.saved)
    setPlans(result.saved?result.rows:plans.map(p=>p.id===next.id?result.updated:p))
    // Persist revisions in order. Each request must use the revision returned
    // by the previous one, otherwise two fast edits would race with the same
    // expectedRevision and one could be left only in localStorage.
    const snapshot=result.updated
    serverSync.current=(serverSync.current || Promise.resolve(null)).then(previous=>
      saveServerProject({...snapshot,revision:previous?.revision ?? snapshot.revision ?? 0})
    ).then(remote=>{
      if (!remote?.plan) return
      const synced={...remote,id:snapshot.id}
      const rows=loadPlans(user.id).map(item=>item.id===synced.id?synced:item)
      savePlans(user.id,rows)
      setProject(current=>current?.id===synced.id?{...current,...synced}:current)
      setPlans(rows)
      return synced
    }).catch(()=>null)
  }
  const page = user && project
    ? <Workspace key={cover.id} cover={cover} project={project} accountId={user.id} saved={saved} update={updateProject}
        onHome={()=>edit('')} onEdit={()=>edit(project.prompt)} onRevisions={showRevisions}/>
    : <div className="app-shell">
      {!user && <HomeHeader go={go} showMenu={showMenu} toggle={()=>setShowMenu(!showMenu)}
        login={()=>{setShowMenu(false);setAuthIntent('login')}}/>}
      <main>
        <section className="hero" id="top">
          <LineArt/>
          <h1 aria-label="蓝图"><Frame/><Wordmark/></h1>
          <Composer input={input} value={prompt} busy={busy && !draft} error={draft?'':error} change={text=>{setPrompt(text);setError('')}}
            suggest={chooseExample} generate={generate} abort={()=>controller.current?.abort()} showHistory={showHistory}/>
          {!user && <div className="sample-strip">
            <div className="strip-title"><h2>[ 灵感项目 ]</h2><button onClick={()=>go('community')}>查看更多</button></div>
            <Examples compact choose={edit}/>
          </div>}
        </section>
        <LandingSections choose={edit} focus={()=>edit(prompt)} showDetails={setDetails}/>
      </main>
    </div>
  return <>
    {draft && <Refinement draft={draft} busy={busy} error={error}
      confirm={answers=>generate(user,answers)} abort={()=>controller.current?.abort()}
      close={()=>{setDraft(null);edit(prompt)}}/>}
    {authIntent && <AccountDialog intent={authIntent} onSuccess={signedIn}
      onCancel={()=>{setAuthIntent(null);setDraft(null)}}/>}
    {user && historyOpen && <HistoryDialog plans={plans} openProject={openProject} close={()=>setHistoryOpen(false)}/>}
    {user && revisionOpen && <RevisionDialog project={project} revisions={revisions} busy={revisionBusy} restore={restoreRevision} close={()=>setRevisionOpen(false)}/>}
    {details && <Details type={details} close={()=>setDetails(null)}/>}
    {user ? <MemberLayout user={user} plans={plans} project={project} cover={cover} busy={busy}
      go={go} showHistory={showHistory} openProject={openProject} updateProject={updateProject}
      login={()=>setAuthIntent('login')} logout={logout}>{page}</MemberLayout> : page}
  </>
}

createRoot(document.getElementById('root')).render(<App/>)
