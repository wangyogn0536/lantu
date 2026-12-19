import React, {useEffect,useRef,useState} from 'react'
import {
  CaretDown,CaretRight,ChatCircleDots,Compass,Cube,FileText,FolderOpen,House,List,Question,Sidebar,SignOut,X
} from '@phosphor-icons/react'
import {Emblem,Wordmark} from './Brand.jsx'
import {examples} from './Landing.jsx'
import ProjectChat from './ProjectChat.jsx'

const narrow = window.matchMedia('(max-width: 900px)')
const narrowProject = window.matchMedia('(max-width: 1079px)')

function RecentProject({item,current,busy,open}) {
  const {title,parts} = item.plan
  const cover = examples.find(example=>item.prompt===example.idea || title.includes(example.title))?.cover
  return <button className="recent-project" title={title} aria-label={title} disabled={busy}
    aria-current={current?'page':undefined} onClick={()=>open(item)}>
    {cover ? <img src={'/blueprint/'+cover+'.png'} alt=""/> : <span className="recent-symbol"><Cube size={19}/></span>}
    <span className="rail-copy"><strong>{title}</strong><small>{parts.length} 种物料</small></span>
  </button>
}

export default function MemberLayout({user,plans,project,cover,busy,go,showHistory,openProject,updateProject,login,logout,children}) {
  const drawer = useRef(null)
  const sheet = useRef(null)
  const breakpoint=project?narrowProject:narrow
  const [mobile,setMobile] = useState(breakpoint.matches)
  const [collapsed,setCollapsed]=useState(false)
  const [compact,setCompact] = useState(false)
  const [expanded,setExpanded] = useState(true)
  const [signingOut,setSigningOut] = useState(false)
  const [error,setError] = useState('')
  const [section,setSection] = useState('top')
  const useDrawer = mobile || !!project
  const mini = !useDrawer && compact
  useEffect(()=>{
    const resize = event=>setMobile(event.matches)
    setMobile(breakpoint.matches)
    breakpoint.addEventListener('change',resize)
    return ()=>breakpoint.removeEventListener('change',resize)
  },[breakpoint])
  useEffect(()=>{
    if (project) return
    const observer = new IntersectionObserver(entries=>{
      for (const entry of entries) if (entry.isIntersecting) setSection(entry.target.id)
    },{rootMargin:'0px 0px -45% 0px'})
    for (const id of ['top','how-it-works','community']) {
      const target = document.getElementById(id)
      if (target) observer.observe(target)
    }
    return ()=>observer.disconnect()
  },[project])

  function navigate(id) {
    drawer.current?.close()
    if (id==='history') showHistory()
    else go(id)
  }
  async function signOut() {
    setSigningOut(true)
    setError('')
    try { await logout() }
    catch (e) {
      setError(e.message)
      setCompact(false)
      setSigningOut(false)
    }
  }
  const active = project?'history':section
  function link(id,label,Icon) {
    return <button onClick={()=>navigate(id)} disabled={busy} title={label} aria-label={label}
      aria-current={active===id?'page':undefined}>
      <Icon size={17}/><span>{label}</span>
    </button>
  }
  const toggleLabel = useDrawer?'关闭导航':mini?'展开侧栏':'收起侧栏'
  const rail = <aside className="member-rail" aria-label="工作区导航">
    <div className="rail-top">
      {!mini && <button className="brand" aria-label="蓝图首页" disabled={busy} onClick={()=>navigate('top')}>
        <Emblem/><Wordmark/>
      </button>}
      <button className="rail-toggle" aria-label={toggleLabel} title={toggleLabel}
        onClick={()=>useDrawer ? drawer.current.close() : setCompact(!compact)}>
        {useDrawer?<X size={19}/>:<Sidebar size={19} weight={mini?'regular':'duotone'}/>}
      </button>
    </div>
    <div className="rail-user" title={user.username}>
      <span className="rail-avatar">{[...user.username][0].toUpperCase()}</span>
      <span className="rail-copy"><strong>{user.username}</strong><small>个人工作区</small></span>
    </div>
    <nav className="rail-links" aria-label="工作台">
      {link('top','首页',House)}
      {link('community','社区',Compass)}
      {link('history','项目',FolderOpen)}
    </nav>
    <div className="rail-recent">
      {!mini && <button className="recent-toggle" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        最近项目 {expanded?<CaretDown size={12}/>:<CaretRight size={12}/>}
      </button>}
      {expanded && !mini && !plans.length && <p>还没有生成过方案</p>}
      {(expanded || mini) && plans.slice(0,6).map(item=><RecentProject key={item.id} item={item}
        current={project?.id===item.id} busy={busy} open={p=>{drawer.current?.close();openProject(p)}}/>)}
    </div>
    <div className="rail-bottom">
      {link('how-it-works','使用方法',Question)}
      {link('plan','方案内容',FileText)}
      <button aria-label="退出登录" title="退出登录" disabled={signingOut} onClick={signOut}>
        <SignOut size={17}/><span>{signingOut?'正在退出…':'退出登录'}</span>
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  </aside>
  const openMenu=()=>drawer.current.showModal()
  return <div className={'member-layout'+(mini?' rail-mini':'')+(project?' with-chat':'')+(collapsed?' chat-hidden':'')}>
    {mobile &&
      <header className="member-bar">
        <button aria-label="打开导航" onClick={openMenu}><List size={20}/></button>
        <button className="brand" aria-label="蓝图首页" onClick={()=>go('top')} disabled={busy}><Emblem/><Wordmark/></button>
        {project && <button className="mobile-chat" onClick={()=>sheet.current.showModal()}><ChatCircleDots size={17}/>AI 对话</button>}
        <button disabled={busy} onClick={showHistory}>我的方案</button>
      </header>}
    {useDrawer ?
      <dialog className="rail-drawer" ref={drawer} aria-label="工作台菜单"
        onClick={e=>{if(e.target===drawer.current) drawer.current.close()}}>{rail}</dialog> : rail}
    {project && <ProjectChat key={project.id} project={project} cover={cover} accountId={user.id} update={updateProject}
      login={login} mobile={mobile} sheet={sheet} openMenu={openMenu} collapsed={collapsed} toggle={()=>setCollapsed(!collapsed)}/>}
    <div className="member-content">{children}</div>
  </div>
}
