import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {PlanError} from './generate.mjs'

const MAX_SNAPSHOT = 480_000

/**
 * Local project library.  Projects and immutable revisions live in their own
 * SQLite file so the browser is only a cache; a project can be reopened from
 * another local browser after logging into the same account.
 */
export function createProjects(filename) {
  if (!filename) {
    const dir = join(process.cwd(), '.blueprint-data')
    mkdirSync(dir, {recursive:true, mode:0o700})
    filename = join(dir, 'projects.sqlite')
  }
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      title TEXT NOT NULL,
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL,
      current_revision INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS projects_owner_updated ON projects(owner, deleted, updated DESC);
    CREATE TABLE IF NOT EXISTS project_revisions (
      project_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      owner TEXT NOT NULL,
      created INTEGER NOT NULL,
      reason TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      PRIMARY KEY(project_id, revision)
    );
    CREATE INDEX IF NOT EXISTS project_revisions_owner ON project_revisions(owner, project_id, revision DESC);
  `)
  const getProject = db.prepare('SELECT * FROM projects WHERE id = ? AND owner = ? AND deleted = 0')
  const getRevision = db.prepare('SELECT * FROM project_revisions WHERE project_id = ? AND owner = ? AND revision = ?')
  const listRows = db.prepare('SELECT id, title, created, updated, current_revision FROM projects WHERE owner = ? AND deleted = 0 ORDER BY updated DESC LIMIT 100')
  function transaction(fn) {
    db.exec('BEGIN')
    try { const result=fn(); db.exec('COMMIT'); return result }
    catch (e) { try { db.exec('ROLLBACK') } catch {} ; throw e }
  }

  function cleanSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new PlanError(400, '项目快照无效。')
    const text = JSON.stringify(snapshot)
    if (text.length > MAX_SNAPSHOT) throw new PlanError(413, '项目快照过大，请先减少聊天记录或图片数据。')
    return {text, value:snapshot}
  }
  function titleOf(snapshot) {
    const title = snapshot?.plan?.title || snapshot?.title || '未命名项目'
    return String(title).trim().slice(0, 160) || '未命名项目'
  }
  function meta(row) {
    return {id:row.id, title:row.title, createdAt:row.created, updatedAt:row.updated, revision:row.current_revision}
  }
  function materialize(row, revisionRow) {
    if (!revisionRow) return null
    let snapshot
    try { snapshot = JSON.parse(revisionRow.snapshot) } catch { throw new PlanError(500, '项目快照损坏。') }
    return {...snapshot, id:row.id, createdAt:snapshot.createdAt ?? row.created, revision:revisionRow.revision,
      projectId:row.id, updatedAt:row.updated, revisionReason:revisionRow.reason}
  }

  function create(owner, snapshot, reason='初始生成', suppliedId) {
    const {text,value} = cleanSnapshot(snapshot)
    const id = suppliedId || randomUUID()
    if (!/^[a-zA-Z0-9-]{7,72}$/.test(id)) throw new PlanError(400, '项目编号无效。')
    const now = Date.now(), title = titleOf(value)
    const tx = () => transaction(() => {
      db.prepare('INSERT INTO projects(id,owner,title,created,updated,current_revision,deleted) VALUES(?,?,?,?,?,?,?)')
        .run(id, owner, title, now, now, 0, 0)
      db.prepare('INSERT INTO project_revisions(project_id,revision,owner,created,reason,snapshot) VALUES(?,?,?,?,?,?)')
        .run(id, 0, owner, now, String(reason).slice(0,200), text)
    })
    try { tx() } catch (e) { if (String(e?.message).includes('UNIQUE')) throw new PlanError(409, '项目编号已存在。'); throw e }
    const row=getProject.get(id,owner), rev=getRevision.get(id,owner,0)
    return {project:materialize(row,rev), metadata:meta(row)}
  }

  function list(owner) { return listRows.all(owner).map(meta) }

  function get(owner,id,revision) {
    const row=getProject.get(id,owner)
    if (!row) throw new PlanError(404, '项目不存在或无权访问。')
    const n = revision === undefined || revision === null ? row.current_revision : Number(revision)
    if (!Number.isInteger(n) || n < 0) throw new PlanError(400, '修订编号无效。')
    const rev=getRevision.get(id,owner,n)
    if (!rev) throw new PlanError(404, '修订不存在。')
    return {project:materialize(row,rev), metadata:meta(row), revisions:revisions(owner,id)}
  }

  function revisions(owner,id) {
    const row=getProject.get(id,owner)
    if (!row) throw new PlanError(404, '项目不存在或无权访问。')
    return db.prepare('SELECT revision,created,reason FROM project_revisions WHERE project_id = ? AND owner = ? ORDER BY revision DESC')
      .all(id,owner).map(r=>({revision:r.revision,createdAt:r.created,reason:r.reason}))
  }

  function save(owner,id,snapshot,reason='修改方案',expectedRevision) {
    const {text,value}=cleanSnapshot(snapshot)
    const row=getProject.get(id,owner)
    if (!row) throw new PlanError(404, '项目不存在或无权访问。')
    if (expectedRevision !== undefined && expectedRevision !== null && Number(expectedRevision)!==row.current_revision) {
      throw new PlanError(409, '项目已在其他窗口更新，请重新打开最新版本。')
    }
    const next=row.current_revision+1, now=Date.now(), title=titleOf(value)
    const tx=()=>transaction(()=>{
      db.prepare('INSERT INTO project_revisions(project_id,revision,owner,created,reason,snapshot) VALUES(?,?,?,?,?,?)')
        .run(id,next,owner,now,String(reason).slice(0,200),text)
      db.prepare('UPDATE projects SET title=?,updated=?,current_revision=? WHERE id=? AND owner=?')
        .run(title,now,next,id,owner)
    })
    tx()
    const updated=getProject.get(id,owner), rev=getRevision.get(id,owner,next)
    return {project:materialize(updated,rev), metadata:meta(updated)}
  }

  function restore(owner,id,revision,reason) {
    const source=get(owner,id,revision)
    return save(owner,id,source.project,reason || `恢复到第 ${source.project.revision} 版`,undefined)
  }

  function rename(owner,id,title) {
    const row=getProject.get(id,owner)
    if (!row) throw new PlanError(404, '项目不存在或无权访问。')
    const clean=String(title ?? '').trim().slice(0,160)
    if (!clean) throw new PlanError(400, '项目名称不能为空。')
    db.prepare('UPDATE projects SET title=?,updated=? WHERE id=? AND owner=?').run(clean,Date.now(),id,owner)
    return meta(getProject.get(id,owner))
  }

  function close(){db.close()}
  return {create,list,get,revisions,save,restore,rename,close}
}
