import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {promisify} from 'node:util'
import {PlanError} from './generate.mjs'

const derive = promisify(scrypt)
const lifetime = 7 * 24 * 60 * 60
const cookieName = 'blueprint_session'
const digest = token => createHash('sha256').update(token).digest('hex')

function sessionKey(req) {
  const cookie = req.headers.cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith(cookieName+'='))
  return cookie && digest(cookie.slice(cookieName.length+1))
}

function cookie(req,token) {
  return cookieName+'='+token+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+
    (token ? lifetime : 0)+(req.socket.encrypted ? '; Secure' : '')
}

export function createAccounts(filename) {
  if (!filename) {
    const dir = join(process.cwd(),'.blueprint-data')
    mkdirSync(dir,{recursive:true,mode:0o700})
    filename = join(dir,'accounts.sqlite')
  }
  const db = new DatabaseSync(filename)
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE,
      salt BLOB NOT NULL, password_hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      key TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
    );
  `)
  const attempts = new Map()

  function current(req) {
    const key = sessionKey(req)
    if (!key) return null
    return db.prepare(`SELECT id, username FROM accounts JOIN sessions ON accounts.id = sessions.account_id
      WHERE sessions.key = ? AND expires > ?`).get(key,Date.now()) || null
  }

  function logout(req) {
    const key = sessionKey(req)
    if (key) db.prepare('DELETE FROM sessions WHERE key = ?').run(key)
    return cookie(req,'')
  }

  async function authenticate(req,data,register) {
    const username = typeof data?.username === 'string' ? data.username.trim().normalize('NFKC') : ''
    const password = data?.password
    if (!/^[\p{L}\p{N}_.@-]{2,48}$/u.test(username)) {
      throw new PlanError(400,'账号为 2–48 位，可使用中文、字母、数字或 _ . @ -')
    }
    if (typeof password !== 'string' || !password.trim() || password.length < 8 || password.length > 128) {
      throw new PlanError(400,'密码长度应为 8–128 个字符。')
    }
    const now = Date.now()
    const ip = req.socket.remoteAddress
    for (const [address,record] of attempts) if (record.until<=now) attempts.delete(address)
    const record = attempts.get(ip) || {count:0,until:now+60000}
    attempts.set(ip,record)
    if (++record.count>12) throw new PlanError(429,'尝试次数过多，请一分钟后再试。')

    const account = register ? null : db.prepare('SELECT * FROM accounts WHERE username = ?').get(username)
    const salt = account?.salt ?? randomBytes(16)
    const hash = await derive(password,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024})
    const id = account?.id ?? randomUUID()
    if (register) {
      const inserted = db.prepare('INSERT INTO accounts VALUES (?,?,?,?) ON CONFLICT(username) DO NOTHING')
        .run(id,username,salt,hash)
      if (!inserted.changes) throw new PlanError(409,'该账号已注册，请直接登录或更换账号。')
    } else if (!account && !db.prepare('SELECT 1 FROM accounts LIMIT 1').get()) {
      throw new PlanError(401,'本站还没有账号，请先点击“注册账号”设置账号和密码。')
    } else if (!account || !timingSafeEqual(account.password_hash,hash)) {
      throw new PlanError(401,'账号或密码不正确。')
    }

    const token = randomBytes(32).toString('base64url')
    logout(req)
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),id,Date.now()+lifetime*1000)
    return {user:{id,username:account?.username ?? username},cookie:cookie(req,token)}
  }

  return {current,authenticate,logout,close:()=>db.close()}
}
