// Only send a component code or a short list of public hardware specifications.
// Never send the project, prompts, arbitrary free text, or account identifiers.
function normalize(text) {
  return text.normalize('NFKC').toUpperCase().replace(/[‐‑–—]/g,'-')
    .replace(/Μ/g,'U').replace(/欧姆?|Ω/g,'OHM').replace(/(\d)瓦/g,'$1W')
    .replace(/(\d)\s*[×*X]\s*(?=\d)/g,'$1X').replace(/(\d)\s+(?=(?:V|W|MAH|MA|A|UF|NF|MM|OHM|GB)\b)/g,'$1')
    .replace(/(\d+)GB/g,'$1G').replace(/(\d+)毫米/g,'$1MM')
    .replace(/(\d)KOHM/g,'$1K').replace(/(\d)英寸/g,'$1寸')
}
const families=[
  ['充电器',/充电器|充电头/],['适配器',/适配器|电源头/],
  ['飞控板',/飞控/],['遥控接收机',/遥控接收机|接收器|接收机/],['遥控器',/遥控器/],
  ['电池盒',/电池盒|AA串联|AA电池架/],
  ['电池座',/电池座|电池盒|电池夹|电池架|电池扣/],
  ['电池',/电池|电芯/,/电池座|电池盒|电池夹|电池架|电池扣|充电器|保护板/],
  ['轻触开关',/轻触开关|轻触按键|轻触按钮/],
  ['拨动开关',/拨动开关|滑动开关/],
  ['喇叭',/喇叭|扬声器/],
  ['TF卡',/TF卡|MICRO ?SD|内存卡|存储卡/,/读卡器|卡座|模块|播放/],
  ['电容',/电容|MLCC/],['电阻',/电阻/],['保险丝',/保险丝|PPTC/],
  ['空心杯电机',/空心杯/],['电机',/电机|马达/],['舵机',/舵机/],['水泵',/水泵|潜水泵/],
  ['硅胶线',/硅胶线/],['螺丝',/螺丝|螺钉/],['轴承',/轴承/],
  ['亚克力板',/亚克力板/],['鹅颈管',/鹅颈管|鹅颈软管|金属软管/],
  ['电位器',/电位器/],['电感',/电感/],['按钮开关',/按钮开关/],
  ['螺旋桨',/螺旋桨|正反桨/],['车把夹',/车把.*支架|车把夹/],
  ['排针',/排针/],['排母',/排母/],['接线端子',/接线端子/],
  ['降压模块',/降压模块/],['升压模块',/升压模块/],['充电模块',/充电模块|充电板/],
  ['风扇',/风扇/],['散热片',/散热片/],
  ['灯带',/灯带|灯条/],['灯珠',/灯珠/],['显示屏',/显示屏|液晶屏|OLED|TFT/],
  ['开发板',/开发板|核心板|最小系统/],['传感器',/传感器|感应模块|探头/],
  ['蜂鸣器',/蜂鸣器/],['继电器',/继电器/],['磁编码器',/磁编码器|磁性编码器/],['编码器',/编码器/]
]
const units=/(\d+(?:\.\d+)?)(MAH|OHM|MM|UF|NF|PF|UH|KHZ|MHZ|GHZ|MA|MV|KW|W|V|A|G|K|寸|节)(?![A-Z])/g
function specs(text) {
  const terms = [...text.matchAll(units)].map(m=>m[0])
  if (/\d节/.test(text)) terms.push(text.match(/\d节/)[0])
  const shape=text.match(/\d+(?:\.\d+)?X\d+(?:\.\d+)?/)
  if (shape) {
    const tail=terms.indexOf(shape[0].split('X')[1]+'MM')
    if (tail>=0) terms.splice(tail,1)
    terms.push(shape[0])
  }
  const extra=text.match(/\b(?:0402|0603|0805|1206|1210)\b|SOT-?\d{2,3}|(?<![A-Z])AAA?(?![A-Z])|\bM\d+(?=X|\b)|贴片|直插|共阳|共阴|有源|无源|公对母|母对母|公对公/g)
  return [...new Set([...terms,...(extra||[]).map(s=>s.replaceAll('-',''))])].sort()
}

