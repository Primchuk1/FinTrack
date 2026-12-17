import { useEffect, useState } from 'react'
import { api, money, SessionExpired } from './finance'
import type { Row } from './Budgets'
import './Dashboard.css'

type Summary = {
  netWorth: string
  income: string
  expenses: string
  netIncome: string
  categories: Row[]
  budget: { planned: string; spent: string; remaining: string; unbudgeted: string }
}
type Props = {
  month: string
  setMonth: (month: string) => void
  onExpired: () => void
  openBudgets: () => void
  openAccounts: () => void
}
const usd = (value: string) => money.format(Number(value))
const remainder = (value: string) => value.startsWith('-')
  ? usd(value.slice(1)) + ' over' : usd(value) + ' left'

export default function Dashboard(props: Props) {
  const [retry, setRetry] = useState(0)
  return <section className="accounts dashboard">
    <div className="account-heading">
      <h1>Dashboard</h1>
      <label>Month<input type="month" min="0001-01" max="9999-12" value={props.month}
        onChange={event => props.setMonth(event.target.value)} /></label>
    </div>
    {props.month ? <Overview key={props.month + ':' + retry} {...props} retry={() => setRetry(retry + 1)} />
      : <p>Choose a month to see your dashboard.</p>}
  </section>
}

function Overview({ month, onExpired, openAccounts, openBudgets, retry }: Props & { retry: () => void }) {
  const [data, setData] = useState<Summary>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    api<Summary>('dashboard?month=' + encodeURIComponent(month)).then(result => {
      if (active) setData(result)
    }).catch(error => {
      if (!active) return
      if (error instanceof SessionExpired) onExpired()
      else setFailed(true)
    })
    return () => { active = false }
  }, [month, onExpired])

  if (failed) return <><p role="alert">Could not load this month.</p><button onClick={retry}>Try again</button></>
  if (!data) return <p role="status">Loading dashboard…</p>

  const { categories, budget, expenses } = data
  const spending = categories.filter(row => Number(row.spent) > 0)
    .sort((a, b) => Number(b.spent) - Number(a.spent))
  const limits = categories.filter(row => row.amount !== null)
    .sort((a, b) => Number(a.remaining) - Number(b.remaining))
  const metrics = [
    ['Income', data.income], ['Expenses', expenses], ['Net income', data.netIncome],
  ] as const

  return <>
    <div className="metrics">
      <div className="worth">
        <span>Month-end net worth</span>
        <strong>{usd(data.netWorth)}</strong>
        <button onClick={openAccounts}>View accounts →</button>
      </div>
      {metrics.map(([label, value]) => <div key={label}>
        <span>{label}</span><strong>{usd(value)}</strong>
      </div>)}
    </div>
    <p className="scope">Net worth includes archived accounts and all entries dated through the end of the selected month.</p>
    <div className="reports">
      <section className="card">
        <h2>Spending by category</h2>
        {!spending.length && <p>No expenses recorded this month.</p>}
        {spending.map(row => {
          const share = Number(row.spent) / Number(expenses) * 100
          return <div className="report-line" key={row.id}>
            <div><span>{row.name}</span><strong>{usd(row.spent)}</strong></div>
            <div><div className="track" aria-hidden="true">
              <div style={{ width: share + '%', backgroundColor: row.color ?? '#38735c' }} />
            </div><span>{share < 0.1 ? '<0.1' : Number(share.toFixed(1))}%</span></div>
          </div>
        })}
      </section>
      <section className="card">
        <h2>Budget summary</h2>
        {limits.length ? <>
          <p><strong>{usd(budget.spent)}</strong> of {usd(budget.planned)} spent in budgeted categories</p>
          <strong className={Number(budget.remaining) < 0 ? 'exceeded' : ''}>{remainder(budget.remaining)} overall</strong>
          {limits.map(row => <div className="report-line" key={row.id}>
            <div><span>{row.name}</span><strong className={Number(row.remaining) < 0 ? 'exceeded' : ''}>
              {remainder(row.remaining!)}</strong></div>
            <div><progress aria-label={row.name + ' budget used'} max={Number(row.amount)}
              value={Math.min(Number(row.spent), Number(row.amount))} />
              <span>{usd(row.spent)} / {usd(row.amount!)}</span></div>
          </div>)}
        </> : <p>No spending limits set for this month.</p>}
        <p>Unbudgeted spending <strong>{usd(budget.unbudgeted)}</strong></p>
        <button className="secondary" onClick={openBudgets}>Manage budgets →</button>
      </section>
    </div>
  </>
}
