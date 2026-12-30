import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { isIP } from 'node:net'

export function check(valid, message, status = 400) {
  if (!valid) throw Object.assign(new Error(message), { status })
}

export function event(action, status) {
  console.info(JSON.stringify({ time: new Date().toISOString(), action, status }))
}

export function transport(production) {
  const origin = process.env.PUBLIC_ORIGIN
  if (production) {
    check(origin?.startsWith('https://') && new URL(origin).origin === origin,
      'Set PUBLIC_ORIGIN to the exact HTTPS origin without a trailing slash.')
  }
  return (req, res) => {
    const authority = req.headers.host
    const expected = production ? origin : 'http://' + authority
    let ip = req.socket.remoteAddress
    if (production) {
      const trustedVercel = process.env.VERCEL === '1'
      // The local TLS proxy or Vercel edge must replace these headers. The
      // function is not reachable through the app's own public socket.
      check((trustedVercel || ip === '127.0.0.1') &&
        authority === new URL(origin).host &&
        req.headers['x-forwarded-proto'] === 'https', 'HTTPS required.', 403)
      ip = req.headers['x-real-ip'] ||
        (process.env.VERCEL ? String(req.headers['x-forwarded-for'] || '').split(',').at(-1)?.trim() : undefined)
      check(typeof ip === 'string' && isIP(ip), 'Invalid proxy configuration.', 403)
      res.setHeader('Strict-Transport-Security', 'max-age=31536000')
    } else {
      check(['127.0.0.1', 'localhost'].some(h => authority === h + ':' + req.socket.localPort),
        'Invalid host.', 403)
    }
    if (req.headers.origin !== undefined || !['GET','HEAD'].includes(req.method)) {
      check(req.headers.origin === expected, 'Invalid origin.', 403)
    }
    return ip
  }
}

export function headers(res, embedded = false) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', embedded ? 'SAMEORIGIN' : 'DENY')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  const frames = embedded ? "'self'" : "'none'"
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors " + frames +
    "; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
    "font-src 'self' data:; img-src 'self' data:; connect-src 'self'; frame-src 'self'")
}

export function safeguards(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS limiter (bucket TEXT PRIMARY KEY, hits INTEGER, expires INTEGER);
    CREATE TABLE IF NOT EXISTS challenge (id TEXT PRIMARY KEY, source TEXT, answer INTEGER, expires INTEGER);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT OR IGNORE INTO settings VALUES ('rate-salt',hex(randomblob(32)));
    CREATE INDEX IF NOT EXISTS limiter_age ON limiter(expires);
    CREATE INDEX IF NOT EXISTS challenge_age ON challenge(expires);
  `)
  const salt = db.prepare("SELECT value FROM settings WHERE key='rate-salt'").get().value
  const digest = value => createHmac('sha256', salt).update(value).digest('hex')
  // Each check and increment is one atomic SQLite statement, including expiry.
  const count = db.prepare(`INSERT INTO limiter VALUES (?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET
      hits = CASE WHEN expires<=? THEN 1 ELSE hits+1 END,
      expires = CASE WHEN expires<=? THEN excluded.expires ELSE expires END
    RETURNING hits,expires`)
  function limit(key, max, seconds) {
    const now = Date.now()
    const { hits, expires } = count.get(digest(key), now + seconds*1000, now, now)
    if (hits > max) throw Object.assign(new Error('Please wait before trying again.'),
      { status:429, retry:Math.max(1, Math.ceil((expires-now)/1000)) })
  }
  function issue(ip) {
    limit('issue:'+ip, 20, 600)
    const id = randomBytes(24).toString('base64url')
    const a = randomInt(2,10), b = randomInt(1,10)
    db.prepare('INSERT INTO challenge VALUES (?,?,?,?)').run(id, digest(ip), a+b, Date.now()+600000)
    return { id, question: 'What is ' + a + ' + ' + b + '?' }
  }
  function confirm(ip, input) {
    const proof = db.prepare('DELETE FROM challenge WHERE id=? AND source=? AND expires>? RETURNING answer')
      .get(typeof input.challenge === 'string' ? input.challenge : '', digest(ip), Date.now())
    check(proof && String(proof.answer) === input.answer, 'Check the new question and try again.', 422)
  }
  function clean() {
    const now = Date.now()
    db.prepare('DELETE FROM challenge WHERE expires<=?').run(now)
    db.prepare('DELETE FROM limiter WHERE expires<=?').run(now)
    const {changes} = db.prepare('DELETE FROM viewings WHERE expires<=?').run(now)
    if (changes) event('viewing.expired', 200)
  }
  return {limit, issue, confirm, clean}
}
