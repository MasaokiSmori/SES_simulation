import { useEffect, useRef, useState } from 'react'
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  deleteSave,
  listSlots,
  loadGame,
  saveGame,
  type SlotStatus,
} from './services/saveService'
import {
  acceptProject,
  advanceWeek,
  assignEmployee,
  createInitialState,
  dismissEmployee,
  formatYen,
  combinedPolicyEffect,
  experienceForNextLevel,
  hireCandidate,
  isProjectActive,
  projectProgress,
  searchProjects,
  setProjectOvertime,
  setProjectPolicy,
  startTraining,
  CLOUD_COST_PER_ACTIVE_PROJECT,
  MAX_LEVEL,
  SATISFACTION_WARNING,
  TRAINING_PROGRAMS,
  companyLevelDefinition,
  moveOffice,
  officeCapacity,
  officeMoveStatus,
  rentPerMonth,
  reputationEffect,
  TRAIT_EFFECT_DESCRIPTIONS,
  type DevelopmentPolicy,
  type OvertimePolicy,
  type Project,
  type ProjectStatus,
  type TrainingProgram,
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

const developmentPolicies: { key: DevelopmentPolicy; short: string; full: string }[] = [
  { key: 'speed', short: '速度', full: 'スピード優先：進捗が上がるが品質が下がり負債が増える' },
  { key: 'balanced', short: '標準', full: 'バランス：進捗・品質・負債を平均的に保つ' },
  { key: 'quality', short: '品質', full: '品質優先：進捗は落ちるが品質が上がり負債が減る' },
]

const overtimePolicies: { key: OvertimePolicy; short: string; full: string }[] = [
  { key: 'none', short: 'なし', full: '残業なし：進捗は伸びないが、稼働しながら疲労が回復する' },
  { key: 'moderate', short: '適度', full: '適度な残業：進捗が伸びるが疲労が溜まる' },
  { key: 'death_march', short: 'デスマ', full: 'デスマーチ：進捗は最速だが疲労が激増し品質が崩れる' },
]

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`)

const trainingPrograms: { key: TrainingProgram; label: string }[] = [
  { key: 'web', label: 'Web研修' },
  { key: 'mobile', label: 'モバイル研修' },
  { key: 'infrastructure', label: 'インフラ研修' },
  { key: 'leadership', label: 'リーダー研修' },
]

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

const slotLabel = (slot: number) => (slot === AUTOSAVE_SLOT ? 'オートセーブ' : `スロット ${slot}`)

const formatSavedAt = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? '日時不明'
    : new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function App() {
  const [game, setGame] = useState(createInitialState)
  const [saveOpen, setSaveOpen] = useState(false)
  const [slots, setSlots] = useState<SlotStatus[]>([])
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  // 週送りで状態が変わったときだけオートセーブしたいので、直前の週を覚えておく
  const lastAutosavedWeek = useRef(game.week)

  // spec 11: 週処理の完了後にオートセーブする
  useEffect(() => {
    if (game.week === lastAutosavedWeek.current) return
    lastAutosavedWeek.current = game.week
    saveGame(AUTOSAVE_SLOT, game)
  }, [game])

  const refreshSlots = () => setSlots(listSlots())

  const openSaveDialog = () => {
    refreshSlots()
    setSaveMessage(null)
    setSaveOpen(true)
  }

  const handleSave = (slot: number) => {
    const result = saveGame(slot, game)
    setSaveMessage(result.ok ? `${slotLabel(slot)} に保存しました。` : `保存できません：${result.reason}`)
    refreshSlots()
  }

  const handleLoad = (slot: number) => {
    const result = loadGame(slot)
    if (!result.ok) {
      setSaveMessage(`読み込めません：${result.reason}`)
      return
    }
    if (!window.confirm(`${slotLabel(slot)} を読み込みますか？ 現在の進行は失われます。`)) return
    lastAutosavedWeek.current = result.state.week
    setGame(result.state)
    setSaveOpen(false)
  }

  const handleDelete = (slot: number) => {
    if (!window.confirm(`${slotLabel(slot)} を削除しますか？`)) return
    deleteSave(slot)
    setSaveMessage(`${slotLabel(slot)} を削除しました。`)
    refreshSlots()
  }

  const resetGame = () => {
    if (window.confirm('新しい会社を開始しますか？ 現在の進行は失われます。')) {
      const fresh = createInitialState()
      lastAutosavedWeek.current = fresh.week
      setGame(fresh)
    }
  }

  const assignableEmployees = game.employees.filter((employee) => !employee.assignedProjectId && !employee.training && employee.role !== 'sales')

  const renderProject = (project: Project, owned: boolean) => {
    const overdueWeeks = Math.max(0, -project.remainingWeeks)
    const effect = combinedPolicyEffect(project.policy, project.overtime)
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
            <div className="policy-row">
              <span className="policy-label" id={`dev-policy-${project.id}`}>開発方針</span>
              <div className="policy-options" role="group" aria-labelledby={`dev-policy-${project.id}`}>
                {developmentPolicies.map(({ key, short, full }) => (
                  <button
                    key={key}
                    type="button"
                    title={full}
                    aria-pressed={project.policy === key}
                    className={`policy-button${project.policy === key ? ' selected' : ''}`}
                    onClick={() => setGame((current) => setProjectPolicy(current, project.id, key))}
                  >
                    {short}
                  </button>
                ))}
              </div>
            </div>
            <div className="policy-row">
              <span className="policy-label" id={`overtime-${project.id}`}>残業方針</span>
              <div className="policy-options" role="group" aria-labelledby={`overtime-${project.id}`}>
                {overtimePolicies.map(({ key, short, full }) => (
                  <button
                    key={key}
                    type="button"
                    title={full}
                    aria-pressed={project.overtime === key}
                    className={`policy-button${project.overtime === key ? ' selected' : ''}`}
                    onClick={() => setGame((current) => setProjectOvertime(current, project.id, key))}
                  >
                    {short}
                  </button>
                ))}
              </div>
            </div>
            <p className="policy-effect">
              進捗 ×{effect.progressModifier.toFixed(2)} ・ 品質は {effect.qualityTarget} へ収束（要求 {project.qualityRequirement}）
              <br />
              毎週：負債 {signed(effect.debt)} ・ 担当者の疲労 {signed(effect.fatigue)}
            </p>
          </>
        ) : (
          <p className="metrics">{formatYen(project.reward)} ・ {project.deadlineWeeks}週 ・ 推奨 {project.recommendedPeople}人</p>
        )}
        <p className="skills">
          必要スキル：Web {project.requiredSkills.web}
          {project.requiredSkills.mobile > 0 && ` / モバイル ${project.requiredSkills.mobile}`}
          {` / インフラ ${project.requiredSkills.infrastructure}`}
        </p>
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
    + rentPerMonth(game.companyLevel)
    + game.projects.filter((project) => project.status === 'development').length * CLOUD_COST_PER_ACTIVE_PROJECT
  const level = companyLevelDefinition(game.companyLevel)
  const capacity = officeCapacity(game.companyLevel)
  const move = officeMoveStatus(game)
  const salesPeople = game.employees.filter((employee) => employee.role === 'sales')
  const salesLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const reputation = reputationEffect(game.reputation)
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
          <button type="button" className="primary" onClick={openSaveDialog}>保存 / 再開</button>
        </div>
      </header>

      <section className="stat-grid" aria-label="会社ステータス">
        <div><span>第 {game.week} 週 ・ Lv.{game.companyLevel}</span><strong>{level.name}</strong></div>
        <div><span>現金</span><strong>{formatYen(game.cash)}</strong></div>
        <div><span>売上 / 利益</span><strong>{formatYen(game.totalRevenue)} / {formatYen(profit)}</strong></div>
        <div><span>次回固定費</span><strong>{formatYen(nextFixedCost)}</strong></div>
        <div title={`評判により、営業活動の案件候補 +${reputation.offerCountBonus}件、報酬 ×${reputation.rewardMultiplier.toFixed(2)}、採用候補スキル +${reputation.candidateSkillBonus} になります。`}><span>評判 / 技術的負債</span><strong>{game.reputation} / {Math.round(game.technicalDebt)}</strong></div>
        <div><span>社員満足</span><strong>{averageSatisfaction}</strong></div>
      </section>

      {game.gameOverReason && <section className="notice" role="alert">{game.gameOverReason}</section>}

      {saveOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setSaveOpen(false)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <h2 id="save-dialog-title">保存 / 再開</h2>
              <button type="button" onClick={() => setSaveOpen(false)}>閉じる</button>
            </div>
            {saveMessage && <p className="modal-message" role="status">{saveMessage}</p>}
            <ul className="slot-list">
              {slots.map((slot) => (
                <li className="slot" key={slot.slot}>
                  <div className="slot-info">
                    <strong>{slotLabel(slot.slot)}</strong>
                    {slot.kind === 'ready' && (
                      <span>
                        第 {slot.summary.week} 週 ・ Lv.{slot.summary.companyLevel} ・ 社員 {slot.summary.employees}人 ・{' '}
                        {formatYen(slot.summary.cash)}
                        <br />
                        <span className="muted">{formatSavedAt(slot.summary.savedAt)}</span>
                      </span>
                    )}
                    {slot.kind === 'empty' && <span className="muted">空きスロット</span>}
                    {slot.kind === 'broken' && <span className="slot-broken">読み込めません：{slot.reason}</span>}
                  </div>
                  <div className="slot-actions">
                    {slot.slot !== AUTOSAVE_SLOT && (
                      <button type="button" onClick={() => handleSave(slot.slot)}>保存</button>
                    )}
                    <button type="button" className="primary" disabled={slot.kind !== 'ready'} onClick={() => handleLoad(slot.slot)}>
                      再開
                    </button>
                    <button type="button" className="dismiss-button" disabled={slot.kind === 'empty'} onClick={() => handleDelete(slot.slot)}>
                      削除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="modal-note">
              オートセーブは週送りのたびに自動で更新されます（手動保存は{MANUAL_SLOTS.length}スロット）。
              データはこのブラウザのローカル領域にのみ保存されます。
            </p>
          </section>
        </div>
      )}

      <section className="office" aria-label="オフィスと会社レベル">
        <div className="office-current">
          <strong>{level.name}</strong>
          <span>席 {game.employees.length}/{capacity}人 ・ 家賃 {formatYen(level.rentPerMonth)}/月</span>
        </div>
        {move.next ? (
          <>
            <div className="office-next">
              <span>次：{move.next.name}</span>
              <span className="muted">
                席 {move.next.officeCapacity}人 ・ 家賃 {formatYen(move.next.rentPerMonth)}/月 ・
                条件 社員{move.next.requiredEmployees}人 / 累計売上 {formatYen(move.next.requiredTotalRevenue)}
              </span>
              {move.blockers.length > 0 && <span className="office-blockers">未達：{move.blockers.join(' ・ ')}</span>}
            </div>
            <button
              className="primary"
              type="button"
              disabled={move.blockers.length > 0}
              title={move.blockers.length > 0 ? `未達：${move.blockers.join(' / ')}` : '会社レベルが上がり、席と受注できる案件の規模が広がります'}
              onClick={() => {
                if (window.confirm(`${formatYen(move.next!.movingCost)} を支払って「${move.next!.name}」へ移転しますか？ 家賃は月 ${formatYen(move.next!.rentPerMonth)} に上がります。`)) {
                  setGame(moveOffice)
                }
              }}
            >
              オフィス引っ越し {formatYen(move.next.movingCost)}
            </button>
          </>
        ) : (
          <div className="office-next"><span>最大規模に到達しています</span></div>
        )}
      </section>

      <section className="guide" aria-label="操作ガイド">
        <strong>操作ガイド</strong>
        <span>① 案件を受注 → ② 技術者を配置 → ③ 「次の週へ」で進捗を確認</span>
      </section>

      <div className="game-grid">
        <section className="column">
          <div className="section-heading">
            <h2>案件候補</h2>
            <div className="section-actions">
              <span title={`評判補正：案件候補 +${reputation.offerCountBonus}件、報酬 ×${reputation.rewardMultiplier.toFixed(2)}`}>営業 {salesPeople.length}人 / Lv.{salesLevel}</span>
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
            {game.employees.map((employee) => {
              const maxed = employee.level >= MAX_LEVEL
              const nextLevelAt = experienceForNextLevel(employee.level)
              const canTrain = !employee.assignedProjectId && !employee.training
              // 退職兆候（spec 5.5）。満足度が低いか疲労が高い社員をプレイヤーへ予告する
              const atRiskOfLeaving = employee.satisfaction < SATISFACTION_WARNING || employee.fatigue > 80
              return (
                <article className="employee-card" key={employee.id}>
                  <div className={`avatar ${employee.role}`}>{employee.name.slice(0, 1)}</div>
                  <div className="employee-body">
                    <h3>{employee.name}</h3>
                    <p title={employee.traits.map((trait) => `${trait}：${TRAIT_EFFECT_DESCRIPTIONS[trait] ?? '効果なし'}`).join('\n')}>
                      {roleLabel[employee.role]} Lv.{employee.level} ・ {employee.traits.join(' / ')}
                    </p>
                    <p className="skills">Web {Math.round(employee.skills.web)} / モバイル {Math.round(employee.skills.mobile)} / インフラ {Math.round(employee.skills.infrastructure)}</p>
                    <div className="experience-track" aria-label={maxed ? 'レベル上限' : `経験値 ${Math.round(employee.experience)} / ${nextLevelAt}`}>
                      <div className="experience-fill" style={{ width: `${maxed ? 100 : (employee.experience / nextLevelAt) * 100}%` }} />
                    </div>
                    <p className="metrics">
                      {maxed ? '経験値 上限' : `経験値 ${Math.round(employee.experience)}/${nextLevelAt}`} ・ 疲労 {employee.fatigue} ・ 満足 {Math.round(employee.satisfaction)} ・{' '}
                      {employee.training
                        ? `研修中（残り${employee.training.remainingWeeks}週）`
                        : employee.assignedProjectId ? '案件稼働中' : '待機中'}
                    </p>
                    {atRiskOfLeaving && (
                      <p className="quit-warning" role="status">
                        退職の兆候があります（満足 {Math.round(employee.satisfaction)}・疲労 {employee.fatigue}）。
                        残業を止めるか、研修や案件配置で報いてください。
                      </p>
                    )}
                    {canTrain && (
                      <div className="training-buttons">
                        {trainingPrograms.map(({ key, label }) => {
                          const definition = TRAINING_PROGRAMS[key]
                          const affordable = game.cash >= definition.cost
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={!affordable}
                              title={`${label}：${formatYen(definition.cost)} / ${definition.weeks}週。期間中は案件へ配置できません`}
                              onClick={() => setGame((current) => startTraining(current, employee.id, key))}
                            >
                              {label} {formatYen(definition.cost)}
                            </button>
                          )
                        })}
                      </div>
                    )}
                    <button className="dismiss-button" type="button" onClick={() => {
                      if (window.confirm(`${employee.name}を退職処理しますか？`)) {
                        setGame((current) => dismissEmployee(current, employee.id))
                      }
                    }}>退職処理</button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        <section className="column recruitment-column">
          <div className="section-heading"><h2>採用候補</h2><span>{game.candidates.length}人 / 席 {game.employees.length}/{capacity}人</span></div>
          <div className="card-list">
            {game.candidates.length === 0 ? <p className="empty">今月の候補者はいません。月末に採用市場が更新されます。</p> : game.candidates.map((candidate) => {
              const cost = candidate.joiningBonus + candidate.hiringFee
              const canHire = game.employees.length < capacity && game.cash >= cost
              return (
                <article className="candidate-card" key={candidate.id}>
                  <div className="card-heading"><span className="pill">{roleLabel[candidate.role]}</span><span>Lv.{candidate.level}</span></div>
                  <h3>{candidate.name}</h3>
                  <p className="metrics">希望給与 {formatYen(candidate.salary)} / 月</p>
                  <p className="skills">{candidate.role === 'engineer' ? `Web ${candidate.skills.web} / モバイル ${candidate.skills.mobile} / インフラ ${candidate.skills.infrastructure}` : candidate.traits.join(' / ')}</p>
                  <p className="metrics">採用費・一時金 {formatYen(cost)}</p>
                  <button className="primary" type="button" disabled={!canHire} onClick={() => setGame((current) => hireCandidate(current, candidate.id))}>
                    {game.employees.length >= capacity ? '席が足りません' : game.cash < cost ? '資金不足' : '採用する'}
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
