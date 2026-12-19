import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createProjects} from '../backend/server/projects.mjs'

function sample(id='local-project-1') {
  return {id,createdAt:1,prompt:'做一盏台灯',plan:{title:'台灯',summary:'可调光',parts:[],wiring:[],features:[],structure:[]}}
}

test('本地项目库保存不可变修订并可恢复为新修订', t => {
  const dir=mkdtempSync(join(tmpdir(),'blueprint-projects-'))
  const store=createProjects(join(dir,'projects.sqlite'))
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})})
  const first=store.create('owner-a',sample(), '初始生成', 'local-project-1')
  assert.equal(first.project.id,'local-project-1')
  assert.equal(first.project.revision,0)
  assert.deepEqual(store.list('owner-a')[0].revision,0)
  const second=store.save('owner-a',first.project.id,{...first.project,plan:{...first.project.plan,summary:'改为暖光'}},'改灯光',0)
  assert.equal(second.project.revision,1)
  assert.equal(store.revisions('owner-a',first.project.id).length,2)
  assert.throws(()=>store.get('owner-b',first.project.id),/项目不存在/)
  const restored=store.restore('owner-a',first.project.id,0)
  assert.equal(restored.project.revision,2)
  assert.equal(restored.project.plan.summary,'可调光')
  assert.equal(store.get('owner-a',first.project.id).project.revision,2)
})
