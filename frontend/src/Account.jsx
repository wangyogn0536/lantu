import React, {useEffect,useRef,useState} from 'react'
import {Eye,EyeSlash,X} from '@phosphor-icons/react'
import {Emblem,Wordmark} from './Brand.jsx'
import {apiURL} from './api.js'

export async function accountRequest(action, credentials, signal) {
  const session = action === 'session'
  let response
  try {
    response = await fetch(apiURL('/api/auth/'+action),{
      credentials:'include',
      method:session ? 'GET' : 'POST', signal,
      headers:session ? {} : {'Content-Type':'application/json'},
      body:session ? undefined : JSON.stringify(credentials ?? {})
    })
  } catch {
    throw new Error('暂时无法连接蓝图，请检查网络后重试。')
  }
  const data = await response.json().catch(()=>null)
  if (!response.ok || !data || !('user' in data)) throw new Error(data?.error || '账号服务暂不可用。')
  return data.user
}

export default function AccountDialog({intent,onSuccess,onCancel}) {
  const dialog = useRef(null)
  const [register,setRegister] = useState(false)
  const [visible,setVisible] = useState(false)
  const [pending,setPending] = useState(false)
  const [error,setError] = useState('')
  const analyze = intent === 'generate'
  const confirm = intent === 'confirm'
  const action = register ? '注册' : '登录'
  useEffect(()=>{
    dialog.current.showModal()
    dialog.current.querySelector('input').focus()
  },[])

  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const username = form.get('username').trim()
    const password = form.get('password')
    if (register && password!==form.get('confirm')) {
      setError('两次输入的密码不一致。')
      return
    }
    setError('')
    setPending(true)
    try {
      const user = await accountRequest(register?'register':'login',{username,password})
      onSuccess(user)
    } catch (e) {
      setError(e.message)
      setPending(false)
    }
  }

  return <dialog ref={dialog} className="modal account-dialog" aria-labelledby="account-heading"
    onCancel={event=>pending ? event.preventDefault() : onCancel()}>
    <div className="modal-heading">
      <span className="brand"><Emblem/><Wordmark/></span>
      <button type="button" disabled={pending} aria-label="关闭登录窗口" onClick={onCancel}><X size={18}/></button>
    </div>
    <h2 id="account-heading">{register?'注册蓝图账号':'登录蓝图'}</h2>
    <p>{analyze?'已保留你的需求，登录后 AI 会先整理摘要并提出三个问题。'
      :confirm?'登录已过期，使用原账号登录后将按刚才的选择继续生成。'
      :intent==='history'?'登录后查看你在此浏览器生成的方案。':'登录后即可生成和查看你的硬件方案。'}</p>
    <form onSubmit={submit} onInput={()=>setError('')}>
      <label>账号
        <input name="username" required maxLength={48} autoComplete="username" autoCapitalize="none"
          spellCheck={false} placeholder={register?'2–48 位，支持中文、字母和数字':'请输入账号'}/>
      </label>
      <label htmlFor="account-password">密码</label>
      <div className="password-field">
        <input id="account-password" name="password" required type={visible?'text':'password'}
          maxLength={128} autoComplete={register?'new-password':'current-password'}
          placeholder={register?'设置至少 8 位密码':'请输入密码'}/>
        <button type="button" onClick={()=>setVisible(!visible)} aria-label={visible?'隐藏密码':'显示密码'}>
          {visible ? <EyeSlash size={18}/> : <Eye size={18}/>}
        </button>
      </div>
      {register && <label>确认密码
        <input name="confirm" type="password" required maxLength={128} autoComplete="new-password" placeholder="再次输入密码"/>
      </label>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <button className="submit-account" type="submit" disabled={pending}>
        {pending ? '正在'+action+'…' : action+(analyze?'并分析需求':confirm?'并继续生成':'')}
      </button>
    </form>
    <div className="switch-account">
      {register?'已有账号？':'还没有账号？'}
      <button type="button" disabled={pending} onClick={()=>{setError('');setVisible(false);setRegister(!register)}}>
        {register?'返回登录':'注册账号'}
      </button>
    </div>
  </dialog>
}
