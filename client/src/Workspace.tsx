import { Fragment, useEffect, useState, type FormEvent } from 'react'
import Accounts, { type Account } from './Accounts'
import { api, calendar, money, SessionExpired, today } from './finance'
import './Workspace.css'
import Budgets from './Budgets'
import Dashboard from './Dashboard'

type Category = {
  id: string
  name: string
  type: 'INCOME' | 'EXPENSE'
  color: string | null
  isArchived: boolean
}
type Entry = {
  id: string
  accountId: string
  categoryId: string
  description: string
  amount: string
  transactionDate: string
  notes: string | null
}
type Props = { onExpired: () => void }
const pages = ['Dashboard', 'Accounts', 'Categories', 'Transactions', 'Budgets'] as const
type Page = typeof pages[number]
const direction = { INCOME: 'Income', EXPENSE: 'Expense' }

export default function Workspace({ onExpired }: Props) {
  const [page, setPage] = useState<Page>('Dashboard')
  const [month, setMonth] = useState(today().slice(0, 7))
  const [busy, setBusy] = useState(false)
  return <>
    <nav className="workspace-nav" aria-label="Finance">
      {pages.map(name => <button key={name} disabled={busy} aria-current={page === name ? 'page' : undefined}
        onClick={() => setPage(name)}>{name}</button>)}
    </nav>
    {page === 'Accounts' ? <Accounts onExpired={onExpired} /> :
      page === 'Dashboard' ? <Dashboard month={month} setMonth={setMonth} onExpired={onExpired}
        openBudgets={() => setPage('Budgets')} openAccounts={() => setPage('Accounts')} /> :
      page === 'Budgets' ? <Budgets month={month} setMonth={setMonth} onExpired={onExpired} busy={busy} setBusy={setBusy} /> :
      <Ledger key={page} categoriesOnly={page === 'Categories'} onExpired={onExpired}
        busy={busy} setBusy={setBusy} />}
  </>
}

