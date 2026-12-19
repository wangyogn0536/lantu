import React,{useEffect,useRef,useState} from 'react'
import {ArrowUpRight,CaretRight,ImageBroken,Storefront,X} from '@phosphor-icons/react'
import {searchTaobao,taobaoSearch} from './plan.js'
import {snapshotDate} from '../../shared/taobao.js'

function ProductPhoto({product,large=false}) {
  const [failed,setFailed]=useState(false)
  return failed ? <span className="missing-photo"><ImageBroken size={24}/>暂无图片</span> :
    <img src={product.image} alt={large ? product.title : ''} loading={large?'eager':'lazy'}
      decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
}

function Price({product}) {
  return <><span className="goods-price">¥{product.price.toFixed(2)}</span>
    {product.info && <span className="goods-pack">{product.info}</span>}</>
}

export function ProductThumb({part,product,open}) {
  return <button type="button" className="goods-thumb" onClick={open} aria-haspopup="dialog"
    aria-label={'查看淘宝商品图：'+part.name} title={product.title}>
    <ProductPhoto key={product.image} product={product}/>
  </button>
}

export function ProductQuote({product,open}) {
  return <button type="button" className="goods-quote" onClick={open} aria-haspopup="dialog" title={product.title}>
    淘宝参考 <Price product={product}/><span className="goods-shop">{product.shop}</span><CaretRight size={12}/>
  </button>
}

export function ProductDialog({part,product:snapshot,close}) {
  const ref=useRef(null)
  const [results,setResults]=useState([])
  const [index,setIndex]=useState(0)
  const [status,setStatus]=useState('正在搜索淘宝商品…')
  useEffect(()=>{ref.current.showModal()},[])
  useEffect(()=>{
    if (snapshot) return
    const controller=new AbortController()
    searchTaobao(part,controller.signal).then(items=>{
      if (controller.signal.aborted) return
      setResults(items)
      if (!items.length) setStatus('没有找到带图片和价格的淘宝商品。')
    }).catch(error=>{
      if (!controller.signal.aborted) setStatus(error.message)
    })
    return ()=>controller.abort()
  },[part,snapshot])
  const product=snapshot||results[index]
  return <dialog className="modal goods-dialog" ref={ref} aria-labelledby="goods-heading" onCancel={close}
    onClick={e=>{if(e.target===ref.current) close()}}>
    <div>
      <div className="modal-heading"><h2 id="goods-heading">淘宝商品参考</h2>
        <button type="button" aria-label="关闭商品详情" onClick={close}><X size={19}/></button>
      </div>
      {product ? <>
        <div className="goods-large"><ProductPhoto key={product.image} product={product} large/></div>
        {results.length>1 && <div className="goods-choices">
          {results.map((item,i)=><button key={i} onClick={()=>setIndex(i)} aria-pressed={index===i} aria-label={item.title}>
            <ProductPhoto product={item}/>
          </button>)}
        </div>}
        <h3>{product.title}</h3>
        <div className="goods-store"><Storefront size={15}/>{product.shop}</div>
        <div className="goods-details"><Price product={product}/></div>
        <p>{snapshot ? <>{product.source ?
          <a href={product.source} target="_blank" rel="noopener noreferrer">公开收录价<ArrowUpRight size={12}/></a>
          : '淘宝联盟收录价'}
          {' · '+(product.date||snapshotDate)}，非实时单价。</> : '淘宝联盟搜索结果，非指定规格报价。'}
          请核对型号、规格和包装数量。</p>
      </> : <p role="status">{status}</p>}
      <a className="goods-search" href={product?.url || taobaoSearch(product ? {name:product.title} : part)}
        target="_blank" rel="noopener noreferrer">
        {product?.url?'查看淘宝商品':product?'去淘宝搜同款':'去淘宝搜索'}<ArrowUpRight size={15}/></a>
    </div>
  </dialog>
}
