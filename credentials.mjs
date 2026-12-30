import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const derive = promisify(scrypt)
const local = resolve(import.meta.dirname, '.admin-verifier')
const legacy = resolve(import.meta.dirname, '.admin-key')
const format = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/
const hash = (value, salt) => derive(value, Buffer.from(salt, 'hex'), 64,
  { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 })

export async function createVerifier(password) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 256)
    throw new Error('Choose a management password with 16 to 256 characters.')
  const salt = randomBytes(16).toString('hex')
  return 'scrypt-v1:' + salt + ':' + (await hash(password, salt)).toString('hex')
}
export function authentication(production) {
  let stored = process.env.ADMIN_VERIFIER
  if (!production && !stored && existsSync(local)) stored = readFileSync(local, 'utf8').trim()
  if (!stored && (!production || process.env.DISABLE_ADMIN === '1')) return null
  const match = format.exec(stored || '')
  if (!match) throw new Error('Configure ADMIN_VERIFIER using npm run setup-admin -- --production.')
  return async password => timingSafeEqual(await hash(password, match[1]), Buffer.from(match[2], 'hex'))
}

// Keep migration explicit. The local verifier can be reset at the terminal.
// The production verifier never goes into the project directory.
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const production = process.argv.includes('--production')
  const migrate = process.argv.includes('--migrate')
  if (production && migrate) throw new Error('Use a separate production credential.')
  let password
  if (migrate) {
    if (existsSync(local)) throw new Error('A verifier already exists.')
    password = readFileSync(legacy, 'utf8').trim()
  } else {
    const { stdin, stderr } = process
    if (!stdin.isTTY) throw new Error('Use an interactive terminal.')
    const { emitKeypressEvents } = await import('node:readline')
    emitKeypressEvents(stdin)
    async function ask(message) {
      stderr.write(message)
      return new Promise((resolve, reject) => {
        let value = ''
        function key(text, info) {
          if (info.ctrl && info.name === 'c') reject(new Error('Setup cancelled.'))
          else if (info.name === 'return' || info.name === 'enter') resolve(value)
          else {
            if (info.name === 'backspace') value = Array.from(value).slice(0,-1).join('')
            else if (text && !info.ctrl && !info.meta && !/[\x00-\x1f\x7f]/.test(text)) value += text
            return
          }
          stdin.off('keypress', key)
          stderr.write('\n')
        }
        stdin.on('keypress', key)
      })
    }
    stdin.setRawMode(true)
    stdin.resume()
    try {
      password = await ask('New management password (16–256 characters, hidden)  ')
      if (password !== await ask('Confirm password  ')) throw new Error('Passwords differ.')
    } finally { stdin.setRawMode(false); stdin.pause() }
  }
  const verifier = await createVerifier(password)
  if (production) {
    console.error('Store this verifier in the hosting secret ADMIN_VERIFIER. Do not share it.')
    console.log(verifier)
  } else {
    const temp = local + '.tmp-' + randomBytes(8).toString('hex')
    writeFileSync(temp, verifier + '\n', { flag: 'wx', mode: 0o600 })
    renameSync(temp, local)
    if (existsSync(legacy)) writeFileSync(legacy, 'Retired. Use npm run setup-admin to reset local access.\n')
    console.log('Local verifier saved. Restart the server to use it.')
  }
}
