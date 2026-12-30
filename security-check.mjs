// Isolated contract checks only. No requests leave loopback.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { createVerifier, authentication } from './credentials.mjs'
import { safeguards, transport } from './security.mjs'
const password = randomUUID()
const verifier = await createVerifier(password)
assert(!verifier.includes(password))
assert.notEqual(verifier,await createVerifier(password))
delete process.env.PUBLIC_ORIGIN
delete process.env.ADMIN_VERIFIER
assert.throws(()=>transport(true),/PUBLIC_ORIGIN/)
assert.throws(()=>authentication(true),/ADMIN_VERIFIER/)
const folder = mkdtempSync(join(tmpdir(),'aangan-security-'))
const file = join(folder,'test.sqlite')
const origin = 'https://demo.example.com'
const headers = {host:'demo.example.com',origin,'x-forwarded-proto':'https','x-real-ip':'192.0.2.1'}
const env = {...process.env,PORT:'0',DB_PATH:file,NODE_ENV:'production',ADMIN_VERIFIER:verifier,
  PUBLIC_ORIGIN:origin,PRIVACY_EMAIL:'contact@example.com'}
let app, port, logs = ''
async function start(){
  app=spawn(process.execPath,['server.mjs'],{cwd:import.meta.dirname,env,stdio:['ignore','pipe','inherit']})
  app.stdout.on('data',buf=>logs+=buf)
  port=await new Promise((resolve,reject)=>{
    let output=''
    app.stdout.on('data',buf=>{
      output+=buf
      const ready=output.match(/127\.0\.0\.1:(\d+)\//)
      if(ready)resolve(Number(ready[1]))
    })
    app.once('exit',()=>reject(Error('Test server exited before ready')))
  })
}
async function stop(){
  if(app&&app.exitCode===null&&!app.killed){
    const done=once(app,'exit')
    app.kill()
    await done
  }
}
const {request} = await import('node:http')
function call(path,status=200,body,method=body?'POST':'GET',extra={}){
  return new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,path,method,headers:{...headers,'content-type':'application/json',...extra}},res=>{
      let text=''
      res.setEncoding('utf8')
      res.on('data',chunk=>text+=chunk)
      res.on('end',()=>{
        try{
          assert.equal(res.statusCode,status,method+' '+path+' gave '+res.statusCode)
          resolve({h:res.headers,data:res.headers['content-type']?.includes('json')?JSON.parse(text):text})
        }catch(e){reject(e)}
      })
    })
    req.on('error',reject)
    req.end(body?JSON.stringify(body):undefined)
  })
}
try {
  // Exercise the previous schema with one synthetic home and a request.
  let db=new DatabaseSync(file)
  db.exec('CREATE TABLE homes(id TEXT PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE viewings(id TEXT PRIMARY KEY,homeId TEXT REFERENCES homes(id),name TEXT,email TEXT,date TEXT,time TEXT,status TEXT)')
  const sample=JSON.parse(readFileSync(new URL('homes.json',import.meta.url),'utf8').replace(/^\uFEFF/,''))[0]
  for(let id=1;id<=25;id++)db.prepare('INSERT INTO homes VALUES(?,?)').run(String(id),JSON.stringify({...sample,id:String(id)}))
  db.prepare('INSERT INTO viewings VALUES (?,?,?,?,?,?,?)').run(randomUUID(),'1','Archived demo','sample@example.com','2035-12-30','10:00','Pending')
  db.close()
  await start()
  for(const url of ['/','/privacy','/plans/index.html','/admin']){
    const {h,data}=await call(url)
    for(const key of ['content-security-policy','permissions-policy','strict-transport-security','referrer-policy','x-frame-options','x-content-type-options'])assert(h[key],key)
    assert.equal(h['x-frame-options'],url.includes('plans')?'SAMEORIGIN':'DENY')
    if(url==='/privacy')assert(data.includes('mailto:contact@example.com'))
  }
  await call('/plans/hairline-villa.html',404)
  await call('/plans/preview.png',404)
  await call('/api/admin/dashboard',401)
  const page1=(await call('/api/homes')).data
  assert.equal(page1.length,24)
  assert.equal((await call('/api/homes?page=2')).data.length,1)
  assert.equal(page1[0].film,1)
  assert(!Object.hasOwn(page1[0],'published'))
  assert(page1.every(h=>/^[a-f0-9-]{36}$/.test(h.id)))
  const {h}=await call('/api/admin/login',200,{password})
  const session=h['set-cookie'][0]
  for(const flag of ['HttpOnly','SameSite=Strict','Secure','Max-Age=28800'])assert(session.includes(flag))
  const auth={cookie:session.split(';')[0]}
  const dash=(await call('/api/admin/dashboard',200,null,'GET',auth)).data
  assert.equal(dash.counts.homes,25)
  assert.equal(dash.homes.length,24)
  assert.equal(dash.viewings.length,0)
  assert.equal(dash.counts.viewings,1)
  const {data:challenge}=await call('/api/challenge',200,{},'POST')
  const answer=String(challenge.question.match(/\d+/g).reduce((n,x)=>n+Number(x),0))
  const booking={name:'Demo Guest',homeId:page1[0].id,date:new Date(Date.now()+172800000).toISOString().slice(0,10),
    time:'13:00',challenge:challenge.id,answer}
  await call('/api/viewings',400,{...booking,email:'sample@example.com'})
  const receipt=(await call('/api/viewings',201,booking)).data
  assert.deepEqual(Object.keys(receipt),['id','status'])
  await call('/api/viewings',422,booking)
  await call('/api/admin/viewings/'+receipt.id,200,null,'DELETE',auth)
  await call('/api/admin/logout',200,{},'POST',auth)
  await call('/api/admin/dashboard',401,null,'GET',auth)
  await stop()
  db=new DatabaseSync(file)
  assert.equal(db.prepare('SELECT count(*) AS n FROM viewings').get().n,1)
  assert(db.prepare('SELECT expires FROM viewings').get().expires>Date.now())
  db.prepare('UPDATE viewings SET expires=0').run()
  const rules=safeguards(db)
  rules.limit('unit',1,60)
  const keys=db.prepare('SELECT bucket FROM limiter').all()
  assert(keys.every(row=>/^[a-f0-9]{64}$/.test(row.bucket)))
  assert(keys.length>=6)
  db.close()
  await start()
  assert.equal((await call('/api/homes')).data[0].id,page1[0].id)
  await stop()
  db=new DatabaseSync(file)
  assert.equal(db.prepare('SELECT count(*) AS n FROM viewings').get().n,0)
  assert.throws(()=>safeguards(db).limit('unit',1,60),e=>e.status===429&&e.retry>0)
  db.close()
  for(const value of [password,verifier,session.split(';')[0],receipt.id,booking.name,'192.0.2.1','@example.com'])assert(!logs.includes(value))
  for(const value of ['admin.login','admin.logout','admin.read','viewing.erase','viewing.expired','"status":401'])assert(logs.includes(value),value)
  console.log('PASS production configuration, headers, assets, cookie, auth, UUID migration, pagination, demo data, verification, erasure, expiry, persisted limits and redacted events')
} finally {
  await stop()
  try{unlinkSync(file);rmdirSync(folder)}catch{console.warn('Temporary test database cleanup incomplete.')}
}
