import { createServer } from 'node:http'
import { createReadStream, readFileSync, readdirSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { join, extname, resolve, sep } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream/promises'
import seedHomes from './homes.json' with { type: 'json' }

import { authentication } from './credentials.mjs'
import { check, event, transport, headers, safeguards } from './security.mjs'

const root = import.meta.dirname
const production = process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT ?? 4545)
const host = production ? (process.env.HOST || '0.0.0.0') : '127.0.0.1'
const token = () => randomBytes(24).toString('base64url')
const statuses = ['Pending', 'Confirmed', 'Completed', 'Cancelled']
const sessions = new Map()
const cookieName = 'aangan_session'
const lifetime = 8 * 3600
const photos = () => readdirSync(join(root, 'media'), { withFileTypes: true })
  .filter(f => f.isFile() && /^[\w-]+\.(webp|jpe?g|png|avif)$/i.test(f.name))
  .map(f => '/media/' + f.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

const identify = transport(production)
const authenticate = authentication(production)
const dbPath = process.env.DB_PATH ||
  (production ? (process.env.VERCEL ? '/tmp/aangan.sqlite' : 'portfolio-demo.sqlite') : 'estate.sqlite')
if (production) {
  const contactEmail = /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(process.env.PRIVACY_EMAIL || '')
  const contactUrl = /^https:\/\/[^\s]+$/.test(process.env.PRIVACY_CONTACT_URL || '')
  check(contactEmail || contactUrl,
    'Set PRIVACY_EMAIL or PRIVACY_CONTACT_URL to a monitored public contact.')
  check(resolve(root, dbPath) !== resolve(root, 'estate.sqlite'), 'Use a separate demo database.')
}
const db = new DatabaseSync(dbPath === ':memory:' ? dbPath : resolve(root, dbPath))
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA secure_delete = ON;')
db.exec('CREATE TABLE IF NOT EXISTS homes (id TEXT PRIMARY KEY, data TEXT NOT NULL);' +
  'CREATE TABLE IF NOT EXISTS viewings (id TEXT PRIMARY KEY, homeId TEXT NOT NULL REFERENCES homes(id),' +
  'name TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, status TEXT NOT NULL);')
const retention = 30 * 86400000
// Keep existing primary and foreign keys intact. Public IDs are independent
// of the old seed numbers used by the film library.
db.exec('BEGIN IMMEDIATE')
try {
  if (!db.prepare('PRAGMA table_info(homes)').all().some(c => c.name === 'publicId')) {
    db.exec('ALTER TABLE homes ADD COLUMN publicId TEXT')
  }
  for (const row of db.prepare('SELECT id FROM homes WHERE publicId IS NULL').all()) {
    db.prepare('UPDATE homes SET publicId=? WHERE id=?').run(randomUUID(),row.id)
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS home_public ON homes(publicId)')
  if (!db.prepare('PRAGMA table_info(viewings)').all().some(c => c.name === 'expires')) {
    db.exec('ALTER TABLE viewings ADD COLUMN expires INTEGER')
    db.prepare('UPDATE viewings SET expires=?').run(Date.now()+retention)
  }
  db.exec('CREATE INDEX IF NOT EXISTS viewing_age ON viewings(expires); COMMIT')
} catch (err) { db.exec('ROLLBACK'); throw err }
const { limit, issue, confirm, clean } = safeguards(db)
clean()
const cleanup = setInterval(() => {
  try {
    clean()
    for (const [id, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(id)
  } catch { event('cleanup.failed', 500) }
}, 60000)
cleanup.unref()
const insertHome = db.prepare('INSERT INTO homes (id, data, publicId) VALUES (?, ?, ?)')
const getHome = id => {
  const row = db.prepare('SELECT data FROM homes WHERE id = ?').get(id)
  return row && JSON.parse(row.data)
}
const pageSize = 24
function pageNumber(query) {
  const page = query.get('page') || '1'
  check(/^[1-9]\d{0,5}$/.test(page), 'Invalid page.')
  return Number(page)
}
function listing(row, admin) {
  const {name,location,type,price,beds,baths,area,description,images,published} = JSON.parse(row.data)
  const film = /^[1-4]$/.test(row.id) ? Number(row.id) : null
  return {id:row.publicId,name,location,type,price,beds,baths,area,description,images,film,
    ...(admin ? {published} : {})}
}
function pageOfHomes(page, admin) {
  const where = admin ? '' : "WHERE json_extract(data,'$.published')=1"
  return db.prepare('SELECT id,publicId,data FROM homes '+where+' ORDER BY rowid LIMIT ? OFFSET ?')
    .all(pageSize, (page-1)*pageSize).map(row => listing(row,admin))
}
function resolveHome(publicId) {
  const row = db.prepare('SELECT id FROM homes WHERE publicId=?').get(publicId)
  check(row, 'Home not found.', 404)
  return row.id
}

function field(value, label, max, min = 1) {
  check(typeof value === 'string' && value.trim().length >= min && value.trim().length <= max &&
    !/[\u0000-\u001f\u007f]/.test(value), 'Check the ' + label + '.')
  return value.trim()
}

function validateHome(input, id) {
  const { price, beds, baths, area, images, published } = input
  check(Number.isFinite(price) && price > 0 && price <= 1000000, 'Enter a positive price in crore.')
  for (const [key, value] of Object.entries({ beds, baths, area })) {
    check(Number.isSafeInteger(value) && value > 0, 'Enter a positive whole number for ' + key + '.')
  }
  const available = new Set(photos())
  check(Array.isArray(images) && images.length && images.every(path => available.has(path)) &&
    new Set(images).size === images.length, 'Select one or more distinct demo photos.')
  check(typeof published === 'boolean', 'Choose a publication status.')
  check(typeof input.description === 'string' && input.description.trim() &&
    input.description.length <= 3000, 'Enter a description of up to 3,000 characters.')
  return {
    id, name: field(input.name, 'home name', 100), location: field(input.location, 'location', 150),
    type: field(input.type, 'property type', 60), price, beds, baths, area,
    description: input.description.trim(), images, published
  }
}

// Seed once. An archived collection must stay archived across restarts.
if (!db.prepare('SELECT 1 FROM homes LIMIT 1').get()) {
  const seed = seedHomes
  db.exec('BEGIN')
  try {
    for (const item of seed) {
      const home = validateHome(item, field(item.id, 'home ID', 100))
      insertHome.run(home.id, JSON.stringify(home), randomUUID())
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

const guests = ['Demo Guest', 'Sample Visitor', 'Portfolio Guest']
function requestViewing(input, ip) {
  const { date, time, name } = input
  check(guests.includes(name) && Object.keys(input).every(k =>
    ['name','date','time','homeId','challenge','answer'].includes(k)), 'Choose a demo guest.')
  const email = ['guest','visitor','portfolio'][guests.indexOf(name)]+'@example.com'
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)
  check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date),
    'Choose a valid date after today in India.')
  check(['10:00', '13:00', '16:00'].includes(time), 'Choose an available viewing time.')
  const homeId = resolveHome(field(input.homeId, 'home ID', 100))
  check(getHome(homeId)?.published, 'This home is unavailable.', 404)
  confirm(ip, input)
  limit('guest:'+ip+':'+name, 3, 900)
  limit('demo:'+name, 60, 3600)
  const id = randomUUID()
  db.prepare('INSERT INTO viewings (id,homeId,name,email,date,time,status,expires) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, homeId, name, email, date, time, 'Pending', Date.now()+retention)
  return { id, status: 'Pending' }
}

async function body(req) {
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''), 'Send JSON.', 415)
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    check(bytes <= 32768, 'Request too large.', 413)
    chunks.push(chunk)
  }
  let data
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { check(false, 'Invalid JSON.') }
  check(data && typeof data === 'object' && !Array.isArray(data), 'Send a JSON object.')
  return data
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

async function api(req, res, path, query, ip) {
  const method = req.method
  const reply = (value, code = 200) => json(res, code, value)
  if (path === '/api/homes' && method === 'GET') {
    const page = pageNumber(query)
    const homes = pageOfHomes(page,false)
    if (homes.length === pageSize) res.setHeader('X-Next-Page', String(page+1))
    return reply(homes)
  }
  if (path === '/api/challenge' && method === 'POST') return reply(issue(ip))
  if (path === '/api/viewings' && method === 'POST') {
    limit('form:'+ip, 10, 600)
    return reply(requestViewing(await body(req), ip), 201)
  }
  if (!path.startsWith('/api/admin/')) {
    check(['/api/homes','/api/challenge','/api/viewings'].includes(path), 'Not found.', 404)
    check(false, 'Method not allowed.', 405)
  }
  const session = /(?:^|;\s*)aangan_session=([\w-]+)/.exec(req.headers.cookie || '')?.[1]
  const setSession = (value, age) => res.setHeader('Set-Cookie',
    cookieName + '=' + value + '; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=' + age +
    (production ? '; Secure' : ''))
  if (path === '/api/admin/login' && method === 'POST') {
    check(authenticate, 'Local access is not configured. Run npm run setup-admin and restart.', 503)
    limit('login:'+ip, 6, 300)
    limit('admin-account', 30, 900)
    const input = await body(req)
    const valid = typeof input.password === 'string' && input.password.length >= 16 && input.password.length <= 256
    check(valid && await authenticate(input.password), 'Incorrect password.', 401)
    sessions.delete(session)
    const id = token()
    sessions.set(id, Date.now() + lifetime * 1000)
    setSession(id, lifetime)
    return reply({ ok: true })
  }
  check(sessions.get(session) > Date.now(), 'Sign in to manage Aangan.', 401)
  if (path === '/api/admin/logout' && method === 'POST') {
    sessions.delete(session)
    setSession('', 0)
    return reply({ ok: true })
  }
  if (path === '/api/admin/dashboard' && method === 'GET') {
    const page = pageNumber(query)
    const section = query.get('section') || 'homes'
    check(['homes','viewings'].includes(section), 'Invalid section.')
    const counts = db.prepare(`SELECT
      (SELECT count(*) FROM homes) AS homes,
      (SELECT count(*) FROM homes WHERE json_extract(data,'$.published')=1) AS published,
      count(*) AS viewings, count(*) FILTER (WHERE status='Pending') AS pending
      FROM viewings WHERE expires>?`).get(Date.now())
    const meta = {page, pages:Math.max(1,Math.ceil(counts[section]/pageSize)),counts,statuses}
    if (section === 'homes') return reply({...meta,homes:pageOfHomes(page,true),photos:photos(),viewings:[]})
    const viewings = db.prepare(`SELECT v.id,v.name,v.email,v.date,v.time,v.status,
      json_extract(h.data,'$.name') AS homeName, json_extract(h.data,'$.location') AS location,
      json_extract(h.data,'$.published') AS published
      FROM viewings v JOIN homes h ON v.homeId=h.id WHERE v.expires>?
      ORDER BY v.rowid DESC LIMIT ? OFFSET ?`).all(Date.now(),pageSize,(page-1)*pageSize)
    return reply({...meta,viewings,homes:[]})
  }
  if (path === '/api/admin/homes' && method === 'POST') {
    const home = validateHome({ published: true, ...await body(req) }, randomUUID())
    const publicId = randomUUID()
    insertHome.run(home.id, JSON.stringify(home), publicId)
    return reply({ ...home,id:publicId,film:null }, 201)
  }
  const match = /^\/api\/admin\/(homes|viewings)\/([^/]+)$/.exec(path)
  check(match, 'Not found.', 404)
  const [, resource, publicId] = match
  if (resource === 'viewings' && method === 'DELETE') {
    const result = db.prepare('DELETE FROM viewings WHERE id=?').run(publicId)
    check(result.changes, 'Viewing not found.', 404)
    return reply({ok:true})
  }
  check(method === 'PATCH', 'Method not allowed.', 405)
  const input = await body(req)
  if (resource === 'homes') {
    const id = resolveHome(publicId)
    const current = getHome(id)
    check(Object.keys(input).length && Object.keys(input).every(k => k !== 'id' && Object.hasOwn(current, k)),
      'Invalid home fields.')
    const home = validateHome({ ...current, ...input }, id)
    db.prepare('UPDATE homes SET data = ? WHERE id = ?').run(JSON.stringify(home), id)
    return reply(listing({ id, publicId, data:JSON.stringify(home) }, true))
  }
  check(statuses.includes(input.status) && Object.keys(input).length === 1, 'Invalid status.')
  const result = db.prepare('UPDATE viewings SET status = ? WHERE id = ? AND expires>?').run(input.status, publicId, Date.now())
  check(result.changes, 'Viewing not found.', 404)
  return reply({ id:publicId, status: input.status })
}

const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/style.css', 'style.css'], ['/app.js', 'app.js'],
  ['/admin', 'admin.html'], ['/admin/', 'admin.html'], ['/admin.css', 'admin.css'], ['/admin.js', 'admin.js']
])
for (const file of ['plans/index.html','plans/kernel.js','plans/villa.js','plans/study.js',
  'media/gsap.min.js','media/ScrollTrigger.min.js','media/font.css','media/bodoni.ttf',
  'media/film1.mp4','media/film2.mp4','media/film3.mp4','media/film4.mp4','preferences.js']) {
  files.set('/'+file,file)
}
const types = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.txt': 'text/plain', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.pdf': 'application/pdf'
}))
async function serve(req, res, path) {
  check(['GET', 'HEAD'].includes(req.method), 'Method not allowed.', 405)
  const asset = /^\/(media)\/[\w-]+\.(webp|jpe?g|png|avif)$/i.exec(path)
  const file = files.get(path) || (asset && path.slice(1))
  check(file && types.has(extname(file)), 'Not found.', 404)
  const absolute = await realpath(join(root, file))
  check(absolute === join(root,file) && absolute.startsWith(root + sep), 'Not found.', 404)
  const info = await stat(absolute)
  check(info.isFile(), 'Not found.', 404)
  const size = info.size
  let start = 0, end = size - 1
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    if (range[1] && range[2]) end = Math.min(Number(range[2]), end)
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size })
      return res.end()
    }
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  }
  res.writeHead(range ? 206 : 200, { 'Content-Type': types.get(extname(file)),
    'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-cache' })
  if (req.method === 'HEAD' || !size) return res.end()
  await pipeline(createReadStream(absolute, { start, end }), res)
}

