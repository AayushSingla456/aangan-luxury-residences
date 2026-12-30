'use strict'

const $ = selector => document.querySelector(selector)
const editor = $('#editor')
const form = $('#details')
const search = $('#search')
const filter = $('#filter')
const price = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 })
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
let data
let section = 'homes'
let editing
let selected
let noticeTimer
let generation = 0

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function reveal(node, distance = 6) {
  if (reduced.matches) return
  try { if (localStorage.getItem('motion') === 'off') return } catch {}
  gsap.fromTo(node, { opacity: 0, y: distance }, {
    opacity: 1, y: 0, duration: .26, ease: 'power2.out',
    clearProps: 'opacity,transform', overwrite: true
  })
}

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}

function notify(message) {
  clearTimeout(noticeTimer)
  $('#notice').textContent = message
  if (message) reveal($('#notice'), 4)
  noticeTimer = setTimeout(() => { $('#notice').textContent = '' }, 3500)
}

function showLogin() {
  generation++
  editor.close()
  data = null
  section = 'homes'
  $('#desk').hidden = $('#logout').hidden = $('#loading').hidden = true
  $('#gate').hidden = false
  $('#list').replaceChildren()
  $('#login').reset()
  $('#password').type = 'password'
  $('#show').textContent = 'Show'
  reveal($('#gate'))
  $('#password').focus()
  $('#loginError').textContent = ''
  notify('')
}

async function api(path, method = 'GET', input) {
  const response = await fetch('/api/admin/' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  })
  const result = await response.json()
  if (response.status === 401 && path !== 'login') {
    showLogin()
    throw new Error('Sign in again to continue.')
  }
  if (!response.ok) throw new Error(result.error || 'Unable to complete this action.')
  return result
}

async function perform(button, task) {
  const error = editor.open ? $('#editorError') : data ? $('#error') : $('#loginError')
  error.textContent = ''
  button.disabled = true
  try {
    await task()
  } catch (e) {
    const target = !data ? $('#loginError') : editor.open ? $('#editorError') : $('#error')
    target.textContent = e instanceof TypeError ? 'Cannot reach the local server. Check the connection and retry.' : e.message
  } finally {
    button.disabled = false
    if (data) updatePager()
  }
}

async function load(next = section,page = data?.page || 1) {
  const request = ++generation
  const dashboard = await api('dashboard?section='+next+'&page='+page)
  if (generation !== request) return
  const first = !data
  data = dashboard
  $('#gate').hidden = $('#loading').hidden = true
  $('#desk').hidden = $('#logout').hidden = false
  if (first || next !== section) switchTo(next)
  else render()
}

$('#login').onsubmit = event => {
  event.preventDefault()
  perform(event.submitter, async () => {
    await api('login', 'POST', { password: $('#password').value })
    $('#password').value = ''
    await load()
    $('#homes').focus()
  })
}
$('#show').onclick = () => {
  const hidden = $('#password').type === 'password'
  $('#password').type = hidden ? 'text' : 'password'
  $('#show').textContent = hidden ? 'Hide' : 'Show'
}
$('#logout').onclick = event => perform(event.currentTarget, async () => {
  await api('logout', 'POST')
  showLogin()
})
$('#refresh').onclick = event => perform(event.currentTarget, async () => {
  await load()
  if (data) notify('Up to date')
})

function switchTo(next) {
  section = next
  const homes = next === 'homes'
  $('#title').textContent = homes ? 'Homes' : 'Viewing requests'
  $('#create').hidden = !homes
  $('#homes').setAttribute('aria-pressed', String(homes))
  $('#viewings').setAttribute('aria-pressed', String(!homes))
  search.value = ''
  search.placeholder = homes ? 'Search homes or locations' : 'Search guests, emails or homes'
  const choices = homes ? ['Published', 'Archived'] : data.statuses
  filter.replaceChildren(new Option('All statuses', ''), ...choices.map(s => new Option(s, s)))
  $('#error').textContent = ''
  render()
  reveal($('#list'))
}
for (const tab of ['homes','viewings']) {
  $('#'+tab).onclick = e => perform(e.currentTarget, () => load(tab,1))
}
$('#previous').onclick = e => perform(e.currentTarget, () => load(section,data.page-1))
$('#next').onclick = e => perform(e.currentTarget, () => load(section,data.page+1))
search.oninput = filter.onchange = render

function pair(title, note) {
  const box = element('div', undefined, 'pair')
  box.append(element('strong', title), element('small', note))
  return box
}

function homeRow(h) {
  const row = element('li', undefined, 'home row')
  const image = element('img')
  image.src = h.images[0]
  image.alt = ''
  const edit = element('button', 'Edit', 'outline')
  edit.setAttribute('aria-label', 'Edit ' + h.name)
  edit.onclick = () => openEditor(h)
  const toggle = element('button', h.published ? 'Archive' : 'Publish', 'link')
  toggle.setAttribute('aria-label', toggle.textContent + ' ' + h.name)
  toggle.onclick = () => perform(toggle, async () => {
    await api('homes/' + encodeURIComponent(h.id), 'PATCH', { published: !h.published })
    if (!data) return
    await load()
    notify(h.name + (updated.published ? ' published' : ' archived'))
  })
  const actions = element('div', undefined, 'buttons')
  actions.append(edit, toggle)
  row.append(image, pair(h.name, h.location),
    pair('₹' + price.format(h.price) + ' Cr', h.beds + ' bed · ' + price.format(h.area) + ' sq ft'),
    element('span', h.published ? 'Published' : 'Archived', h.published ? 'state live' : 'state'), actions)
  return row
}

