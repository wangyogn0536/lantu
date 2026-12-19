import React, {useState,useEffect,useRef} from 'react'
import {
  ArrowRight, ArrowUpRight, ArrowsLeftRight, BracketsCurly, Cpu, Cube, FileArrowDown, Gear, Graph,
  HardDrives, ListChecks, MagicWand, MapPin, ShieldCheck, Stack, Target, UsersThree, Wrench, X
} from '@phosphor-icons/react'
import {Frame,LineArt,Wordmark} from './Brand.jsx'

const phaseData = [
  { id: '01', week: '第1周', title: '冻结样机与交接', short: '需求与边界', icon: Target, color: 'blue', owner: '李强 / 王勇', output: '产品需求规格书', detail: '明确目标用户、核心用途、使用场景、功能优先级和首个可复现的样机路线。' },
  { id: '02', week: '第2周', title: '先人工做一台', short: '实物基准', icon: Wrench, color: 'blue', owner: '双人协作', output: '人工基准包', detail: '核对板卡、端口、固件示例与依赖，记录第一次编译、上板或失败证据。' },
  { id: '03', week: '第3周', title: '一句话出初稿', short: '方案生成', icon: MagicWand, color: 'violet', owner: '产品 / 设计', output: '一句话到方案初稿', detail: '从空白输入进入项目，提取约束并匹配已审模板。非支持目标明确指出缺口。' },
  { id: '04', week: '第4周', title: '保存与接线', short: '网络与物料', icon: Graph, color: 'violet', owner: '产品 / 研发', output: '系统框图与接线表', detail: '把同一实例串起结构图、接线表、矢量连线和物料卡，支持选中定位与撤销。' },
  { id: '05', week: '第5周', title: '改方案与验错', short: '校验与换件', icon: ShieldCheck, color: 'orange', owner: '研发 / 测试', output: '规则检查与改动预览', detail: '检查供电、电平、方向、总线与复用，标记未知值并追踪换件影响。' },
  { id: '06', week: '第6周', title: '交付内部首版', short: '工程包导出', icon: FileArrowDown, color: 'orange', owner: '项目负责人', output: '首版内部工程包', detail: '锁定依赖、规则、报价引用和指定修订，演示中文输入到导出再重开的完整链路。' },
  { id: '07', week: '第7周', title: '第二套实物复做', short: '独立复现', icon: Cube, color: 'green', owner: '实物组', output: '第二套样机与问题清单', detail: '不依赖口头补充，按冻结包复做并记录检测结论、返工与授权边界。' },
  { id: '08', week: '第8至13周', title: '试用、修正与定价', short: '验证闭环', icon: UsersThree, color: 'green', owner: '全员', output: '验证报告与下一步建议', detail: '完成试用、独立复现、修正回归与定价验证，有证据才扩展第二个设计族。' },
]

const deliverables = [
  { icon: ListChecks, title: '需求分析', desc: '功能清单 · 设计假设', accent: 'blue' },
  { icon: Cpu, title: '硬件架构', desc: '系统组成 · 电源与接口', accent: 'purple' },
  { icon: Stack, title: '器件选型', desc: '物料清单 · 替代方案', accent: 'orange' },
  { icon: MapPin, title: '供应链与成本', desc: '单台估价 · 采购建议', accent: 'green' },
  { icon: BracketsCurly, title: '电路与固件', desc: '接线表 · 固件思路', accent: 'blue' },
  { icon: Cube, title: '结构设计', desc: '外壳布局 · 装配建议', accent: 'purple' },
  { icon: ShieldCheck, title: '验证与测试', desc: '测试计划 · 风险清单', accent: 'orange' },
  { icon: FileArrowDown, title: '方案交付', desc: '打样准备 · 文档下载', accent: 'green' },
]

export const examples = [
  {title:'智能眼镜',tag:'可穿戴',cover:'smart-glasses',idea:'做一副黑框智能眼镜，轻触镜腿就能切换音乐，并可以通过振动提醒来电。'},
  {title:'桌面温湿度计',tag:'环境监测',cover:'desktop-thermohygrometer',idea:'免焊接、有正面显示屏、由电脑供电的桌面温湿度计，预算一百元。'},
  {title:'桌面 3D 打印机',tag:'桌面制造',cover:'desktop-3d-printer',idea:'做一台开放框架的桌面 3D 打印机，带移动平台，可以打印小尺寸的 PLA 模型。'},
  {title:'智能温室灌溉',tag:'智慧农业',cover:'herb-garden',idea:'做一个阳台温室灌溉器，土壤变干时自动浇水，水箱缺水时停止并亮灯提醒。'},
  {title:'骑行抬头显示器',tag:'户外运动',cover:'heads-up-glasses',idea:'做一款能显示速度和里程的自行车抬头显示器，白天清晰可读，户外防溅水。'},
  {title:'桌面六轴机械臂',tag:'桌面机器人',idea:'做一台桌面六轴教学机械臂，用按键控制夹取轻质积木，支持重复演示。'}
]

