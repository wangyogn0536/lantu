import {createHmac} from 'node:crypto'
import {PlanError} from './generate.mjs'

// TOP: https://developer.alibaba.com/docs/api.htm?apiId=64759
// A search result is a listing, not a verified single-SKU price.
function listing(item) {
  const {item_basic_info:info,price_promotion_info:prices,publish_info:links}=item || {}
  if (![0,'0'].includes(info?.user_type) || typeof info.title!=='string' || typeof info.shop_title!=='string') return null
  const title=info.title.trim(),shop=info.shop_title.trim()
  const price=String(prices?.zk_final_price ?? '')
  if (!title || !shop || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price) || Number(price)<=0) return null
  const image=String(info.pict_url ?? '').replace(/^(?:http:)?\/\//,'https://')
  if (!/^https:\/\/(?:img|gw)\.alicdn\.com\/[\w./!-]+$/.test(image)) return null
  // Never pass through arbitrary redirect, coupon or tracking URLs.
  let url
  try {
    const link=new URL(links?.click_url,'https://item.taobao.com')
    const id=link.searchParams.get('id')
    if (link.hostname==='item.taobao.com' && link.pathname==='/item.htm' && /^\d+$/.test(id)) {
      url='https://item.taobao.com/item.htm?id='+id
    }
  } catch { /* An encrypted product id is not a numeric item link. */ }
  return {title,shop,image,price:Number(price),url}
}

export function createTaobaoSearch(env,request=fetch,clock=Date.now) {
  const key=env.TAOBAO_APP_KEY?.trim(), secret=env.TAOBAO_APP_SECRET?.trim()
  const zone=env.TAOBAO_ADZONE_ID?.trim()
  if (!key || !secret || !/^\d+$/.test(zone)) return null
  return async query=>{
    if (typeof query!=='string' || !query.trim() || query.length>100) throw new PlanError(400,'请提供器件名称或型号。')
    const params={
      method:'taobao.tbk.dg.material.optional.upgrade',app_key:key,adzone_id:zone,
      timestamp:new Date(clock()+8*3600000).toISOString().slice(0,19).replace('T',' '),
      v:'2.0',format:'json',sign_method:'hmac',q:query.trim(),page_size:'20'
    }
    const payload=Object.keys(params).sort().map(k=>k+params[k]).join('')
    params.sign=createHmac('md5',secret).update(payload).digest('hex').toUpperCase()
    try {
      const response=await request('https://eco.taobao.com/router/rest',{
        method:'POST',body:new URLSearchParams(params),redirect:'error',signal:AbortSignal.timeout(6500)
      })
      const data=response.ok && (await response.json())?.tbk_dg_material_optional_upgrade_response
      if (!data) throw new Error()
      const results=data.result_list?.map_data ?? []
      return results.map(listing).filter(Boolean).slice(0,6)
    } catch {
      throw new PlanError(502,'淘宝查询暂时不可用，请前往淘宝搜索。')
    }
  }
}
