import React, {useEffect,useRef,useState} from 'react'
import {Check,CircleNotch,X} from '@phosphor-icons/react'
import './refinement.css'

export function GenerationStatus({children}) {
  const [seconds,setSeconds] = useState(0)
  useEffect(()=>{
    const started = Date.now()
    const timer = setInterval(()=>setSeconds(Math.floor((Date.now()-started)/1000)),1000)
    return ()=>clearInterval(timer)
  },[])
  return <div role="status" className="generating">
    <CircleNotch size={17}/>{children}<span aria-hidden="true"> · {seconds} 秒</span>
  </div>
}

export default function Refinement({draft,busy,error,confirm,abort,close}) {
  const dialog = useRef(null)
  const inputs = useRef([])
  const [choices,setChoices] = useState({})
  const [custom,setCustom] = useState({})
  const [invalid,setInvalid] = useState(null)
  useEffect(()=>{dialog.current.showModal()},[])

  function select(index,choice) {
    setInvalid(null)
    setChoices(prev=>({...prev,[index]:choice}))
    if (choice===3) requestAnimationFrame(()=>inputs.current[index]?.focus())
  }

  function submit(skip) {
    if (busy) return
    const answers = draft.questions.map(({question,options},i)=>{
      const choice = choices[i]
      const answer = skip || choice==null ? null : choice===3 ? (custom[i] || '').trim() : options[choice]
      return {question,answer}
    })
    const empty = answers.findIndex(item=>item.answer==='')
    if (empty!==-1) {
      setInvalid(empty)
      inputs.current[empty]?.focus()
      return
    }
    setInvalid(null)
    confirm({summary:draft.summary,answers})
  }

  return <dialog ref={dialog} aria-labelledby="refine-heading" className="refine-dialog"
    onCancel={e=>{e.preventDefault();busy?abort():close()}}>
    <form onSubmit={e=>{e.preventDefault();submit(false)}}>
      <div className="modal-heading">
        <h2 id="refine-heading">完善设计</h2>
        <button type="button" title="返回修改需求" aria-label="返回修改需求" disabled={busy} onClick={close}><X size={18}/></button>
      </div>
      <div className="refine-content">
        <p className="refine-summary"><strong>AI 摘要</strong>{draft.summary}</p>
        {draft.questions.map(({question,options},i)=>
          <fieldset key={i} disabled={busy}>
            <legend><span>{i+1}.</span> {question}</legend>
            <div className="refine-options">
              {[...options,'Other'].map((option,j)=>
                <label key={j}>
                  <input type="radio" className="sr-only" name={'question-'+i} value={j}
                    checked={choices[i]===j} onChange={()=>select(i,j)}/>
                  <span>{option}{choices[i]===j && <Check size={14} weight="bold" aria-hidden="true"/>}</span>
                </label>
              )}
            </div>
            {choices[i]===3 && <>
              <input ref={node=>{inputs.current[i]=node}} className="refine-custom" type="text"
                autoComplete="off" maxLength={240} placeholder="输入你的选择" aria-label={'第'+(i+1)+'题自定义答案'}
                aria-invalid={invalid===i} value={custom[i] || ''} onChange={e=>{
                  setCustom({...custom,[i]:e.target.value})
                  setInvalid(null)
                }}/>
              {invalid===i && <p className="refine-error" role="alert">请输入自定义答案，或选择上面的其他选项。</p>}
            </>}
          </fieldset>
        )}
      </div>
      <div className="refine-footer">
        {busy ? <>
          <GenerationStatus>正在生成硬件方案</GenerationStatus>
          <button type="button" onClick={abort}>停止生成</button>
        </> : <>
          {error ? <p role="alert" className="refine-error">{error}</p> : <p>未作答的部分由 AI 决定。将根据当前方案生成一张效果图。</p>}
          <button type="button" onClick={()=>submit(true)}>全部跳过</button>
          <button className="refine-submit" type="submit">生成方案</button>
        </>}
      </div>
    </form>
  </dialog>
}
