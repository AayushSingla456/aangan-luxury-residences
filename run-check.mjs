import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import { createVerifier } from './credentials.mjs'
process.env.TEST_PASSWORD=randomUUID()
const verifier=await createVerifier(process.env.TEST_PASSWORD)
const srv=spawn(process.execPath,['server.mjs'],{env:{...process.env,TEST_PASSWORD:'',ADMIN_VERIFIER:verifier,NODE_ENV:'test',PORT:'4582',DB_PATH:':memory:'},stdio:['ignore','pipe','inherit']})
try{
  await once(srv.stdout,'data')
  srv.stdout.resume()
  process.argv[2]='http://127.0.0.1:4582'
  await import('./check.mjs')
}finally{srv.kill()}
