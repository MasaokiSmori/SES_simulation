import { useState } from 'react'
import {
  acceptProject,
  advanceWeek,
  assignEmployee,
  createInitialState,
  dismissEmployee,
  formatYen,
  hireCandidate,
  isProjectActive,
  projectProgress,
  searchProjects,
  RENT_PER_MONTH,
  CLOUD_COST_PER_ACTIVE_PROJECT,
  type Project,
  type ProjectStatus,
} from './game'
import './App.css'

const roleLabel: Record<string, string> = {
  engineer: 'エンジニア',
  sales: '営業',
  pm: 'PM',
}

const statusLabel: Record<ProjectStatus, string> = {
  offered: '候補',
  accepted: '受注済',
  development: '進行中',
  at_risk: '納期超過',
  completed: '納品済',
  failed: '失敗',
}

function CashChart({ history }: { history: number[] }) {
  const width = 280
  const height = 110
  const padding = 10
  const min = Math.min(...history, 0)
  const max = Math.max(...history)
  const range = Math.max(max - min, 1)
  const points = history.map((cash, index) => {
    const x = history.length === 1 ? width / 2 : padding + (index / (history.length - 1)) * (width - padding * 2)
    const y = padding + (1 - (cash - min) / range) * (height - padding * 2)
    return `${x},${y}`
  }).join(' ')
  const zeroY = padding + (1 - (0 - min) / range) * (height - padding * 2)

  return (
    <div className="cash-chart" aria-label="現金推移グラフ">
      <div className="chart-labels"><span>最高 {formatYen(max)}</span><span>現在 {formatYen(history.at(-1) ?? 0)}</span></div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`現金は${history.length}回の更新で推移しています`}>
        <line className="chart-base" x1={padding} x2={width - padding} y1={height - padding} y2={height - padding} />
        {min < 0 && <line className="chart-zero" x1={padding} x2={width - padding} y1={zeroY} y2={zeroY} />}
        <polyline className="chart-line" points={points} />
        {history.map((cash, index) => {
          const [x, y] = points.split(' ')[index].split(',')
          return <circle className="chart-point" key={`${cash}-${index}`} cx={x} cy={y} r="2.7" />
        })}
      </svg>
    </div>
  )
}