type LedgerProps = Props & { categoriesOnly: boolean; busy: boolean; setBusy: (value: boolean) => void }
function Ledger({ categoriesOnly, onExpired, busy, setBusy }: LedgerProps) {
  const [records, setRecords] = useState<{ categories: Category[]; accounts: Account[]; entries: Entry[] }>()
  const [revision, refresh] = useState(0)
  const [error, setError] = useState('')
  const [editor, setEditor] = useState<string | null>(null)
  const [archived, setArchived] = useState(false)
  const [filter, setFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [period, setPeriod] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [sort, setSort] = useState('newest')
  const filteringByType = categoryFilter === 'INCOME' || categoryFilter === 'EXPENSE'
  const resource = categoriesOnly ? 'categories' : 'transactions'
  const noun = categoriesOnly ? 'category' : 'transaction'

  useEffect(() => {
    let active = true
    Promise.all([
      api<Category[]>('categories'),
      categoriesOnly ? [] : api<Account[]>('accounts'),
      categoriesOnly ? [] : api<Entry[]>('transactions'),
    ]).then(([categories, accounts, entries]) => {
      if (active) setRecords({ categories, accounts, entries })
    }).catch(err => {
      if (!active) return
      if (err instanceof SessionExpired) onExpired()
      else setError('Unable to load ' + resource + '.')
    })
    return () => { active = false }
  }, [revision, categoriesOnly, resource, onExpired])

  function open(id: string | null) {
    setError('')
    setEditor(id)
  }
  function reload() {
    setRecords(undefined)
    setError('')
    refresh(value => value + 1)
  }
  async function change(id: string, body?: object) {
    setBusy(true)
    setError('')
    try {
      await api(resource + (id ? '/' + id : ''), !body ? 'DELETE' : id ? 'PATCH' : 'POST', body)
      if (!id) setArchived(false)
      if (body && 'accountId' in body && filter) setFilter(String(body.accountId))
      if (body && 'categoryId' in body) {
        const categoryId = String(body.categoryId)
        if (categoryFilter) setCategoryFilter(filteringByType ? categoryMap.get(categoryId)?.type ?? '' : categoryId)
      }
      setEditor(null)
      reload()
    } catch (err) {
      if (err instanceof SessionExpired) onExpired()
      else setError(err instanceof Error ? err.message : 'Could not save changes.')
    } finally { setBusy(false) }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void change(editor!, Object.fromEntries(new FormData(event.currentTarget)))
  }
  if (!records) return error ? <section><p role="alert">{error}</p><button onClick={reload}>Try again</button></section>
    : <p role="status">Loading {resource}…</p>

  const { accounts, categories, entries } = records
  const category = categories.find(c => c.id === editor)
  const entry = entries.find(e => e.id === editor)
  const available = accounts.filter(a => !a.isArchived || a.id === entry?.accountId)
  const choices = categories.filter(c => !c.isArchived || c.id === entry?.categoryId)
  const visible = categories.filter(c => c.isArchived === archived)
  const categoryMap = new Map(categories.map(c => [c.id, c]))
  const years = period === 'year'
    ? [...new Set(entries.map(e => e.transactionDate.slice(0, 4)))].sort().reverse()
    : []
  const rows = entries.filter(e =>
    (!filter || filter === e.accountId) &&
    e.transactionDate.startsWith(dateFilter) &&
    (!categoryFilter || categoryFilter === e.categoryId || categoryFilter === categoryMap.get(e.categoryId)?.type))
  rows.sort((a, b) => {
    const newest = b.transactionDate.localeCompare(a.transactionDate)
    if (sort === 'oldest') return -newest
    if (sort === 'largest') return Number(b.amount) - Number(a.amount) || newest
    if (sort === 'smallest') return Number(a.amount) - Number(b.amount) || newest
    return newest
  })
  const selected = accounts.find(a => a.id === filter)
  const ready = categoriesOnly || (available.length > 0 && choices.length > 0)
  const accountMap = new Map(accounts.map(a => [a.id, a]))
  const alert = error && <p role="alert" className="error">{error}</p>

  return <section className="accounts ledger">
    <div className="account-heading">
      <h1>{categoriesOnly ? 'Categories' : 'Transactions'}</h1>
      {editor === null && ready && <button disabled={busy} onClick={() => open('')}>+ Add {noun}</button>}
    </div>
    {editor !== null ? <form className="card account-form" onSubmit={submit}>
      <h2>{editor ? 'Edit' : 'Add'} {noun}</h2>
      <fieldset disabled={busy}>
        {categoriesOnly ? <>
          <label>Category name<input required name="name" maxLength={100} defaultValue={category?.name} /></label>
          <label>Type<select name="type" disabled={!!category} defaultValue={category?.type ?? 'EXPENSE'}>
            <option value="EXPENSE">Expense</option><option value="INCOME">Income</option>
          </select></label>
          <label>Color<input name="color" type="color" defaultValue={category?.color ?? '#38735c'} /></label>
        </> : <>
          <label>Description<input name="description" required maxLength={255} defaultValue={entry?.description} /></label>
          <label>Account<select name="accountId" required defaultValue={entry?.accountId ?? (selected?.isArchived ? '' : filter)}>
            <option value="">Choose an account</option>
            {available.map(a => <option key={a.id} value={a.id}>{a.name}{a.isArchived && ' (archived)'}</option>)}
          </select></label>
          <label>Category<select name="categoryId" required
            defaultValue={entry?.categoryId ?? (filteringByType || categoryMap.get(categoryFilter)?.isArchived ? '' : categoryFilter)}>
            <option value="">Choose income or expense</option>
            {(['INCOME', 'EXPENSE'] as const).map(type => <optgroup key={type} label={direction[type]}>
              {choices.filter(c => c.type === type).map(c => <option key={c.id} value={c.id}>
                {direction[type]} · {c.name}{c.isArchived && ' (archived)'}</option>)}
            </optgroup>)}
          </select></label>
          <label>Amount (USD)<input required name="amount" inputMode="decimal" placeholder="0.00" defaultValue={entry?.amount} /></label>
          <small>Enter a positive amount. Expenses are subtracted automatically.</small>
          <label>Date<input required name="transactionDate" type="date" defaultValue={entry?.transactionDate ?? today()} /></label>
          <label>Notes (optional)<input name="notes" maxLength={2000} defaultValue={entry?.notes ?? ''} /></label>
        </>}
        {alert}
        <div className="actions">
          <button type="button" className="secondary" onClick={() => open(null)}>Cancel</button>
          <button>{busy ? 'Saving…' : 'Save ' + noun}</button>
        </div>
      </fieldset>
    </form> : <>
      {alert}
      {categoriesOnly ? <>
        <div className="filters">
          {[false, true].map(status => <button key={String(status)} aria-pressed={archived === status}
            onClick={() => { setArchived(status); setError('') }}>{status ? 'Archived' : 'Active'}</button>)}
        </div>
        {!visible.length && <p>No {archived ? 'archived' : 'active'} categories yet.</p>}
        {(['INCOME', 'EXPENSE'] as const).map(type => {
          const group = visible.filter(c => c.type === type)
          return group.length > 0 && <section key={type}>
            <h2>{direction[type]}</h2>
            {group.map(c => <article key={c.id}>
              <strong><i style={{ background: c.color ?? '#38735c' }} />{c.name}</strong>
              <div>
                <button disabled={busy} onClick={() => open(c.id)}>Edit</button>
                <button disabled={busy} onClick={() => void change(c.id, { isArchived: !archived })}>
                  {archived ? 'Restore' : 'Archive'}
                </button>
              </div>
            </article>)}
          </section>
        })}
      </> : <>
        {!ready && <p className="empty-state">To record transactions, add or restore an active account and a category.</p>}
        <div className="ledger-filter">
          <label>Account<select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All accounts</option>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.name}{a.isArchived && ' (archived)'}</option>)}
          </select></label>
          <label>Category<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="">All categories</option>
            {(['INCOME', 'EXPENSE'] as const).map(type => <Fragment key={type}>
              <option value={type} className="category-heading">{direction[type]}</option>
              {categories.filter(c => c.type === type).map(c => <option key={c.id} value={c.id}>
                {'\u2003'}{c.name}{c.isArchived && ' (archived)'}
              </option>)}
            </Fragment>)}
          </select></label>
          <label>Period<select value={period} onChange={e => {
            setPeriod(e.target.value)
            setDateFilter('')
          }}>
            <option value="">All dates</option>
            <option value="date">Specific date</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select></label>
          {period === 'year' ? <label>Year<select value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
            <option value="">All years</option>
            {years.map(year => <option key={year}>{year}</option>)}
          </select></label> : period && <label>{period === 'date' ? 'Date' : 'Month'}
            <input key={period} type={period} value={dateFilter} onChange={e => setDateFilter(e.target.value)} />
          </label>}
          <label>Sort by<select value={sort} onChange={e => setSort(e.target.value)}>
            <option value="newest">Date · newest first</option>
            <option value="oldest">Date · oldest first</option>
            <option value="largest">Amount · largest first</option>
            <option value="smallest">Amount · smallest first</option>
          </select></label>
        </div>
        <div className="ledger-results">
          <span role="status">{rows.length} {rows.length === 1 ? 'transaction' : 'transactions'}</span>
          {(filter || categoryFilter || period) && <button className="text-button" onClick={() => {
            setFilter('')
            setCategoryFilter('')
            setPeriod('')
            setDateFilter('')
          }}>Clear filters</button>}
          {selected && <strong>Current balance {money.format(Number(selected.currentBalance))}</strong>}
        </div>
        {!rows.length && <p role="status">{filter || categoryFilter || dateFilter
          ? 'No transactions match these filters.' : 'No transactions yet.'}</p>}
        {rows.map(row => {
          const c = categoryMap.get(row.categoryId)
          const income = c?.type === 'INCOME'
          return <article key={row.id}>
            <div>
              <strong>{row.description}</strong>
              <p>{calendar.format(new Date(row.transactionDate))} · {accountMap.get(row.accountId)?.name} · {c?.name}</p>
              {row.notes && <p>{row.notes}</p>}
            </div>
            <strong className={income ? 'income' : 'expense'}>{income ? '+' : '−'}{money.format(Number(row.amount))}</strong>
            <div>
              <button disabled={busy} onClick={() => open(row.id)}>Edit</button>
              <button disabled={busy} onClick={() => {
                if (window.confirm('Delete “' + row.description + '” and update the account balance?')) void change(row.id)
              }}>Delete</button>
            </div>
          </article>
        })}
      </>}
    </>}
  </section>
}
