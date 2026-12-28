/** Optional updates stay in the main process. This document can select only its current actions. */
const api = window.dshuUpdates
const byId = id => document.getElementById(id)
const main = document.querySelector('main')
const scrollArea = document.querySelector('.details .scroll')
const footer = document.querySelector('footer')
const error = document.querySelector('[role="alert"]')
const routeLabel = byId('route-label')
const route = byId('route')
const routeValueEl = byId('route-value')
const routeMenu = byId('route-menu')
const routeOptions = [...routeMenu.querySelectorAll('.route-option')]
const proxy = byId('proxy')
const close = byId('close')
let current
let routeValue = 'system'
let sequence = 0
let notesSource

function formatDate(value, locale) {
  const date = new Date(value ?? '')
  if (!value || Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
}

function releasedAt(value, locale, label) {
  const date = formatDate(value, locale)
  return date === '' ? '' : label + ' · ' + date
}

function showError(message) {
  error.textContent = message
  error.hidden = !message
}

function isMenuOpen() {
  return !routeMenu.hidden
}

function syncRouteDisplay(text) {
  if (text) {
    routeValueEl.textContent = text[routeValue] ?? ''
    for (const option of routeOptions) {
      const value = option.dataset.value
      const label = option.querySelector('.route-option-label')
      if (label) label.textContent = text[value] ?? ''
      option.setAttribute('aria-selected', String(value === routeValue))
    }
  } else {
    for (const option of routeOptions) {
      option.setAttribute('aria-selected', String(option.dataset.value === routeValue))
    }
  }
  proxy.hidden = routeValue !== 'proxy'
}

function openMenu(focusIndex, moveFocus = true) {
  if (byId('network').hidden) return
  routeMenu.hidden = false
  route.setAttribute('aria-expanded', 'true')
  if (!moveFocus) return
  const index = focusIndex ?? Math.max(0, routeOptions.findIndex(option => option.dataset.value === routeValue))
  routeOptions[index]?.focus()
}

function closeMenu(restoreFocus = false) {
  if (routeMenu.hidden) return
  routeMenu.hidden = true
  route.setAttribute('aria-expanded', 'false')
  if (restoreFocus) route.focus()
}

function selectRouteValue(next, fromKeyboard = false) {
  const changed = routeValue !== next
  routeValue = next
  syncRouteDisplay(current?.text)
  showError('')
  if (next === 'proxy') {
    closeMenu(false)
    proxy.scrollIntoView?.({ block: 'nearest' })
    if (changed || fromKeyboard) proxy.focus()
    return
  }
  closeMenu(fromKeyboard)
}

route.onclick = (event) => {
  if (isMenuOpen()) closeMenu(event.detail === 0)
  else openMenu(undefined, event.detail === 0)
}
routeLabel.onclick = () => {
  if (isMenuOpen()) closeMenu(true)
  else {
    route.focus()
    openMenu(undefined, false)
  }
}
route.onkeydown = (event) => {
  if (event.key === 'Tab') {
    if (isMenuOpen()) closeMenu(false)
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const selected = Math.max(0, routeOptions.findIndex(option => option.dataset.value === routeValue))
  openMenu(event.key === 'ArrowUp' ? routeOptions.length - 1 : selected, true)
}
routeOptions.forEach((option, index) => {
  option.onclick = (event) => { selectRouteValue(option.dataset.value, event.detail === 0) }
  option.onkeydown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      routeOptions[(index + 1) % routeOptions.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      routeOptions[(index - 1 + routeOptions.length) % routeOptions.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      routeOptions[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      routeOptions[routeOptions.length - 1]?.focus()
    } else if (event.key === 'Tab') {
      closeMenu(true)
    }
  }
})
proxy.oninput = () => showError('')

function onOutsidePointerDown(event) {
  if (!isMenuOpen()) return
  const target = event.target
  if (target instanceof Node && (routeMenu.contains(target) || route.contains(target) || routeLabel.contains(target))) return
  closeMenu(false)
}
function onWindowKeyDown(event) {
  if (event.isComposing || event.key !== 'Escape') return
  if (isMenuOpen()) {
    event.preventDefault()
    closeMenu(true)
    return
  }
  void choose('close')
}
function onViewportShift() {
  if (isMenuOpen()) closeMenu(false)
}
document.addEventListener('pointerdown', onOutsidePointerDown)
window.addEventListener('keydown', onWindowKeyDown)
window.addEventListener('resize', onViewportShift)
window.addEventListener('blur', onViewportShift)
scrollArea?.addEventListener('scroll', onViewportShift)

function validLocalProxy(value) {
  const match = /^(http|socks5):\/\/(localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})$/u.exec(value)
  if (!match) return false
  const port = Number(match[3])
  return port >= 1 && port <= 65535
}

async function choose(id, button) {
  if (!current) {
    try { render(await api.status()) } catch (err) { void err; return }
    if (!current) return
  }
  const showNetwork = !byId('network').hidden
  const raw = routeValue === 'proxy' ? proxy.value.trim() : routeValue
  if (showNetwork && ['check', 'download', 'restart', 'resume'].includes(id) && routeValue === 'proxy' && !validLocalProxy(raw)) {
    showError(current.text.invalidProxy)
    proxy.focus()
    return
  }
  const selected = !showNetwork && routeValue === 'proxy' && !validLocalProxy(raw) ? undefined : raw
  const revision = current.revision
  if (button) button.disabled = true
  showError('')
  try {
    if (!await api.action(revision, id, selected)) render(await api.status())
  } catch {
    if (revision === current.revision) showError(current.text.error)
  } finally {
    if (button) button.disabled = false
  }
}
close.onclick = () => { void choose('close') }

function render(view) {
  if (current && view.revision < current.revision) return
  const first = !current
  const { text, phase, total, transferred = 0, speed = 0, percent = 0, actions } = view
  const format = new Intl.NumberFormat(view.locale, { maximumFractionDigits: 1 })
  const bytes = n => n >= 1048576 ? format.format(n / 1048576) + ' MiB' : format.format(n / 1024) + ' KiB'
  const stamp = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
  document.documentElement.lang = view.locale
  document.title = text.title
  main.hidden = false
  const shown = view.paused ? 'paused' : phase
  main.dataset.phase = shown
  byId('status').dataset.phase = shown
  const wordmark = text.wordmark ?? ''
  const letters = wordmark.replace(/\s+/gu, '').length
  byId('wordmark').textContent = wordmark
  byId('wordmark').dataset.size = letters <= 2 ? 'xl' : letters <= 6 ? 'l' : letters <= 10 ? 'm' : 's'
  byId('installed-label').textContent = view.version ? (text.versionChange ?? text.now) : text.now
  byId('installed').textContent = view.installed
  byId('next').textContent = view.version ?? ''
  byId('next').hidden = !view.version
  byId('version-arrow').hidden = !view.version
  const releasedDate = formatDate(view.released, view.locale)
  byId('released-label').textContent = text.released
  byId('released-side').textContent = releasedDate
  byId('released-row').hidden = releasedDate === ''
  byId('size-label').textContent = text.size
  byId('size-side').textContent = total ? bytes(total) : ''
  byId('size-row').hidden = !total
  byId('heading').textContent = view.heading
  close.setAttribute('aria-label', text.close)
  const isUpToDate = phase === 'idle' && !view.version
  byId('up-to-date').hidden = !isUpToDate
  byId('up-to-date-title').textContent = view.heading
  byId('up-to-date-version').textContent = view.installed ? text.now + ' · ' + view.installed : ''
  byId('up-to-date-version').hidden = !view.installed
  byId('checking-state').hidden = phase !== 'checking' || Boolean(view.version)
  byId('product').textContent = text.product
  byId('version').textContent = view.version ?? ''
  byId('head').hidden = !view.version
  const released = releasedAt(view.released, view.locale, text.released)
  byId('released').textContent = released
  byId('released').hidden = released === ''
  byId('size').textContent = total ? text.size + ' · ' + bytes(total) : ''
  byId('transfer').hidden = phase !== 'downloading' && phase !== 'verifying'
  const progress = document.querySelector('progress')
  progress.value = percent
  progress.setAttribute('aria-label', view.heading)
  byId('bytes').textContent = text.remaining + ' · ' + bytes(transferred)
  byId('percent').textContent = format.format(percent) + '%'
  const speedText = speed > 0 ? text.speed + ' · ' + bytes(speed) + text.perSecond
    : phase === 'downloading' && !view.paused ? text.connecting : ''
  const etaText = speed > 0 && total > transferred ? text.eta + ' · ' + stamp(Math.ceil((total - transferred) / speed)) : ''
  byId('speed').textContent = speedText
  byId('eta').textContent = etaText
  byId('speed').parentElement.hidden = !speedText && !etaText
  const detailText = view.detail || (phase === 'error' && !view.version ? view.heading : '')
  byId('detail').hidden = !detailText
  byId('detail').textContent = detailText
  byId('release').hidden = !view.notes && !actions.includes('notes')
  byId('notes-title').textContent = text.notes
  byId('notes-link').textContent = view.labels.notes
  byId('notes-link').hidden = !actions.includes('notes')
  byId('notes-link').onclick = event => choose('notes', event.currentTarget)
  if (view.notes !== notesSource) {
    notesSource = view.notes
    window.dshuMarkdown.render(byId('notes'), view.notes, view.version)
  }
  byId('notes').hidden = !view.notes
  const showNetwork = actions.some(action => ['download', 'resume', 'restart'].includes(action))
    || (phase === 'error' && actions.includes('check'))
  const lostMenuFocus = !showNetwork && routeMenu.contains(document.activeElement)
  byId('network').hidden = !showNetwork
  if (!showNetwork) closeMenu(false)
  routeLabel.textContent = text.route
  proxy.setAttribute('aria-label', text.proxy)
  if (first) {
    routeValue = typeof view.route === 'string' ? view.route : 'proxy'
    proxy.value = typeof view.route === 'object' && view.route !== null ? view.route.proxy || '' : ''
  }
  syncRouteDisplay(text)
  const rebuild = !current || view.revision !== current.revision || view.locale !== current.locale
  current = view
  if (!rebuild) {
    if (lostMenuFocus) (footer.lastElementChild ?? close).focus()
    return
  }
  showError('')
  const focus = footer.contains(document.activeElement) || lostMenuFocus
  const choices = actions.filter(id => id !== 'notes' && id !== 'close')
  const primary = choices.shift()
  footer.replaceChildren()
  for (const id of [...choices, ...(primary ? [primary] : [])]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = view.labels[id]
    if (id === primary) button.className = 'primary'
    button.onclick = () => choose(id, button)
    footer.append(button)
  }
  if (focus) (footer.lastElementChild ?? close).focus()
}
const unsubscribe = api.subscribe(view => { sequence++; render(view) })
window.addEventListener('pagehide', () => {
  unsubscribe()
  document.removeEventListener('pointerdown', onOutsidePointerDown)
  window.removeEventListener('keydown', onWindowKeyDown)
  window.removeEventListener('resize', onViewportShift)
  window.removeEventListener('blur', onViewportShift)
  scrollArea?.removeEventListener('scroll', onViewportShift)
}, { once: true })
api.status().then(view => { if (!sequence) render(view) })
