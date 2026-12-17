import { useEffect, useState, type FormEvent } from 'react'
import './Accounts.css'
import { api, calendar, money, SessionExpired, today } from './finance'

const types = {
  CHECKING: 'Checking', SAVINGS: 'Savings', CREDIT_CARD: 'Credit card',
  INVESTMENT: 'Investment', CASH: 'Cash',
}
export type Account = {
  currentBalance: string
  id: string
  name: string
  type: keyof typeof types
  openingBalance: string
  openingDate: string
  isArchived: boolean
}

export default function Accounts({ onExpired }: { onExpired: () => void }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [archived, setArchived] = useState(false)
  const [editor, setEditor] = useState<Account | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    api<Account[]>('accounts').then(data => {
      if (active) setAccounts(data)
    }).catch(err => {
      if (!active) return
      if (err instanceof SessionExpired) onExpired()
      else setError('Could not load your accounts.')
    })
    return () => { active = false }
  }, [retry, onExpired])

  async function save(body: object, id?: string) {
    setBusy(true)
    setError('')
    try {
      const saved = await api<Account>(id ? 'accounts/' + id : 'accounts', id ? 'PATCH' : 'POST', body)
      setAccounts(previous => id
        ? previous!.map(item => item.id === id ? saved : item)
        : [saved, ...previous!])
      if (!id) setArchived(false)
      setEditor(null)
    } catch (err) {
      if (err instanceof SessionExpired) onExpired()
      else setError(err instanceof Error ? err.message : 'Could not save this account.')
    } finally {
      setBusy(false)
    }
  }

  if (!accounts) return error ? <section><p role="alert">{error}</p>
    <button onClick={() => { setError(''); setRetry(retry + 1) }}>Try again</button>
  </section> : <p role="status">Loading accounts…</p>

  const visible = accounts.filter(item => item.isArchived === archived)
  const editing = editor === 'new' ? null : editor
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(Object.fromEntries(new FormData(event.currentTarget)), editing?.id)
  }

  return <section className="accounts">
    <div className="account-heading">
      <h1>Accounts</h1>
      {!editor && <button disabled={busy} onClick={() => { setError(''); setEditor('new') }}>+ Add account</button>}
    </div>
    {editor ? <form className="card account-form" onSubmit={submit}>
      <h2>{editing ? 'Edit account' : 'Add account'}</h2>
      <fieldset disabled={busy}>
        <label>Account name
          <input name="name" required maxLength={100} placeholder="Everyday checking" defaultValue={editing?.name} />
        </label>
        <label>Account type
          <select name="type" defaultValue={editing?.type}>
            {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Opening balance (USD)
          <input name="openingBalance" required inputMode="decimal" defaultValue={editing?.openingBalance ?? '0.00'} />
        </label>
        <label>Opening date
          <input type="date" name="openingDate" required defaultValue={editing?.openingDate ?? today()} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="secondary" onClick={() => { setError(''); setEditor(null) }}>Cancel</button>
          <button>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save account'}</button>
        </div>
      </fieldset>
    </form> : <>
      <div className="filters" aria-label="Account status" role="group">
        {[false, true].map(status => <button key={String(status)} aria-pressed={archived === status}
          disabled={busy} onClick={() => { setArchived(status); setError('') }}>
          {status ? 'Archived' : 'Active'} ({accounts.filter(item => item.isArchived === status).length})
        </button>)}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!visible.length && <div className="empty-state">
        <h2>{archived ? 'No archived accounts' : 'No active accounts'}</h2>
        <p>{archived ? 'Accounts you archive will appear here.' : 'Add an account with its opening balance and date to get started.'}</p>
      </div>}
      <div className="account-grid">
        {visible.map(item => <article className="card" key={item.id}>
          <span className="eyebrow">{types[item.type].toUpperCase()}</span>
          <h2>{item.name}</h2>
          <dl>
            <dt>Current balance</dt><dd><strong>{money.format(Number(item.currentBalance))}</strong></dd>
            <dt>Opening balance</dt><dd>{money.format(Number(item.openingBalance))}</dd>
            <dt>Opening date</dt><dd>{calendar.format(new Date(item.openingDate))}</dd>
          </dl>
          <div className="actions">
            {!archived && <button className="secondary" disabled={busy}
              onClick={() => { setError(''); setEditor(item) }}>Edit</button>}
            <button className="secondary" disabled={busy}
              onClick={() => void save({ isArchived: !archived }, item.id)}>
              {archived ? 'Restore' : 'Archive'}
            </button>
          </div>
        </article>)}
      </div>
    </>}
  </section>
}
