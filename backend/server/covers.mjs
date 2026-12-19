import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {PlanError} from './generate.mjs'
import {generateImage,productPrompt,structurePrompt} from './seedream.mjs'

function fingerprint(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

// The first image uses the project ID. Existing local revisions already use -vN.
function version(id) {
  const match=/^(.+)-v([1-9]\d{0,8})$/.exec(id)
  return match?{root:match[1],revision:Number(match[2])}:{root:id,revision:0}
}

// Only a finished JPEG (or a short, sanitized failure reason) is retained.
// Keeping the image out of localStorage avoids exhausting the text history quota.
export function createCovers({filename,render=generateImage}={}) {
  if (!filename) {
    const dir=join(process.cwd(),'.blueprint-data')
    mkdirSync(dir,{recursive:true,mode:0o700})
    filename=join(dir,'images.sqlite')
  }
  const db=new DatabaseSync(filename)
  db.exec(`CREATE TABLE IF NOT EXISTS covers(
    owner TEXT NOT NULL, project TEXT NOT NULL, created INTEGER NOT NULL,
    jpeg BLOB, error TEXT, PRIMARY KEY(owner,project)
  );
  CREATE TABLE IF NOT EXISTS structure_views(
    owner TEXT NOT NULL, project TEXT NOT NULL, source TEXT NOT NULL, view TEXT NOT NULL,
    jpeg BLOB, error TEXT, PRIMARY KEY(owner,project,view),
    FOREIGN KEY(owner,project) REFERENCES covers(owner,project) ON DELETE CASCADE
  )`)
  const get=db.prepare('SELECT jpeg,error FROM covers WHERE owner=? AND project=?')
  const save=db.prepare('INSERT OR REPLACE INTO covers(owner,project,created,jpeg,error) VALUES(?,?,?,?,?)')
  const getView=db.prepare('SELECT jpeg,error FROM structure_views WHERE owner=? AND project=? AND source=? AND view=?')
  const saveView=db.prepare('INSERT OR REPLACE INTO structure_views(owner,project,source,view,jpeg,error) VALUES(?,?,?,?,?,?)')
  const byOwner=db.prepare('SELECT project,jpeg IS NOT NULL AS ready FROM covers WHERE owner=? ORDER BY created DESC,rowid DESC')
  const remove=db.prepare('DELETE FROM covers WHERE owner=? AND project=?')
  function versions(owner,root) {
    return byOwner.all(owner).flatMap(({project,ready})=>{
      const v=version(project)
      return ready && v.root===root?[{id:project,revision:v.revision}]:[]
    }).sort((a,b)=>a.revision-b.revision)
  }
  function trim(owner) {
    // Keep twenty projects, not twenty images. A new revision must not evict its own original.
    const keep=new Set()
    for (const {project} of byOwner.all(owner)) {
      const {root}=version(project)
      if (keep.size<20) keep.add(root)
      else if (!keep.has(root)) remove.run(owner,project)
    }
  }
  const running=new Map()
  const recent=[]
  const shutdown=new AbortController()

  function sourceImage(owner,id,source) {
    const jpg=get.get(owner,id)?.jpeg
    if (!jpg || fingerprint(jpg)!==source) {
      throw new PlanError(409,'找不到与当前页面一致的概览原图，请重新打开项目。')
    }
    return jpg
  }

  function lookup(owner,id,view='cover',source='') {
    if (view!=='cover') sourceImage(owner,id,source)
    if (running.has([owner,id,view,source].join(':'))) return {status:'pending'}
    const row=view==='cover' ? get.get(owner,id) : getView.get(owner,id,source,view)
    if (row?.jpeg) return {status:'ready',jpeg:row.jpeg,source:view==='cover'?fingerprint(row.jpeg):source}
    return row ? {status:'failed',error:row.error} : {status:'idle'}
  }

  function start(owner,id,project,view='cover',source='') {
    const derived=view!=='cover'
    const existing=lookup(owner,id,view,source)
    if (existing.status==='pending' || existing.status==='ready') return existing.status
    const prompt=derived?structurePrompt(view,project):productPrompt(project)
    // Never accept a reference URL or image supplied by the browser.
    let reference=derived?sourceImage(owner,id,source):undefined
    if (!derived && project.imageEdit) {
      const {base}=project.imageEdit
      const target=version(id)
      const origin=typeof base?.id==='string' && version(base.id)
      if (!origin || origin.root!==target.root || origin.revision>=target.revision) {
        throw new PlanError(409,'请使用同一项目中已生成的预览图作为参考。')
      }
      reference=sourceImage(owner,base.id,base.source)
    }
    const now=Date.now()
    while (recent.length && recent[0]<=now-60000) recent.shift()
    if (running.size>=3 || recent.length>=6) throw new PlanError(429,'效果图生成较频繁，请稍后重试。')
    recent.push(now)
    const job=[owner,id,view,source].join(':')
    // Independent of the HTTP response: switching tabs or refreshing never pays twice.
    const task=Promise.resolve().then(()=>render(prompt,{signal:shutdown.signal,reference}))
      .then(jpeg=>({jpeg,error:null}),e=>({
        jpeg:null,error:e instanceof PlanError?e.message:'产品效果图生成失败，请稍后重试。'
      }))
      .then(({jpeg,error})=>{
        if (shutdown.signal.aborted) return
        if (derived) {
          const current=get.get(owner,id)?.jpeg
          if (current && fingerprint(current)===source) saveView.run(owner,id,source,view,jpeg,error)
          return
        }
        save.run(owner,id,now,jpeg,error)
        trim(owner)
      })
      .catch(()=>{ /* A failed local write must not invalidate the hardware plan. */ })
      .finally(()=>running.delete(job))
    running.set(job,task)
    return 'pending'
  }
  return {lookup,versions,start,close(){shutdown.abort();db.close()}}
}
