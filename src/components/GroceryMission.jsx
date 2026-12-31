import { useRef, useState } from 'react'
import { Check, ListPlus, Mic, ShoppingBasket, Trash2 } from 'lucide-react'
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

function parseTypedItems(value) {
  return value.split(/[\n,;]+/).map(cleanName).filter(Boolean)
}

function listSummary(items) {
  if (!items.length) return 'The shopping list is empty.'
  const remaining = items.filter((item) => !item.done).map((item) => item.name)
  const completed = items.filter((item) => item.done).map((item) => item.name)
  const parts = [remaining.length ? `Still needed: ${remaining.join(', ')}.` : 'Everything on the list is ticked.']
  if (completed.length) parts.push(`Already found: ${completed.join(', ')}.`)
  return parts.join(' ')
}

export default function GroceryMission({ onNeedAccess }) {
  const [items, setItems] = useState(loadList)
  const [draft, setDraft] = useState('')
  const [listening, setListening] = useState(false)
  const [announcement, setAnnouncement] = useState('Shopping list ready')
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
      setAnnouncement('No new items were added')
      return 'No new items were added.'
    }
    replaceItems([...current, ...additions])
    const message = `Added ${additions.map((item) => item.name).join(', ')}.`
    setAnnouncement(message)
    return message
  }

  const addTyped = () => {
    const names = parseTypedItems(draft)
    if (!names.length) {
      setAnnouncement('Type at least one shopping item')
      return
    }
    addNames(names)
    setDraft('')
  }

  const speakItem = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setAnnouncement('Voice list entry is not supported in this browser. Type the item instead.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-ZA'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const name = cleanName(event.results[0][0].transcript)
      if (name) addNames([name])
    }
    recognition.onerror = () => setAnnouncement('I could not hear that item. Please try again or type it.')
    recognition.onend = () => setListening(false)
    setListening(true)
    setAnnouncement('Listening for one shopping item')
    recognition.start()
  }

  const setDone = (id, done) => {
    const next = itemsRef.current.map((item) => (item.id === id ? { ...item, done } : item))
    replaceItems(next)
    const changed = next.find((item) => item.id === id)
    setAnnouncement(`${changed?.name || 'Item'} ${done ? 'ticked' : 'put back on the list'}`)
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
      if (!match) return `I could not find ${requested} as an unchecked item. Read the list and ask the user to confirm.`
      replaceItems(itemsRef.current.map((item) => (item.id === match.id ? { ...item, done: true } : item)))
      const message = `${match.name} ticked off the shopping list.`
      setAnnouncement(message)
      return message
    }
    if (call.name === 'read_list') return listSummary(itemsRef.current)
    return 'Unknown shopping-list tool.'
  }

  const context = ['Current shopping list:', ...items.map((item) => `- [${item.done ? 'done' : 'needed'}] ${item.name}`)].join('\n')
  const remaining = items.filter((item) => !item.done).length

  return (
    <div>
      <section aria-labelledby="shopping-list-title" className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <ShoppingBasket className="w-7 h-7" aria-hidden="true" />
          <h1 id="shopping-list-title" className="text-3xl font-bold">Grocery Run</h1>
        </div>
        <p className="text-gray-300 mb-5">Add your list before starting. Say one item at a time, or type several items separated by commas or new lines.</p>
        <div className="sr-only" aria-live="assertive" aria-atomic="true">{announcement}</div>

        <label htmlFor="shopping-items" className="block font-semibold mb-2">Shopping items</label>
        <textarea
          id="shopping-items"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows="3"
          placeholder="Milk, brown bread, apples"
          className="w-full p-4 text-lg glass rounded-xl border border-white/30 outline-none focus:ring-4 focus:ring-blue-400 mb-3"
        />
        <div className="grid grid-cols-2 gap-3 mb-5">
          <button type="button" onClick={speakItem} disabled={listening} className="min-h-14 glass-button rounded-xl border border-white/30 font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
            <Mic className="w-5 h-5" aria-hidden="true" /> {listening ? 'Listening' : 'Speak one item'}
          </button>
          <button type="button" onClick={addTyped} className="min-h-14 glass-button rounded-xl border border-white/30 font-semibold flex items-center justify-center gap-2">
            <ListPlus className="w-5 h-5" aria-hidden="true" /> Add items
          </button>
        </div>

        <div className="glass rounded-xl border border-white/20 p-4" aria-labelledby="current-list-title">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 id="current-list-title" className="text-xl font-bold">Your list</h2>
            <span className="text-sm text-gray-300" aria-live="polite">{remaining} remaining</span>
          </div>
          {items.length === 0 ? (
            <p className="text-gray-300">Your list is empty. You can still start and ask Navya to add items.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 min-h-14 rounded-lg border border-white/10 px-3">
                  <label className="flex flex-1 items-center gap-3 min-h-14 cursor-pointer">
                    <input type="checkbox" checked={item.done} onChange={(event) => setDone(item.id, event.target.checked)} className="h-6 w-6 shrink-0" />
                    <span className={item.done ? 'line-through text-gray-400' : 'text-white'}>{item.name}</span>
                    {item.done && <Check className="w-5 h-5 text-green-400" aria-hidden="true" />}
                  </label>
                  <button type="button" onClick={() => removeItem(item.id)} className="min-w-12 min-h-12 flex items-center justify-center rounded-lg" aria-label={`Remove ${item.name}`}>
                    <Trash2 className="w-5 h-5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <LiveGuide mission="grocery" context={context} title="Live grocery guidance" onNeedAccess={onNeedAccess} onToolCall={handleToolCall} />
    </div>
  )
}