const operations = new Map([
  ['/api/admin/login','admin.login'], ['/api/admin/logout','admin.logout'],
  ['/api/admin/dashboard','admin.read'], ['/api/admin/homes','home.create'],
  ['/api/viewings','viewing.request'], ['/api/challenge','challenge.issue']
])
export async function handle(req, res) {
  headers(res)
  let action = 'request'
  res.on('finish', () => {
    if (action !== 'request' || res.statusCode >= 400 || !production) event(action, res.statusCode)
  })
  try {
    const ip = identify(req,res)
    let path, query
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      path = decodeURIComponent(url.pathname)
      query = url.searchParams
    } catch { check(false, 'Invalid path.') }
    if (path.startsWith('/api/')) {
      action = operations.get(path) || (path.startsWith('/api/admin/homes/') ? 'home.edit' :
        path.startsWith('/api/admin/viewings/') ? (req.method==='DELETE'?'viewing.erase':'viewing.edit') : 'request')
      return await api(req, res, path, query, ip)
    }
    if (path === '/plans/index.html') headers(res,true)
    if (path === '/privacy' && ['GET','HEAD'].includes(req.method)) {
      const contact = production ? (process.env.PRIVACY_EMAIL || process.env.PRIVACY_CONTACT_URL) : null
      const href = contact?.startsWith('http') ? contact : 'mailto:'+contact
      const link = contact ? '<a href="'+href+'">'+contact+'</a>' : 'the person who provided this local preview'
      res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' })
      return res.end(readFileSync(join(root,'privacy.html'),'utf8').replace(/<a data-contact .*?<\/a>/, () => link))
    }
    await serve(req, res, path)
  } catch (e) {
    if (res.headersSent || res.destroyed) return
    if (['ENOENT','ENOTDIR'].includes(e.code)) return json(res,404,{error:'Not found.'})
    if (e.retry) res.setHeader('Retry-After', String(e.retry))
    json(res,e.status || 500,{ error:e.status ? e.message : 'Server error.' })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const server = createServer(handle)
  server.listen(port, host, () => {
    const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host
    console.log('Aangan http://' + displayHost + ':' + server.address().port + '/')
    if (!authenticate) console.log('Management disabled. Run npm run setup-admin and restart.')
  })
  server.on('close', () => { clearInterval(cleanup); db.close() })
  process.on('SIGTERM', () => server.close())
  process.on('SIGINT', () => server.close())
}
