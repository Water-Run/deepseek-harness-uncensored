/** Optional updates stay in the main process. This document can select only its current actions. */
const api = window.dshuUpdates
const byId = id => document.getElementById(id)
const main = document.querySelector('main')
const footer = document.querySelector('footer')
const error = document.querySelector('[role="alert"]')
const route = byId('route')
const proxy = byId('proxy')
let current
let sequence = 0

function showError(message) {
  error.textContent = message
  error.hidden = !message
}

function refreshRoute() {
  proxy.hidden = route.value !== 'proxy'
  showError('')
}
route.onchange = refreshRoute
proxy.oninput = () => showError('')

function validLocalProxy(value) {
  const match = /^(http|socks5):\/\/(localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})$/u.exec(value)
  if (!match) return false
  const port = Number(match[3])
  return port >= 1 && port <= 65535
}

async function choose(id, button) {
  if (id === 'close') { window.close(); return }
  const selected = route.value === 'proxy' ? proxy.value.trim() : route.value
  if (['check', 'download', 'restart', 'resume'].includes(id) && route.value === 'proxy' && !validLocalProxy(selected)) {
    showError(current.text.invalidProxy)
    proxy.focus()
    return
  }
  const revision = current.revision
  button.disabled = true
  showError('')
  try {
    if (!await api.action(revision, id, selected)) render(await api.status())
  } catch {
    if (revision === current.revision) showError(current.text.error)
  } finally { button.disabled = false }
}

function render(view) {
  if (current && view.revision < current.revision) return
  const first = !current
  const { text, phase, total, transferred = 0, speed = 0, percent = 0, actions } = view
  const format = new Intl.NumberFormat(view.locale, { maximumFractionDigits: 1 })
  const bytes = n => n >= 1048576 ? format.format(n / 1048576) + ' MiB' : format.format(n / 1024) + ' KiB'
  const stamp = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
  document.documentElement.lang = view.locale
  const language = byId('locale')
  if (first) {
    language.append(new Option(view.followLabel, ''))
    for (const choice of view.languages) language.append(new Option(choice.name, choice.value))
    language.onchange = async () => {
      language.disabled = true
      try {
        if (!await api.language(language.value)) throw new Error('Unknown language')
      } catch {
        language.value = current.language
        showError(current.text.error)
      } finally { language.disabled = false }
    }
  }
  language.setAttribute('aria-label', view.languageLabel)
  language.options[0].textContent = view.followLabel
  if (language.value !== view.language) language.value = view.language
  document.title = text.title
  main.hidden = false
  main.dataset.phase = view.paused ? 'paused' : phase
  byId('installed').textContent = text.now + ' · ' + view.installed
  byId('heading').textContent = view.heading
  byId('version').textContent = view.version ? text.product + ' ' + view.version : ''
  byId('transfer').hidden = !view.version
  byId('size').textContent = total ? text.size + ' · ' + bytes(total) : ''
  byId('progress').hidden = phase !== 'downloading' && phase !== 'verifying'
  const progress = document.querySelector('progress')
  progress.value = percent
  progress.setAttribute('aria-label', view.heading)
  byId('bytes').textContent = text.remaining + ' · ' + bytes(transferred)
  byId('percent').textContent = format.format(percent) + '%'
  byId('speed').textContent = speed > 0 ? text.speed + ' · ' + bytes(speed) + text.perSecond
    : phase === 'downloading' && !view.paused ? text.connecting : ''
  byId('eta').textContent = speed > 0 && total > transferred ? text.eta + ' · ' + stamp(Math.ceil((total - transferred) / speed)) : ''
  byId('detail').hidden = !view.detail
  byId('detail').textContent = view.detail
  byId('release').hidden = !view.notes && !actions.includes('notes')
  byId('notes-title').textContent = text.notes
  byId('notes-link').textContent = view.labels.notes
  byId('notes-link').hidden = !actions.includes('notes')
  byId('notes-link').onclick = event => choose('notes', event.currentTarget)
  if (byId('notes').textContent !== view.notes) byId('notes').textContent = view.notes
  byId('notes').hidden = !view.notes
  byId('network').hidden = !actions.some(action => ['check', 'resume', 'download', 'restart'].includes(action))
  byId('route-label').textContent = text.route
  proxy.setAttribute('aria-label', text.proxy)
  for (const option of route.options) option.textContent = text[option.value]
  if (first) {
    route.value = typeof view.route === 'string' ? view.route : 'proxy'
    proxy.value = view.route.proxy || ''
    refreshRoute()
  }
  const rebuild = !current || view.revision !== current.revision || view.locale !== current.locale
  current = view
  if (!rebuild) return
  showError('')
  const focus = footer.contains(document.activeElement)
  const choices = actions.filter(id => id !== 'notes')
  const primary = choices.shift()
  footer.replaceChildren()
  for (const id of ['close', ...choices, ...(primary ? [primary] : [])]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = id === 'close' ? text.close : view.labels[id]
    if (id === primary) button.className = 'primary'
    button.onclick = () => choose(id, button)
    footer.append(button)
  }
  if (focus) footer.lastElementChild.focus()
}
const unsubscribe = api.subscribe(view => { sequence++; render(view) })
window.addEventListener('pagehide', unsubscribe, { once: true })
window.addEventListener('keydown', event => { if (event.key === 'Escape') window.close() })
api.status().then(view => { if (!sequence) render(view) })