export function partSpec(part) {
  const name=part.name.trim(), model=(part.model||'').trim()
  const text=normalize(name+' '+model)
  if (/定制|自定义|打印件|外壳|壳体|加工|套装|[、@]|https?:|密码|密钥|TOKEN|SECRET|\d{9}/i.test(text)) return null
  const main=normalize(model.replace(/[（(].*?[）)]/g,'')+' '+name)
  const code=main.match(/\bDFPLAYER\s*MINI\b|\b(?:[12]N\d{3,}|(?:24|25|74|93)[A-Z]{1,4}\d+|[A-Z]\d{3,}|[A-Z]{2,10}(?:-[A-Z]+)*[-_]?\d)[A-Z0-9]*(?:[-.][A-Z0-9]+)*\b/g)
    ?.find(s=>s.length>=4 && s.length<=30 && !/^(?:USB|TYPE|PWM|LED|RGB|WIFI|SOT|TSSOP|LQFP|FR|AWG|IP|DC|AC|TF|LCD|ABS|SMD|AAA?)-?\d/i.test(s))
  let family=families.find(([,pattern])=>pattern.test(normalize(name))) ||
    (!code && families.find(([,pattern])=>pattern.test(main)))
  const tokens=specs(main.replace(/贴片\/直插|直插\/贴片/g,''))
  if (!code && (!family || !tokens.length)) {
    // For a named generic module, require the complete hardware phrase in
    // the listing. Do not send arbitrary unrecognized plan text as a query.
    const phrase=main.match(/(?:红外避障|光敏|霍尔|超声波|雨滴|水位|火焰|烟雾|环境光|人体感应|振动|震动|声音检测|电容触摸|温湿度|土壤湿度|蓝牙音频|语音播报|继电器|升压|降压)(?:传感器|感应器|开关|模块|探头)/)?.[0]
    if (!phrase) return null
    family=[phrase,new RegExp(phrase)]
  }
  const kind=family?.[0] || ''
  // A holder and its cell often share a part number; likewise chips and boards.
  const form=/电池|开发板|飞控板/.test(kind)?kind:/最小系统|开发板|核心板/.test(text)?'开发板':/模块|转接板|小板/.test(text)?'模块':/裸片|芯片|裸芯/.test(text)?'芯片':''
  const modelKey=code?.replace(/[-_\s]/g,'') || ''
  const digits=code ? tokens.filter(t=>!code.includes(t)) : tokens
  const key=[modelKey || kind,form,...digits].join('|')
  const query=code ? [code, /电池|开发板|飞控板/.test(form)?form:''].join(' ').trim()
    : [kind,...tokens.slice(0,4)].join(' ').replaceAll('OHM','欧').replace(/(\d)X(\d)/g,'$1x$2')
  return {key,query,modelKey,family,form,digits}
}