function App() {
  const [game, setGame] = useState(createInitialState)

  const resetGame = () => {
    if (window.confirm('新しい会社を開始しますか？ 現在の進行は失われます。')) {
      setGame(createInitialState())
    }
  }

  const assignableEmployees = game.employees.filter((employee) => !employee.assignedProjectId && employee.role !== 'sales')

  const renderProject = (project: Project, owned: boolean) => {
    const overdueWeeks = Math.max(0, -project.remainingWeeks)
    return (
      <article className={`project-card${project.status === 'at_risk' ? ' at-risk' : ''}`} key={project.id}>
        <div className="card-heading">
          <span className="pill">{project.category}</span>
          {owned && <span className={`status ${project.status}`}>{statusLabel[project.status]}</span>}
        </div>
        <h3>{project.name}</h3>
        {owned ? (
          <>
            <div className="progress-track" aria-label={`進捗 ${projectProgress(project)}%`}>
              <div className="progress-fill" style={{ width: `${projectProgress(project)}%` }} />
            </div>
            <p className="metrics">
              進捗 {projectProgress(project)}% ・ {overdueWeeks > 0 ? `納期 ${overdueWeeks}週超過` : `残り ${project.remainingWeeks}週`} ・ 品質 {Math.round(project.quality)} ・ 負債 {Math.round(project.technicalDebt)}
            </p>
            {project.status === 'at_risk' && (
              <p className="risk-note" role="status">
                納期を超過しています。毎週 {formatYen(Math.round(project.penalty * 0.15))} の追加費用が発生し、品質と顧客満足が下がり続けます。進捗100%まで人員を投入して決着させてください。
              </p>
            )}
          </>
        ) : (
          <p className="metrics">{formatYen(project.reward)} ・ {project.deadlineWeeks}週 ・ 推奨 {project.recommendedPeople}人</p>
        )}
        <p className="skills">必要スキル：Web {project.requiredSkills.web} / インフラ {project.requiredSkills.infrastructure}</p>
        {owned ? (
          <div className="assignment-buttons">
            {assignableEmployees.map((employee) => (
              <button key={employee.id} type="button" onClick={() => setGame((current) => assignEmployee(current, project.id, employee.id))}>
                {employee.name} を配置
              </button>
            ))}
            {assignableEmployees.length === 0 && <span className="muted">配置可能な技術者はいません</span>}
          </div>
        ) : (
          <button className="primary" type="button" onClick={() => setGame((current) => acceptProject(current, project.id))}>
            受注する（着手金 {formatYen(project.upfrontPayment)}）
          </button>
        )}
      </article>
    )
  }

  const profit = game.totalRevenue - game.totalExpense
  const averageSatisfaction = Math.round(game.employees.reduce((total, employee) => total + employee.satisfaction, 0) / game.employees.length)
  const nextFixedCost = game.employees.reduce((total, employee) => total + employee.salary, 0)
    + RENT_PER_MONTH
    + game.projects.filter((project) => project.status === 'development').length * CLOUD_COST_PER_ACTIVE_PROJECT
  const salesPeople = game.employees.filter((employee) => employee.role === 'sales')
  const salesLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const activeProjects = game.projects.filter(isProjectActive)
  const completedCount = game.projects.filter((project) => project.status === 'completed').length
  const failedCount = game.projects.filter((project) => project.status === 'failed').length

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">ENGINEERING COMPANY SIMULATION</p>
          <h1>Dev Company</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="secondary" onClick={resetGame}>新規ゲーム</button>
          <button type="button" className="primary" onClick={() => window.alert('セーブ機能は次の実装で追加します。')}>保存</button>
        </div>
      </header>

      <section className="stat-grid" aria-label="会社ステータス">
        <div><span>第 {game.week} 週</span><strong>経営状況</strong></div>
        <div><span>現金</span><strong>{formatYen(game.cash)}</strong></div>
        <div><span>売上 / 利益</span><strong>{formatYen(game.totalRevenue)} / {formatYen(profit)}</strong></div>
        <div><span>次回固定費</span><strong>{formatYen(nextFixedCost)}</strong></div>
        <div><span>評判</span><strong>{game.reputation}</strong></div>
        <div><span>社員満足</span><strong>{averageSatisfaction}</strong></div>
      </section>

      {game.gameOverReason && <section className="notice" role="alert">{game.gameOverReason}</section>}

      <section className="guide" aria-label="操作ガイド">
        <strong>操作ガイド</strong>
        <span>① 案件を受注 → ② 技術者を配置 → ③ 「次の週へ」で進捗を確認</span>
      </section>

      <div className="game-grid">
        <section className="column">
          <div className="section-heading">
            <h2>案件候補</h2>
            <div className="section-actions">
              <span>営業 {salesPeople.length}人 / Lv.{salesLevel}</span>
              <button className="small-action" type="button" title="営業人数とレベルが、案件数と契約条件を改善します" disabled={game.lastSalesWeek === game.week} onClick={() => setGame(searchProjects)}>営業活動</button>
            </div>
          </div>
          <div className="card-list">{game.offers.map((project) => renderProject(project, false))}</div>
        </section>

        <section className="column">
          <div className="section-heading">
            <h2>進行中案件</h2>
            <span>{activeProjects.length}件 ・ 納品 {completedCount} ・ 失敗 {failedCount}</span>
          </div>
          <div className="card-list">
            {activeProjects.length === 0 ? <p className="empty">進行中の案件はありません。</p> : activeProjects.map((project) => renderProject(project, true))}
          </div>
        </section>

        <section className="column employees-column">
          <div className="section-heading"><h2>社員</h2><span>{game.employees.length}人</span></div>
          <div className="employee-list">
            {game.employees.map((employee) => (
              <article className="employee-card" key={employee.id}>
                <div className={`avatar ${employee.role}`}>{employee.name.slice(0, 1)}</div>
                <div>
                  <h3>{employee.name}</h3>
                  <p>{roleLabel[employee.role]} Lv.{employee.level} ・ {employee.traits.join(' / ')}</p>
                  <p className="metrics">疲労 {employee.fatigue} ・ 満足 {employee.satisfaction} ・ {employee.assignedProjectId ? '案件稼働中' : '待機中'}</p>
                  <button className="dismiss-button" type="button" onClick={() => {
                    if (window.confirm(`${employee.name}を退職処理しますか？`)) {
                      setGame((current) => dismissEmployee(current, employee.id))
                    }
                  }}>退職処理</button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="column recruitment-column">
          <div className="section-heading"><h2>採用候補</h2><span>{game.candidates.length}人 / 上限 {game.employees.length}/{game.officeCapacity}人</span></div>
          <div className="card-list">
            {game.candidates.length === 0 ? <p className="empty">今月の候補者はいません。月末に採用市場が更新されます。</p> : game.candidates.map((candidate) => {
              const cost = candidate.joiningBonus + candidate.hiringFee
              const canHire = game.employees.length < game.officeCapacity && game.cash >= cost
              return (
                <article className="candidate-card" key={candidate.id}>
                  <div className="card-heading"><span className="pill">{roleLabel[candidate.role]}</span><span>Lv.{candidate.level}</span></div>
                  <h3>{candidate.name}</h3>
                  <p className="metrics">希望給与 {formatYen(candidate.salary)} / 月</p>
                  <p className="skills">{candidate.role === 'engineer' ? `Web ${candidate.skills.web} / インフラ ${candidate.skills.infrastructure}` : candidate.traits.join(' / ')}</p>
                  <p className="metrics">採用費・一時金 {formatYen(cost)}</p>
                  <button className="primary" type="button" disabled={!canHire} onClick={() => setGame((current) => hireCandidate(current, candidate.id))}>
                    {game.employees.length >= game.officeCapacity ? 'オフィス上限' : game.cash < cost ? '資金不足' : '採用する'}
                  </button>
                </article>
              )
            })}
          </div>
        </section>

        <aside className="log-panel">
          <div className="section-heading"><h2>経営ログ</h2></div>
          <CashChart history={game.cashHistory} />
          <ol>
            {game.logs.map((log, index) => <li key={`${log}-${index}`}>{log}</li>)}
          </ol>
          <button className="advance-button" type="button" disabled={Boolean(game.gameOverReason)} onClick={() => setGame(advanceWeek)}>
            次の週へ <span>→</span>
          </button>
        </aside>
      </div>
    </main>
  )
}

export default App