export function Examples({choose,compact=false}) {
  return <div className={compact?'sample-grid':'sample-gallery'}>
    {(compact?examples.slice(0,4):examples).map(project=>
      <button type="button" key={project.title} onClick={()=>choose(project.idea)} className="sample" aria-label={'使用示例：'+project.title}>
        <span className="sample-cover">
          {!compact && <Frame/>}
          {project.cover ? <img src={'/blueprint/'+project.cover+'.png'} alt="" loading={compact?'eager':'lazy'}/> : <LineArt robotArm/>}
        </span>
        <span className="sample-caption"><strong>{project.title}</strong>
          {compact && <><span className="sample-meta"><span>{project.tag}</span><span>灵感</span></span>
            <span className="sample-open"><ArrowUpRight size={13}/>使用示例</span></>}
        </span>
      </button>
    )}
  </div>
}

function Showcase({choose}) {
  const [tab,setTab]=useState(0)
  return <div className="showcase">
    <div className="showcase-tabs">{['需求','物料','接线','结构'].map((name,i)=>
      <button key={name} aria-pressed={tab===i} onClick={()=>setTab(i)}>{name}</button>)}</div>
    <div className="showcase-content">
      {tab===0 && <LineArt robotArm/>}
      {tab===1 && <div className="demo-parts">
        <p><Cpu/>主控开发板 <b>1 块</b></p><p><Gear/>关节舵机 <b>6 个</b></p><p><HardDrives/>直流电源 <b>1 个</b></p>
      </div>}
      {tab===2 && <div className="demo-wires"><span>主控开发板</span><ArrowRight/><span>舵机驱动板</span><ArrowRight/><span>舵机组</span></div>}
      {tab===3 && <div className="demo-mech"><LineArt robotArm/><p>底座固定 · 多轴关节 · 末端夹爪</p></div>}
    </div>
    <button className="demo-use" onClick={()=>choose(examples.at(-1).idea)}>设计一台桌面机械臂 <ArrowUpRight size={15}/></button>
  </div>
}

export function LandingSections({choose,focus,showDetails}) {
  return <>
    <section className="how-section" id="how-it-works">
      <div><h2>让想法<br/>变成实物</h2>
        <p>描述用途、预算和使用场景。蓝图会把你的想法变成一份硬件设计初稿，列出可选器件、接线建议、固件思路和装配方法。</p>
        <button className="blue-action" onClick={focus}>[ 输入我的想法 ]</button>
      </div>
      <Showcase choose={choose}/>
    </section>
    <section className="manifesto">
      <h2>你想做的东西，<br/>也许还<strong>不存在。</strong></h2>
      <div className="study">
        <div><LineArt robotArm/></div>
        <img src="/blueprint/desktop-3d-printer.png" alt="桌面 3D 打印机" loading="lazy"/>
        <div><LineArt/></div>
      </div>
    </section>
    <section id="plan" className="screen-hand">
      <div><h2>从屏幕<br/>到 <ArrowsLeftRight weight="thin"/> 手中</h2>
      {[[Stack,deliverables.length,'方案部分','plan'],[ListChecks,phaseData.length,'项目阶段','timeline'],[Cube,examples.length,'硬件示例','community']].map(([Icon,count,name,id])=>
        <button className="fact" key={name} onClick={()=>id==='community'?document.getElementById(id).scrollIntoView():showDetails(id)}>
          <Icon weight="duotone" size={48}/><b>[{String(count).padStart(2,'0')}]</b><span>{name} <ArrowUpRight size={18}/></span>
        </button>
      )}</div>
    </section>
    <section className="community-section" id="community">
      <div><h2>从一个想法<br/>开始动手</h2><span>项目示例</span></div>
      <Examples choose={choose}/>
    </section>
    <footer className="site-footer">
      <div><h2>让每个想法<br/>都有一张蓝图。</h2><LineArt robotArm/>
        <button onClick={focus}>[ 返回顶部，开始设计 ]</button></div>
      <Wordmark/>
      <div className="footer-links"><span>蓝图 · 智能硬件设计</span>
        <button onClick={()=>showDetails('plan')}>方案内容</button>
        <button onClick={()=>showDetails('timeline')}>九十天计划</button>
      </div>
    </footer>
  </>
}

export function Details({type,close}) {
  const ref=useRef(null)
  const schedule=type==='timeline'
  useEffect(()=>{ref.current.showModal()},[])
  return <dialog ref={ref} className="modal" onClose={close} aria-labelledby="details-title">
    <div className="modal-heading"><h2 id="details-title">{schedule?'九十天实施计划':'方案内容'}</h2>
      <button aria-label="关闭" onClick={()=>ref.current.close()}><X size={19}/></button>
    </div>
    {(schedule?phaseData:deliverables).map(({icon:Icon,title,desc,week,detail,owner,output})=>
      <article className="details-row" key={title}>
        <Icon size={20}/><div><b>{schedule?week+' · ':''}{title}</b><p>{desc||detail}</p>
        {schedule&&<small>{owner} · {output}</small>}</div>
      </article>)}
  </dialog>
}
