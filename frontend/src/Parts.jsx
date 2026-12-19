import React,{useMemo,useState} from 'react'
import {ArrowUpRight,MagnifyingGlass,SlidersHorizontal} from '@phosphor-icons/react'
import {cost,taobaoSearch} from './plan.js'
import {taobaoProduct} from '../../shared/taobao.js'
import {ProductDialog,ProductQuote,ProductThumb} from './Taobao.jsx'

export default function Parts({items,products,category,children}) {
  const [query,setQuery]=useState('')
  const [kind,setKind]=useState('')
  const [filter,setFilter]=useState(false)
  const [selected,setSelected]=useState(null)
  const rows=useMemo(()=>items.map((part,index)=>({part,index,builtin:taobaoProduct(part)})),[items])
  const parts=rows.map(({part,index,builtin})=>({part,index,product:builtin||products[index]?.product,
    status:products[index]?.status})).filter(({part})=>
    (!kind||category(part)[0]===kind) && (part.name+' '+(part.model||'')).toLowerCase().includes(query.trim().toLowerCase()))
  const references=parts.filter(row=>row.product).length
  const {label,amount,unknown}=cost(items)
  return <div className="parts-page">
    <div className="parts-controls">
      <div className="parts-summary"><b>物料清单</b> {parts.length} 项
        {references>0 && <span>{references} 项有淘宝商品参考，标价不计入估算</span>}
      </div>
      {(filter||kind) && <select value={kind} onChange={e=>setKind(e.target.value)} aria-label="物料类别">
        <option value="">全部类别</option>
        {[...new Set(items.map(p=>category(p)[0]))].map(k=><option key={k}>{k}</option>)}
      </select>}
      <button aria-label="筛选物料" title="筛选物料" aria-expanded={filter}
        onClick={()=>{if(filter)setKind('');setFilter(!filter)}}><SlidersHorizontal size={17}/></button>
      <label><MagnifyingGlass size={16}/><input type="search" aria-label="搜索物料" placeholder="搜索物料" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    </div>
    <div className="parts-scroll">
      <table className="parts-table">
        <thead><tr><th>物料</th><th>数量</th><th>估算单价</th><th>估算小计</th></tr></thead>
        <tbody>
        {parts.map(({part,index,product,status})=>{
          const [type,Icon]=category(part)
          const open=()=>setSelected({part,product})
          return <tr key={index}>
            <td><div className="part-description">
              {product ? <ProductThumb part={part} product={product} open={open}/> :
                <div className="part-symbol" data-type={type}><Icon weight="duotone" size={36}/>
                  {status==='pending'?'正在查找…':status==='unavailable'?'查询暂不可用':status==='missing'?'暂无匹配':'暂无商品图'}
                </div>}
              <div className="part-copy">
                <div className="part-heading"><b>{part.name}</b><span className="part-type" data-type={type}><Icon/>{type}</span></div>
                <strong>{part.model}</strong>
                <p>{part.reason}</p>
                <div className="part-meta">
                  {product && <ProductQuote product={product} open={open}/>}
                  {import.meta.env.HAS_TAOBAO_SEARCH ?
                    <button className="inline-link" onClick={()=>setSelected({part})}><MagnifyingGlass size={12}/>搜索淘宝商品</button> :
                    <a aria-label={'去淘宝搜索：'+part.name+' '+(part.model||'')} href={taobaoSearch(part)} target="_blank" rel="noopener noreferrer">去淘宝搜索<ArrowUpRight size={12}/></a>}
                  {part.alternative && <details><summary>替代方案</summary>{part.alternative}</details>}
                </div>
              </div>
            </div></td>
            <td data-label="数量">{part.quantity??'待确认'}</td>
            <td data-label="估算单价">{!Number.isFinite(part.unitPrice)?'待询价':'¥'+part.unitPrice.toFixed(2)}</td>
            <td data-label="小计">{cost([part]).amount}</td>
          </tr>
        })}
        {!items.length ? <tr><td colSpan={4}>物料清单待补充。</td></tr> :
          !parts.length && <tr><td colSpan={4}>没有匹配的物料。<button className="inline-link" onClick={()=>{setQuery('');setKind('')}}>清除筛选</button></td></tr>}
        </tbody>
      </table>
      {children}
      <p className="fine-print">商品图与标价仅供选型参考，可能对应其他规格或整包。预算按方案估算单价计算。</p>
    </div>
    <div className="parts-total"><span>{label} {unknown>0 && ' · '+unknown+' 项待确认'}</span><b>{amount}</b></div>
    {selected && <ProductDialog {...selected} close={()=>setSelected(null)}/>}
  </div>
}
