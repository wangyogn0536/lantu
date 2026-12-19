import {createHash} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import {taobaoProduct} from '../../shared/taobao.js'
import {bestListing,partSpec,productPhoto,publicSearch} from './productSearch.mjs'

// One shared library of public goods, separate from accounts and immutable plans.
// Keys contain only normalized public model/spec tokens, not user or project data.
export function createPartCatalog({filename,search=publicSearch,photo=productPhoto,clock=Date.now,delay=1500}={}) {
  if (!filename) {
    const dir=join(process.cwd(),'.blueprint-data')
    mkdirSync(dir,{recursive:true,mode:0o700})
    filename=join(dir,'taobao.sqlite')
  }
  const db=new DatabaseSync(filename)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, spec TEXT NOT NULL UNIQUE, listing TEXT NOT NULL,
      mime TEXT NOT NULL, image BLOB NOT NULL
    )`)
  const find=db.prepare('SELECT listing FROM products WHERE id=?')
  const image=db.prepare('SELECT mime,image FROM products WHERE id=?')
  const save=db.prepare('INSERT OR IGNORE INTO products (id,spec,listing,mime,image) VALUES(?,?,?,?,?)')
  const pending=new Set(), retry=new Map()
  let tail=Promise.resolve(),closed=false,nextSearch=0

  function coolDown(id,status,ms) {
    if (retry.size>=1000) retry.delete(retry.keys().next().value)
    retry.set(id,{status,until:clock()+ms})
  }

  async function collect(id,spec) {
    if (closed || find.get(id)) return
    if (nextSearch>clock()) await wait(nextSearch-clock())
    if (closed) return
    nextSearch=clock()+delay
    const item=bestListing(spec,await search(spec.query))
    if (!item) return coolDown(id,'missing',6*3600000)
    if (closed) return
    const {type,bytes}=await photo(item.image)
    if (closed) return
    const date=new Date(clock()+8*3600000).toISOString().slice(0,10)
    const pack=item.title.match(/(?:^|[^\d.])(\d{1,5})\s*(只|个|片|颗|条|根)(?:装|[)）】]|$)/)
    const listing={title:item.title,shop:item.shop,price:item.price,source:item.source,url:item.url,
      originalImage:item.image,image:'/api/taobao/image?id='+id,date,
      info:pack?pack[1]+' '+pack[2]+'装':undefined}
    // A single insert publishes the price, seller and verified image together.
    save.run(id,spec.key,JSON.stringify(listing),type,bytes)
  }

  function lookup(part) {
    if (taobaoProduct(part)) return null
    const spec=partSpec(part)
    if (!spec) return {status:'skipped'}
    const id=createHash('sha256').update(spec.key).digest('hex')
    const row=find.get(id)
    if (row) return {status:'ready',product:JSON.parse(row.listing)}
    const failed=retry.get(id)
    if (failed?.until>clock()) return {status:failed.status}
    retry.delete(id)
    if (!pending.has(id)) {
      if (pending.size>=160) return {status:'unavailable'}
      pending.add(id)
      tail=tail.then(()=>collect(id,spec))
        .catch(()=>coolDown(id,'unavailable',60000))
        .finally(()=>pending.delete(id))
    }
    return {status:'pending'}
  }

  return {
    resolve:parts=>parts.map(lookup),
    image:id=>image.get(id),
    settled:()=>tail,
    close(){closed=true;db.close()}
  }
}
