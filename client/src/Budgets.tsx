import { useEffect, useState } from 'react'
import { api, money, SessionExpired } from './finance'
import './Budgets.css'

export type Row = {
  id: string
  name: string
  color: string | null
  isArchived: boolean
  amount: string | null
  spent: string
  remaining: string | null
}
type Props = { busy: boolean; setBusy: (value: boolean) => void; onExpired: () => void }
const format = (amount: string) => money.format(Number(amount))

export default function Budgets({ month, setMonth, ...props }: Props & { month: string; setMonth: (month: string) => void }) {
  return <section className="accounts budgets">
    <div className="account-heading">
      <h1>Budgets</h1>
      <label>Month
        <input type="month" disabled={props.busy} value={month} min="0001-01" max="9999-12"
          onChange={event => setMonth(event.target.value)} />
      </label>
    </div>
    {month ? <Monthly key={month} month={month} {...props} /> : <p>Choose a month to view spending.</p>}
  </section>
}

function Monthly({ month, busy, setBusy, onExpired }: Props & { month: string }) {
  const [rows, setRows] = useState<Row[]>()
  const [editing, setEditing] = useState('')
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let active = true
    api<Row[]>('budgets?month=' + encodeURIComponent(month)).then(data => {
      if (active) setRows(data)
    }).catch(err => {
      if (!active) return
      if (err instanceof SessionExpired) onExpired()
      else setError('Could not load budgets. Check the month and try again.')
    })
    return () => { active = false }
  }, [month, revision, onExpired])

  function reload() {
    setRows(undefined)
    setError('')
    setEditing('')
    refresh(value => value + 1)
  }
  async function update(categoryId: string, amount?: string) {
    setBusy(true)
    setError('')
    try {
      await api('budgets', amount === undefined ? 'DELETE' : 'PUT', { categoryId, month, amount })
      reload()
    } catch (err) {
      if (err instanceof SessionExpired) onExpired()
      else setError(err instanceof Error ? err.message : 'Unable to save this budget.')
    } finally { setBusy(false) }
  }
  if (!rows) return error ? <><p role="alert">{error}</p><button onClick={reload}>Try again</button></>
    : <p role="status">Loading budgets…</p>
  if (!rows.length) return <p className="empty-state">Add an expense category in Categories to set a monthly budget.</p>

  return <>
    <p>Spending includes all expenses recorded for this month across your accounts.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="account-grid">
      {rows.map(row => {
        const over = Number(row.remaining) < 0
        const percent = row.amount ? Number(row.spent) / Number(row.amount) * 100 : 0
        return <article className="card" key={row.id}>
          <h2><i style={{ background: row.color ?? '#38735c' }} />{row.name}{row.isArchived && ' (archived)'}</h2>
          <p><strong>{format(row.spent)}</strong> spent {row.amount && 'of ' + format(row.amount)}</p>
          {row.amount && row.remaining !== null ? <div className={over ? 'over' : 'within'}>
            <progress aria-label={row.name + ' spending'} max={100} value={Math.min(percent, 100)} />
            <div>{over ? format(row.remaining.slice(1)) + ' over budget' : format(row.remaining) + ' remaining'}
              {' · '}{percent.toLocaleString('en-US', { maximumFractionDigits: 1 })}%</div>
          </div> : <div className="within">No budget set</div>}
          {editing === row.id ? <form onSubmit={event => {
            event.preventDefault()
            void update(row.id, String(new FormData(event.currentTarget).get('amount')))
          }}>
            <fieldset disabled={busy}>
              <label>Monthly limit (USD)
                <input required name="amount" inputMode="decimal" defaultValue={row.amount ?? ''} placeholder="0.00" />
              </label>
              <div className="actions">
                <button type="button" className="secondary" onClick={() => { setError(''); setEditing('') }}>Cancel</button>
                <button>Save</button>
              </div>
            </fieldset>
          </form> : <div className="actions">
            {!row.isArchived && <button disabled={busy} className="secondary"
              onClick={() => { setEditing(row.id); setError('') }}>{row.amount ? 'Edit budget' : 'Set budget'}</button>}
            {row.amount && <button disabled={busy} className="text-button" onClick={() => {
              if (window.confirm('Remove the ' + row.name + ' budget for ' + month + '? Transactions will be kept.')) void update(row.id)
            }}>Remove</button>}
          </div>}
        </article>
      })}
    </div>
  </>
}