export function bestListing(spec,items) {
  const {modelKey,family,form,digits}=spec
  const ranked=[]
  const modelPattern=modelKey && new RegExp('(?:^|[^A-Z0-9])'+modelKey.replaceAll('.','\\.')+'(?![A-Z0-9])')
  for (const item of items) {
    if (!item?.title || !item.shop || !item.image || !Number.isFinite(item.price) || item.price<=0) continue
    const title=normalize(item.title)
    if (/代购|维修服务|保护壳|收纳盒|说明书|仿真模型|空板|仅外壳|配套外壳|差价链接/.test(title)) continue
    const words=title.replace(/[-_]/g,'').replace(/DFPLAYER\s+MINI/g,'DFPLAYERMINI')
    if (modelPattern && !modelPattern.test(words)) continue
    const sameKind=family && family[1].test(title)
    if (family?.[2]?.test(title)) continue
    if ((!modelKey || form.includes('电池') || form==='飞控板') && !sameKind) continue
    if (form==='开发板' && !/开发板|核心板|最小系统/.test(title)) continue
    if (form==='芯片' && /模块|开发板|转接板/.test(title)) continue
    if (form==='模块' && /裸片|裸芯|底板|支架|转接线/.test(title)) continue
    const values=specs(title)
    // Never select an explicitly conflicting size, voltage or package.
    const matches=t=>values.includes(t)
    const group=t=>t.includes('X')?'dimension':/^(0402|0603|0805|1206|1210)$/.test(t)?'package':
      /^(贴片|直插)$/.test(t)?'mount':t.replace(/^[\d.]+/,'')
    if (digits.some(t=>!matches(t) && (!modelKey || values.some(v=>group(t)===group(v))))) continue
    const variants=values.filter(v=>digits.some(t=>group(t)===group(v)) && !digits.includes(v))
    const score=digits.filter(matches).length*3 + (sameKind?2:0) + (form && title.includes(form)?1:0)
      - variants.length - (/议价|询价|差价/.test(title)?3:0)
    ranked.push({item,score})
  }
  return ranked.sort((a,b)=>b.score-a.score)[0]?.item || null
}

// Publicly indexed Taobao listings. Read the displayed list price (not the
// coupon price), and never follow a purchase, affiliate or redirect link.
export function parseListings(html) {
  const items=[]
  for (const segment of html.split('<li>').slice(1,100)) {
    const row=segment.split('</a>',1)[0]
    const path=row.match(/^<a href="(\/goods_[\w-]+\.html)"/)?.[1]
    const image=row.match(/<img [^>]*src="(https:\/\/img\.alicdn\.com\/bao\/uploaded\/[\w.!/-]+)"/)?.[1]
    const fields=row.match(/<em><b>([\d.]+)<\/b><i>([^<]*)<\/i>(?:<s>([\d.]+)<\/s>)?<\/em><h4>([^<]+)<\/h4><p b><i>[^<]*<\/i><i>([^<]+)<\/i>/)
    if (!path || !image || !fields || (fields[2]==='券后价' && !fields[3])) continue
    const price=Number(fields[3]||fields[1])
    if (price>0 && price<=1e8) items.push({title:fields[4].trim(),shop:fields[5].trim(),price,image,source:'https://tao.hooos.com'+path})
  }
  return items
}

async function readBytes(url,limit,request) {
  const res=await request(url,{redirect:'error',signal:AbortSignal.timeout(8000)})
  if (!res.ok || Number(res.headers.get('content-length'))>limit) throw new Error('商品资源不可用')
  const chunks=[]
  let size=0
  for await (const chunk of res.body) {
    size+=chunk.length
    if (size>limit) throw new Error('商品资源过大')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
export async function publicSearch(query,request=fetch) {
  const html=(await readBytes('https://tao.hooos.com/search?w='+encodeURIComponent(query),512000,request)).toString()
  if (!html.includes('</html>') || /访问频繁|验证码/.test(html)) throw new Error('商品页暂不可用')
  return parseListings(html)
}
export async function productPhoto(url,request=fetch) {
  if (!/^https:\/\/(?:img|gw)\.alicdn\.com\/(?:bao\/uploaded\/|imgextra\/|i\d\/)[\w.!/-]+$/.test(url) || url.includes('..')) {
    throw new Error('商品图片地址无效')
  }
  const bytes=await readBytes(url,1_500_000,request)
  if (bytes.length<256) throw new Error('商品图片不完整')
  const type=bytes.readUInt16BE(0)===0xffd8 && bytes[2]===255?'image/jpeg'
    : bytes.toString('hex',0,8)==='89504e470d0a1a0a'?'image/png'
    : bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP'?'image/webp':null
  if (!type) throw new Error('非商品图片')
  return {type,bytes}
}