function viewingRow(v, home) {
  const row = element('li', undefined, 'viewing row')
  const status = element('select')
  status.setAttribute('aria-label', 'Status for ' + v.name + ' on ' + v.date + ' at ' + v.time)
  for (const choice of data.statuses) status.add(new Option(choice, choice, false, choice === v.status))
  status.onchange = () => perform(status, async () => {
    try {
      const result = await api('viewings/' + v.id, 'PATCH', { status: status.value })
      if (!data) return
      await load()
      notify('Viewing marked ' + result.status.toLowerCase())
    } catch (e) {
      status.value = v.status
      throw e
    }
  })
  const actions = element('div',undefined,'pair')
  const erase = element('button','Erase request','link')
  erase.onclick = () => {
    if (!confirm('Permanently erase this demo request?')) return
    perform(erase,async () => {
      await api('viewings/'+v.id,'DELETE')
      if (!data) return
      await load('viewings',data.viewings.length===1 ? Math.max(1,data.page-1) : data.page)
      notify('Request erased')
    })
  }
  actions.append(status,erase)
  row.append(pair(v.name, v.email+' · '+v.id), pair(home.name, home.published ? home.location : 'Archived home'),
    pair(day.format(new Date(v.date)), v.time + ' IST'), actions)
  return row
}

function updatePager() {
  $('#pages').hidden = data.pages < 2
  $('#previous').disabled = data.page <= 1
  $('#next').disabled = data.page >= data.pages
  $('#page').textContent = 'Page '+data.page+' of '+data.pages
}
function render() {
  updatePager()
  const homes = section === 'homes'
  const {published,pending} = data.counts
  $('#homes span').textContent = data.counts.homes
  $('#viewings span').textContent = data.counts.viewings
  $('#summary').textContent = (homes
    ? published + ' published · ' + (data.counts.homes - published) + ' archived'
    : pending + ' pending · All times in India') + (data.pages>1?' · Filters apply to this page':'')
  const q = search.value.trim().toLowerCase()

  const list = element('ul')
  for (const item of data[section]) {
    const h = homes ? item : {name:item.homeName,location:item.location,published:item.published}
    const status = homes ? (h.published ? 'Published' : 'Archived') : item.status
    if (filter.value && filter.value !== status) continue
    if (![h.name, h.location, h.type, item.name, item.email].join(' ').toLowerCase().includes(q)) continue
    list.append(homes ? homeRow(h) : viewingRow(item, h))
  }
  if (list.childElementCount) $('#list').replaceChildren(list)
  else {
    const empty = element('div', undefined, 'empty')
    if (q || filter.value) {
      const reset = element('button', 'Clear filters', 'link')
      reset.onclick = () => switchTo(section)
      empty.append(element('h2', 'No matches'), reset)
    } else {
      empty.append(element('h2', homes ? 'No homes yet' : 'No viewing requests yet'),
        element('p', homes ? 'Add your first home to the collection.' : 'Requests from the site will appear here.'))
    }
    $('#list').replaceChildren(empty)
  }
}

function updatePhotos() {
  for (const button of $('#photos').children) {
    const order = selected.indexOf(button.dataset.path)
    button.setAttribute('aria-pressed', String(order >= 0))
    button.lastChild.textContent = order < 0 ? '' : order === 0 ? '1 · Cover' : order + 1
  }
}

function openEditor(home) {
  editing = home
  form.reset()
  $('#editorTitle').textContent = home ? 'Edit home' : 'Add home'
  $('#editorError').textContent = ''
  $('#types').replaceChildren(...[...new Set(data.homes.map(h => h.type))].map(type => new Option(type, type)))
  for (const input of form.elements) {
    if (home && input.name) input.value = home[input.name]
  }
  selected = home ? [...home.images] : []
  $('#photos').replaceChildren(...data.photos.map(path => {
    const button = element('button')
    button.type = 'button'
    button.dataset.path = path
    const image = element('img')
    image.alt = 'Demo photo ' + path.split('/').pop().split('.')[0]
    image.src = path
    image.loading = 'lazy'
    button.append(image, element('span'))
    button.onclick = () => {
      selected = selected.includes(path) ? selected.filter(p => p !== path) : [...selected, path]
      updatePhotos()
    }
    return button
  }))
  updatePhotos()
  editor.showModal()
  reveal(editor, 10)
  editor.scrollTop = 0
}

$('#create').onclick = () => openEditor()
for (const close of document.querySelectorAll('.close')) close.onclick = () => editor.close()
form.onsubmit = event => {
  event.preventDefault()
  perform(event.submitter, async () => {
    if (!selected.length) throw new Error('Choose at least one demo photo.')
    const home = Object.fromEntries(new FormData(form))
    for (const key of ['price', 'area', 'beds', 'baths']) home[key] = Number(home[key])
    home.published = home.published === 'true'
    home.images = selected
    const id = editing?.id
    const saved = await api(id ? 'homes/' + encodeURIComponent(id) : 'homes', id ? 'PATCH' : 'POST', home)
    if (!data) return
    await load('homes',id ? data.page : Math.ceil((data.counts.homes+1)/24))
    editor.close()
    switchTo('homes')
    notify(saved.name + (id ? ' saved' : ' added'))
  })
}

load().catch(error => {
  showLogin()
  if (error.message !== 'Sign in again to continue.') $('#loginError').textContent = 'Could not open management. Retry sign-in.'
})
