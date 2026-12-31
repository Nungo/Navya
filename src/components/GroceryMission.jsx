import { useRef, useState } from 'react'
import { Mic, Plus, ShoppingBasket, X } from 'lucide-react'
import LiveGuide from './LiveGuide'

const LIST_KEY = 'navya_shopping_list'

function cleanName(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 120)
}

function itemId(name) {
  return `item:${name.toLocaleLowerCase('en-ZA')}`
}

function loadList() {
  try {
    const saved = JSON.parse(localStorage.getItem(LIST_KEY))
    if (!Array.isArray(saved)) return []
    return saved
      .map((item) => {
        const name = cleanName(item.name)
        return { id: String(item.id || itemId(name)), name, done: Boolean(item.done) }
      })
      .filter((item) => item.name)
      .slice(0, 100)
  } catch {
    return []
  }
}

function saveList(items) {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(items))
  } catch {
    /* storage unavailable */
  }
}

function listSummary(items) {
  if (!items.length) return 'The shopping list is empty.'
  const remaining = items.filter((item) => !item.done).map((item) => item.name)
  const completed = items.filter((item) => item.done).map((item) => item.name)
  const message = remaining.length ? `Still needed: ${remaining.join(', ')}.` : 'Everything is found.'
  return completed.length ? `${message} Found: ${completed.join(', ')}.` : message
}

export default function GroceryMission({ onNeedAccess, onImmersiveChange }) {
  const [items, setItems] = useState(loadList)
  const [draft, setDraft] = useState('')
  const [listening, setListening] = useState(false)
  const [sessionOpen, setSessionOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('Your list is ready')
  const itemsRef = useRef(items)

  const replaceItems = (next) => {
    const limited = next.slice(0, 100)
    itemsRef.current = limited
    setItems(limited)
    saveList(limited)
  }

  const addNames = (names) => {
    const current = itemsRef.current
    const existing = new Set(current.map((item) => item.name.toLocaleLowerCase('en-ZA')))
    const additions = []
    for (const value of names) {
      const name = cleanName(value)
      const key = name.toLocaleLowerCase('en-ZA')
      if (!name || existing.has(key)) continue
      existing.add(key)
      additions.push({ id: itemId(name), name, done: false })
    }
    if (!additions.length) {
      setAnnouncement('No new items added')
      return 'No new items were added.'
    }
    replaceItems([...current, ...additions])
    const message = `Added ${additions.map((item) => item.name).join(', ')}.`
    setAnnouncement(message)
    return message
  }

  const addTyped = () => {
    const names = draft.split(/[\n,;]+/).map(cleanName).filter(Boolean)
    if (!names.length) {
      setAnnouncement('Type an item first')
      return
    }
    addNames(names)
    setDraft('')
  }

  const speakItem = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setAnnouncement('Voice entry is unavailable. Type the item instead.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-ZA'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => addNames([event.results[0][0].transcript])
    recognition.onerror = () => setAnnouncement('I missed that item. Try again.')
    recognition.onend = () => setListening(false)
    setListening(true)
    setAnnouncement('Listening for one item')
    recognition.start()
  }

  const removeItem = (id) => {
    const item = itemsRef.current.find((entry) => entry.id === id)
    replaceItems(itemsRef.current.filter((entry) => entry.id !== id))
    setAnnouncement(`${item?.name || 'Item'} removed`)
  }

  const handleToolCall = async (call) => {
    if (call.name === 'add_item') return addNames([call.args?.name])
    if (call.name === 'tick_item') {
      const requested = cleanName(call.args?.name).toLocaleLowerCase('en-ZA')
      if (!requested) return 'No item name was supplied.'
      const match = itemsRef.current.find((item) => {
        const name = item.name.toLocaleLowerCase('en-ZA')
        return !item.done && (name === requested || name.includes(requested) || requested.includes(name))
      })
      if (!match) return `I could not match ${requested} to the list.`
      replaceItems(itemsRef.current.map((item) => (item.id === match.id ? { ...item, done: true } : item)))
      const message = `${match.name} marked found.`
      setAnnouncement(message)
      return message
    }
    if (call.name === 'read_list') return listSummary(itemsRef.current)
    return 'Unknown shopping list action.'
  }

  const changeSession = (open) => {
    setSessionOpen(open)
    onImmersiveChange?.(open)
  }

  const context = ['Current shopping list:', ...items.map((item) => `- [${item.done ? 'done' : 'needed'}] ${item.name}`)].join('\n')

  return (
    <div className={sessionOpen ? '' : 'screen'}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>

      {!sessionOpen && (
        <section aria-labelledby="grocery-title">
          <ShoppingBasket className="mission-icon mb-4" aria-hidden="true" />
          <h1 id="grocery-title" data-screen-title tabIndex="-1" className="mb-3">Your list</h1>
          <p className="muted mb-7">Add what you need. Start with any list.</p>

          <button type="button" onClick={speakItem} disabled={listening} className="primary-button w-full min-h-20 mb-6">
            <Mic className="w-7 h-7" aria-hidden="true" />
            {listening ? 'Listening…' : 'Add by voice'}
          </button>

          <div className="flex flex-col sm:flex-row gap-3 mb-7">
            <label htmlFor="grocery-item" className="sr-only">Shopping item</label>
            <input
              id="grocery-item"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && addTyped()}
              placeholder="Type an item"
              className="field min-w-0 flex-1"
            />
            <button type="button" onClick={addTyped} className="secondary-button sm:min-w-28">
              <Plus className="w-6 h-6" aria-hidden="true" /> Add
            </button>
          </div>

          <h2 className="text-xl mb-3">Shopping list</h2>
          {items.length ? (
            <ul className="space-y-3" aria-label="Tap an item to remove it">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="surface w-full min-h-16 px-5 py-4 flex items-center justify-between gap-4 text-left"
                    aria-label={`Remove ${item.name}`}
                  >
                    <span className={item.done ? 'line-through muted' : ''}>{item.name}</span>
                    <span className="flex items-center gap-2 muted text-base">
                      {item.done ? 'Found' : 'Remove'} <X className="w-5 h-5" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Your list is empty.</p>
          )}
        </section>
      )}

      <LiveGuide
        mission="grocery"
        context={context}
        startLabel="Start shopping"
        onNeedAccess={onNeedAccess}
        onToolCall={handleToolCall}
        onSessionChange={changeSession}
        shoppingItems={items}
      />
    </div>
  )
}
