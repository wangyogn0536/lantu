// Only this turn can authorize a preview proposal. History, model suggestions
// and changed plan fields are not evidence of a request to spend an image call.
const decline=/(?:不用|不必|不要|无需|不需|别|禁止|取消|暂不|先不|不想|不再|不去|不改|不出|不生|不画|不重新)[^,。;!?]{0,12}(?:图|重绘|重画|渲染)/
const keep=/(?:图[片像]?|画面|预览)(?:先|暂时|保持|就|也|还是|可以){0,2}(?:不变|照旧|(?:不用|不必|不需要|无需|不要|别|不)(?:再|重新|继续)?(?:改|更新|重做|重绘|变|重画|生成|调整|动|换|画))/
const discussion=/是否需要|需不需要|要不要|有必要|(?:如何|怎么|为什么要)(?:生图|出图|生成|改图|重绘)|(?:生图|出图|重绘|改图|生成图片|生成预览图|生成效果图)[^,。;!?]{0,8}(?:收费|费用|多少钱|价格|额度|成本|太贵)/
const draw=/(?:生图|出图|改图|重绘|重画|重新渲染|画一张|再画一版)(?!纸|标|表)/
const action=/(?:生成|绘制|渲染|画|出|更新|修改|更改|调整|重做|换|做|来|想要|看一下)(?:一下|下|个|一张|一版|张|新的?|这个|当前|一幅|一份|产品|外观|修改后|调整后|的){0,5}(?:预览图|效果图|渲染图|示意图|图片|图像|新图|图)(?!纸|标|表)/
const imageFirst=/(?:预览图|效果图|渲染图|图片|图中|图里|图上|这张图)[^,。;!?]{0,16}(?:改成|换成|变成|修改|调整|替换|去掉|改为|换为|重做|更新|重新生成)/

export function requestsPreview(message,mode='auto') {
  if (mode==='ask' || typeof message!=='string') return false
  const text=message.normalize('NFKC').trim().toLowerCase()
  const s=text.replace(/\s+/g,'')
  if (!s || decline.test(s) || keep.test(s) || discussion.test(s)) return false
  if (/\b(?:do not|don't|no need to|without)\b[^,.!?]{0,35}\b(?:image|preview|render|picture)\b/.test(text)) return false
  if (draw.test(s) || action.test(s) || imageFirst.test(s)) return true
  if (/\b(?:generate|create|redraw|regenerate|edit|update|change|render)\b[^,.!?]{0,32}\b(?:image|preview|render|picture)\b/.test(text)) return true
  // “修改预览图” permits a visual description without repeating the word 图.
  // The selector persists, so a later cost or engineering request is not consent.
  if (mode!=='image' || /预算|成本|报价|价格|单价|贵|便宜|降价|省钱|费用|接线|固件|代码|采购|物料|电路|budget|cost|price/.test(s)) return false
  return /外观|外壳|配色|颜色|背景|造型|材质|视角|画面|风格|镜头|光线|渲染|色|磨砂|亮面|透明|放大|缩小|圆角|改成|换成|换个|加粗|加宽|调亮|调暗|移到|去掉|再来一版|再.{0,3}一点/.test(s)
}
