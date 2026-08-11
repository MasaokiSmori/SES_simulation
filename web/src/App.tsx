import { useCallback, useEffect, useRef, useState } from 'react'
import { useModal } from './hooks/useModal'
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  deleteSave,
  listSlots,
  slotStatus,
  loadGame,
  saveGame,
  type SlotStatus,
} from './services/saveService'
import {
  acceptProject,
  advanceWeek,
  assignEmployee,
  createInitialState,
  createSeed,
  findEvent,
  resolveEvent,
  resolveEnding,
  findEnding,
  shareText,
  dismissEmployee,
  formatYen,
  combinedPolicyEffect,
  experienceForNextLevel,
  hireCandidate,
  isProjectActive,
  isAvailableForAssignment,
  isSalesActive,
  projectProgress,
  searchProjects,
  setProjectOvertime,
  setProjectPolicy,
  startTraining,
  trainingImprovesEmployee,
  unassignEmployee,
  teamModifier,
  requiresProjectManager,
  pmProgressModifier,
  missingPmModifier,
  PM_EFFECTS,
  availableTrainingPrograms,
  MAX_LEVEL,
  SATISFACTION_EFFECTS,
  WEEKLY_FATIGUE_RECOVERY,
  FATIGUE_PENALTY_FROM,
  SATISFACTION_WARNING,
  SKILL_KEYS,
  skillCeiling,
  SPECIALTY_TITLES,
  CAREER,
  availableSpecialties,
  promoteEmployee,
  specialistPremium,
  promotionCost,
  specialistCapacity,
  specialistCount,
  SEVERANCE_MONTHS,
  severancePay,
  TRAINING_PROGRAMS,
  candidateCount,
  companyLevelDefinition,
  monthlyFixedCost,
  COMPANY_DEBT,
  companyDebtInflow,
  companyDebtProgressModifier,
  refactoringPower,
  assignRefactoring,
  leaveRefactoring,
  LOAN,
  loanLimit,
  borrowableAmount,
  borrowMoney,
  repayLoan,
  monthlyLoanPayment,
  IPO,
  ipoStatus,
  goPublic,
  marketCap,
  fairMarketCap,
  moveOffice,
  officeCapacity,
  officeMoveStatus,
  reputationEffect,
  TRAIT_EFFECT_DESCRIPTIONS,
  type DevelopmentPolicy,
  type OvertimePolicy,
  type Project,
  type Skills,
  type GameState,
  type EventEffectType,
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

const signed = (value: number) => (value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString())

/** イベント効果をプレイヤー向けの言葉にする。ホワイトリストと1対1で対応させる。 */
const effectLabel: Record<EventEffectType, string> = {
  cash: '現金',
  deferredCash: '入金の先送り',
  reputation: '評判',
  companyDebt: '会社の技術的負債',
  projectProgress: '案件の進捗',
  projectQuality: '案件の品質',
  projectDebt: '案件の技術的負債',
  clientSatisfaction: '顧客満足',
  projectDeadline: '納期（週）',
  teamFatigue: '担当チームの疲労',
  teamSatisfaction: '担当チームの満足度',
  employeeFatigue: '本人の疲労',
  employeeSatisfaction: '本人の満足度',
  employeeSalary: '本人の月給',
  employeeExperience: '本人の経験値',
  allFatigue: '全社員の疲労',
  allSatisfaction: '全社員の満足度',
  allSalary: '全社員の月給',
  allExperience: '全社員の経験値',
}

const trainingLabel: Record<TrainingProgram, string> = {
  web: 'Web研修',
  mobile: 'モバイル研修',
  infrastructure: 'インフラ研修',
  security: 'セキュリティ研修',
  data: 'データ研修',
  negotiation: '商談研修',
  management: 'マネジメント研修',
  leadership: 'リーダー研修',
  vacation: '休暇を付与',
}

/** エンジニア以外はスキルが成果に使われないため、社員カードでも表示しない */
const showsSkills = (role: string) => role === 'engineer'

const skillLabel: Record<keyof Skills, string> = {
  web: 'Web',
  mobile: 'モバイル',
  infrastructure: 'インフラ',
  security: 'セキュリティ',
  data: 'データ',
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
    <div className="cash-chart">
      <div className="chart-labels"><span>直近{history.length}週</span><span>現在 {formatYen(history.at(-1) ?? 0)}</span></div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`直近${history.length}週の現金推移。現在 ${formatYen(history.at(-1) ?? 0)}、最高 ${formatYen(max)}、最低 ${formatYen(Math.min(...history))}`}>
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

function TutorialModal({ onClose }: { onClose: () => void }) {
  const ref = useModal(true, onClose)
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        ref={ref as React.RefObject<HTMLElement>}
        className="modal tutorial-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutorial-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-heading">
          <h2 id="tutorial-title">遊び方</h2>
          <button type="button" onClick={onClose}>閉じる</button>
        </div>
        <ol className="tutorial-steps">
          {TUTORIAL_STEPS.map((step) => (
            <li key={step.heading}>
              <strong>{step.heading}</strong>
              <span>{step.body}</span>
            </li>
          ))}
        </ol>
        <p className="modal-note">上部バー右下の「遊び方」からいつでも開けます。</p>
      </section>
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

/** はじめての人が最初に知るべきことだけを並べる。詳細は play.md に譲る。 */
const TUTORIAL_STEPS: { heading: string; body: string }[] = [
  {
    heading: '① 案件を受注する',
    body: '「案件候補」から案件を選んで受注します。着手金がすぐ入り、残りは納品したときに受け取ります。営業活動を押すと候補が入れ替わります。',
  },
  {
    heading: '② 技術者を配置する',
    body: '受注した案件のカードから技術者を配置します。推奨人数の少し上がいちばん効率的で、入れすぎると調整コストで落ちます。推奨4人以上の案件にはPMが要ります。',
  },
  {
    heading: '③ 方針を決めて週を進める',
    body: '案件ごとに開発方針と残業方針を選べます。基本は「標準・残業なし」。残業は納期に間に合わないときの一時的な手段です。続けると人が辞めます。',
  },
  {
    heading: '毎月やってくる支払い',
    body: '4週ごとに給与と家賃がまとめて引かれます。現金がマイナスになると倒産です。何もせず週を進めるだけだと、21週前後で必ず資金が尽きます。',
  },
  {
    heading: '3年後に評価されること',
    body: '利益だけではありません。納品数・評判・社員の満足度・退職者数・炎上の回数が総合スコアになります。稼いでも人が去れば高く評価されません。',
  },
]

/** 横スクロール帯を1画面分ずつ送る。マウスだけでは横スクロールできないため用意する。 */
const scrollBand = (element: HTMLElement | null, direction: 1 | -1) => {
  element?.scrollBy({ left: direction * Math.round(element.clientWidth * 0.8), behavior: 'smooth' })
}

function ScrollNav({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div className="scroll-nav">
      <button type="button" aria-label="左へスクロール" onClick={() => scrollBand(target.current, -1)}>←</button>
      <button type="button" aria-label="右へスクロール" onClick={() => scrollBand(target.current, 1)}>→</button>
    </div>
  )
}

/**
 * `initialGame` を渡すとタイトルを飛ばしてその状態から始まる。
 * テストからの盤面描画と、将来の「特定の局面を共有する」用途のための入口。
 */
function App({ initialGame }: { initialGame?: GameState } = {}) {
  const [game, setGame] = useState(() => initialGame ?? createInitialState(createSeed()))
  const [saveOpen, setSaveOpen] = useState(false)
  const [loanOpen, setLoanOpen] = useState(false)
  const [ipoOpen, setIpoOpen] = useState(false)
  const [loanAmount, setLoanAmount] = useState('')
  const [slots, setSlots] = useState<SlotStatus[]>([])
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [shareCopied, setShareCopied] = useState(false)
  // タイトルから入る。いきなり盤面が出るより、何のゲームか分かってから始められる
  const [screen, setScreen] = useState<'title' | 'playing'>(initialGame ? 'playing' : 'title')
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const closeSave = useCallback(() => setSaveOpen(false), [])
  const closeLoan = useCallback(() => setLoanOpen(false), [])
  const closeIpo = useCallback(() => setIpoOpen(false), [])
  const noop = useCallback(() => {}, [])
  const saveRef = useModal(saveOpen, closeSave)
  const loanRef = useModal(loanOpen, closeLoan)
  const ipoRef = useModal(ipoOpen, closeIpo)
  // イベントは回答するまで閉じられないので、Escape は無効にしてフォーカスだけ閉じ込める
  const eventRef = useModal(Boolean(game.pendingEvent), noop, { dismissible: false })
  /** 追加された要素まで帯を送る。押しても画面外に足されるだけだと反応が無いように見える */
  const revealLast = (target: React.RefObject<HTMLDivElement | null>) => {
    requestAnimationFrame(() => {
      const list = target.current
      list?.lastElementChild?.scrollIntoView({ behavior: 'smooth', inline: 'end', block: 'nearest' })
    })
  }
  const offersRef = useRef<HTMLDivElement>(null)
  const projectsRef = useRef<HTMLDivElement>(null)
  const employeesRef = useRef<HTMLDivElement>(null)
  const candidatesRef = useRef<HTMLDivElement>(null)
  const [titleMessage, setTitleMessage] = useState<string | null>(null)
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

  const copyShareText = () => {
    const text = shareText(game)
    // クリップボードが使えない環境では、選択してコピーできるようダイアログで出す
    if (!navigator.clipboard) {
      window.prompt('この内容をコピーしてください', text)
      return
    }
    navigator.clipboard.writeText(text).then(
      () => {
        setShareCopied(true)
        window.setTimeout(() => setShareCopied(false), 2000)
      },
      () => { window.prompt('この内容をコピーしてください', text) },
    )
  }

  const startNewGame = () => {
    const fresh = createInitialState(createSeed())
    lastAutosavedWeek.current = fresh.week
    setShareCopied(false)
    setGame(fresh)
    setScreen('playing')
    setTutorialOpen(true)
  }

  const continueGame = () => {
    const result = loadGame(AUTOSAVE_SLOT)
    if (!result.ok) {
      setTitleMessage(`再開できません：${result.reason}`)
      return
    }
    lastAutosavedWeek.current = result.state.week
    setShareCopied(false)
    setGame(result.state)
    setScreen('playing')
  }

  const resetGame = () => {
    if (window.confirm('新しい会社を開始しますか？ 現在の進行は失われます。')) {
      startNewGame()
    }
  }

  const assignableEmployees = game.employees.filter(isAvailableForAssignment)
  // 営業の稼働判定は会社全体で1つ（最後の営業活動からの経過週）
  const salesActive = isSalesActive(game)

  const renderCandidate = (candidate: GameState['candidates'][number]) => {
    const cost = candidate.joiningBonus + candidate.hiringFee
    const seatsLeft = game.employees.length < capacity
    const canHire = seatsLeft && game.cash >= cost
    return (
      <article className="candidate-card" key={candidate.id}>
        <div className="card-heading">
          <span className="pill">{roleLabel[candidate.role]}</span>
          <span>Lv.{candidate.level}</span>
        </div>
        <h3>{candidate.name}</h3>
        <p className="metrics">希望給与 {formatYen(candidate.salary)} / 月</p>
        <p className="skills">
          {showsSkills(candidate.role)
            ? SKILL_KEYS.map((skill) => `${skillLabel[skill]} ${candidate.skills[skill]}`).join(' / ')
            : candidate.traits.join(' / ')}
        </p>
        <p className="metrics">採用費・一時金 {formatYen(cost)}</p>
        <button
          className="primary"
          type="button"
          disabled={!canHire}
          onClick={() => {
            setGame((current) => hireCandidate(current, candidate.id))
            revealLast(employeesRef)
          }}
        >
          {!seatsLeft ? '席が足りません' : game.cash < cost ? '資金不足' : '採用する'}
        </button>
      </article>
    )
  }

  const renderProject = (project: Project, owned: boolean) => {
    const overdueWeeks = Math.max(0, -project.remainingWeeks)
    const requiredSkillsText = SKILL_KEYS.filter((skill) => project.requiredSkills[skill] > 0)
      .map((skill) => `${skillLabel[skill]} ${project.requiredSkills[skill]}`).join(' / ')
    const effect = combinedPolicyEffect(project.policy, project.overtime)
    // 配置の過不足は受注後こそ判断材料になるので、推奨人数と実効率を常に見せる
    const assignedEngineers = game.employees.filter((employee) => employee.assignedProjectId === project.id && employee.role === 'engineer').length
    const staffing = {
      engineers: assignedEngineers,
      pm: game.employees.filter((employee) => employee.assignedProjectId === project.id && employee.role === 'pm').length,
      efficiency: teamModifier(Math.max(assignedEngineers, 1), project.recommendedPeople)
        * pmProgressModifier(Math.max(0, ...game.employees.filter((e) => e.assignedProjectId === project.id && e.role === 'pm').map((e) => e.level)))
        * missingPmModifier(project, game.employees.filter((e) => e.assignedProjectId === project.id && e.role === 'pm').length),
      premium: specialistPremium(game.employees.filter((e) => e.assignedProjectId === project.id), project),
      pmTone: game.employees.some((e) => e.assignedProjectId === project.id && e.role === 'pm')
        ? 'staffing-ok'
        : requiresProjectManager(project) ? 'staffing-none' : 'muted',
      tone: assignedEngineers === 0 ? 'staffing-none'
        : assignedEngineers < project.recommendedPeople ? 'staffing-short'
          : assignedEngineers > project.recommendedPeople * 1.5 ? 'staffing-over' : 'staffing-ok',
    }
    return (
      <article className={`project-card${project.status === 'at_risk' ? ' at-risk' : ''}`} key={project.id}>
        <div className="card-heading">
          <span className="pill">{project.category}</span>
          {owned && <span className={`status ${project.status}`}>{statusLabel[project.status]}</span>}
        </div>
        <h3>{project.name}</h3>
        {owned ? (
          <>
            <div
              className="progress-track"
              role="progressbar"
              aria-valuenow={projectProgress(project)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${project.name} の進捗`}
            >
              <div className="progress-fill" style={{ width: `${projectProgress(project)}%` }} />
            </div>
            <p className="metrics">
              進捗 {projectProgress(project)}% ・ {overdueWeeks > 0 ? `納期 ${overdueWeeks}週超過` : `残り ${project.remainingWeeks}週`} ・ 品質 {Math.round(project.quality)} ・ 負債 {Math.round(project.technicalDebt)}
            </p>
            <p className="metrics">
              {formatYen(project.reward)} ・ 技術者 <strong className={staffing.tone}>{staffing.engineers}/{project.recommendedPeople}人</strong>
              {' ・ PM '}
              <strong className={staffing.pmTone}>
                {staffing.pm > 0 ? 'あり' : requiresProjectManager(project) ? '不在' : '任意'}
              </strong>
              {' ・ 効率 ×'}{staffing.efficiency.toFixed(2)}
              {staffing.premium > 0 && (
                <>{' ・ '}<strong className="staffing-ok">検収報酬 +{Math.round(staffing.premium * 100)}%</strong></>
              )}
            </p>
            {requiresProjectManager(project) && staffing.pm === 0 && (
              <p className="risk-note">
                推奨 {project.recommendedPeople}人規模の案件です。PMが不在のため統率が取れず、進捗が
                {' '}×{PM_EFFECTS.missingPmPenalty.toFixed(2)} に低下しています。
              </p>
            )}
            {project.status === 'at_risk' && (
              <p className="risk-note">
                納期を超過しています。毎週 {formatYen(Math.round(project.penalty * 0.15))} の追加費用が発生し、品質と顧客満足が下がり続けます。進捗100%まで人員を投入して決着させてください。
              </p>
            )}
            <details className="card-drawer policy-drawer">
              <summary>
                方針
                <span className="drawer-count">
                  {developmentPolicies.find((policy) => policy.key === project.policy)?.short}
                  {' / '}
                  {overtimePolicies.find((policy) => policy.key === project.overtime)?.short}
                </span>
              </summary>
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
            </details>
          </>
        ) : (
          <p className="metrics">{formatYen(project.reward)} ・ {project.deadlineWeeks}週 ・ 推奨 {project.recommendedPeople}人</p>
        )}
        {/*
          受注前は「受けるかどうか」の判断材料なのでカード表面に出す。
          受注後は「誰を入れるか」を決めるときにしか要らないため、配置の引き出しの中へ畳む。
          カード表面から2行（約40px）減り、帯が1画面に収まる。
        */}
        {!owned && <p className="skills">必要スキル：{requiredSkillsText}</p>}
        {owned ? (
          <details className="card-drawer">
            <summary>
              技術者を配置
              <span className="drawer-count">{assignableEmployees.length}人 待機</span>
            </summary>
            <div className="assignment-buttons">
            <p className="skills drawer-skills">必要スキル：{requiredSkillsText}</p>
            {assignableEmployees.map((employee) => (
              <button
                key={employee.id}
                type="button"
                title={`${roleLabel[employee.role]} ${employee.name}（Lv.${employee.level}）を「${project.name}」へ配置`}
                onClick={() => setGame((current) => assignEmployee(current, project.id, employee.id))}
              >
                <span className={`assign-role ${employee.specialty ? 'specialist' : employee.role}`}>
                  {employee.specialty ? SPECIALTY_TITLES[employee.specialty].replace('エンジニア', '') : roleLabel[employee.role]}
                </span>
                {employee.name}
                <span className="assign-level">Lv.{employee.level}</span>
              </button>
            ))}
            {assignableEmployees.length === 0 && <span className="muted">配置可能な技術者はいません</span>}
            </div>
          </details>
        ) : (
          <button
            className="primary"
            type="button"
            onClick={() => {
              setGame((current) => acceptProject(current, project.id))
              revealLast(projectsRef)
            }}
          >
            受注する（着手金 {formatYen(project.upfrontPayment)}）
          </button>
        )}
      </article>
    )
  }

  const profit = game.totalRevenue - game.totalExpense
  const averageSatisfaction = game.employees.length === 0
    ? 0
    : Math.round(game.employees.reduce((total, employee) => total + employee.satisfaction, 0) / game.employees.length)
  const nextFixedCost = monthlyFixedCost(game)
  const level = companyLevelDefinition(game.companyLevel)
  const capacity = officeCapacity(game.companyLevel)
  const move = officeMoveStatus(game)
  // 決着していれば、リザルトの中身をここで確定させる
  const ending = game.gameOverReason
    ? (() => {
      const resolved = resolveEnding(game)
      return { definition: findEnding(resolved.id), summary: resolved.summary }
    })()
    : null

  const pendingDefinition = game.pendingEvent ? findEvent(game.pendingEvent.eventId) : undefined
  const pendingEvent = pendingDefinition ? { definition: pendingDefinition } : null
  const salesPeople = game.employees.filter((employee) => employee.role === 'sales')
  const salesLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const reputation = reputationEffect(game.reputation)
  const activeProjects = game.projects.filter(isProjectActive)
  const { delivered: completedCount, failed: failedCount } = game.results

  // いま何をすべきかを状況から一言で出す。常時同じ文言だと初見の助けにならない
  const unstaffed = activeProjects.filter((project) =>
    !game.employees.some((employee) => employee.assignedProjectId === project.id && employee.role === 'engineer'))
  const debtInflow = companyDebtInflow(game.projects)
  const debtRepayment = refactoringPower(game.employees)
  const debtNet = debtInflow - debtRepayment
  const nextStepHint = game.pendingEvent
    ? 'できごとが発生しています。対応を選んでください。'
    : game.technicalDebt > COMPANY_DEBT.penaltyThreshold && debtNet > 0
      ? `技術的負債 ${Math.round(game.technicalDebt)} が全案件の進捗を ${Math.round((1 - companyDebtProgressModifier(game.technicalDebt)) * 100)}% 落としています。社員を「社内改善」へ回してください。`
      : activeProjects.length === 0
      ? '「案件候補」から案件を受注しましょう。着手金がすぐ入ります。'
      : unstaffed.length > 0
        ? `「${unstaffed[0].name}」に技術者が配置されていません。進捗しません。`
        : assignableEmployees.length > 0
          ? `待機中の技術者が ${assignableEmployees.length}人 います。配置するか、研修に出しましょう。`
          : '「次の週へ」で1週進めましょう。'


  if (screen === 'title') {
    const autosave = slotStatus(AUTOSAVE_SLOT)
    return (
      <main className="title-screen">
        <div className="title-card">
          <p className="eyebrow">ENGINEERING COMPANY SIMULATION</p>
          <h1>Dev Company</h1>
          <p className="title-lead">
            ソフトウェア受託開発会社の社長として、3年間（144週）会社を経営します。
            <br />
            案件を選び、人を配置し、納期・品質・疲労・資金繰りのバランスを取ってください。
          </p>

          {titleMessage && <p className="modal-message" role="status">{titleMessage}</p>}

          <div className="title-actions">
            <button type="button" className="primary" onClick={startNewGame}>新規ゲーム</button>
            <button
              type="button"
              disabled={autosave.kind !== 'ready'}
              title={autosave.kind === 'ready'
                ? `第 ${autosave.summary.week} 週から再開します`
                : 'オートセーブがありません'}
              onClick={continueGame}
            >
              {autosave.kind === 'ready' ? `続きから（第 ${autosave.summary.week} 週）` : '続きから'}
            </button>
            <button type="button" onClick={() => setTutorialOpen(true)}>遊び方</button>
          </div>

          <p className="title-note">データはこのブラウザにのみ保存されます。</p>
        </div>

        {tutorialOpen && <TutorialModal onClose={() => setTutorialOpen(false)} />}

      </main>
    )
  }

  return (
    <main className="app-shell">
      {/*
        盤面ではタイトルの大見出しを出さない。装飾に約90pxを使うと、
        4本の帯が1画面に収まらなくなる。会社名と週は stat-grid の先頭が担い、
        操作系は上部バーの下段へ寄せる。
      */}
      {/* 週送りはステータスと並べて上部に固定する。スクロールしても押せて、変化した数値がそのまま視界に入る */}
      <div className="turn-bar">
        <section className={`stat-grid${game.ipo ? ' listed' : ''}`} aria-label="会社ステータス">
          <div><span>第 {game.week} 週 ・ Lv.{game.companyLevel}</span><strong>{level.name}</strong></div>
          <div><span>現金</span><strong>{formatYen(game.cash)}</strong></div>
          <div className="stat-wrap"><span>売上 / 利益</span><strong>{formatYen(game.totalRevenue)} / {formatYen(profit)}</strong></div>
          <div><span>次回固定費</span><strong>{formatYen(nextFixedCost)}</strong></div>
          <div className="stat-wrap" title={`評判により、営業活動の案件候補 +${reputation.offerCountBonus}件、報酬 ×${reputation.rewardMultiplier.toFixed(2)}、採用候補スキル +${reputation.candidateSkillBonus} になります。\n\n`
            + `技術的負債：進行中案件から +${debtInflow.toFixed(1)}/週、社内改善で -${debtRepayment.toFixed(1)}/週（差引 ${debtNet >= 0 ? '+' : ''}${debtNet.toFixed(1)}）。\n`
            + `${COMPANY_DEBT.penaltyThreshold} を超えると全案件の進捗と品質が落ちます（現在 進捗 ×${companyDebtProgressModifier(game.technicalDebt).toFixed(2)}）。`}>
            <span>評判 / 技術的負債</span>
            <strong>
              {/* 「20 / 0」が途中で折り返さないよう、数値の組は分割させない */}
              <span className="stat-pair">
                {game.reputation} / <span className={game.technicalDebt > COMPANY_DEBT.penaltyThreshold ? 'metric-warn' : undefined}>{Math.round(game.technicalDebt)}</span>
              </span>
              {debtNet !== 0 && <span className="debt-rate">{debtNet > 0 ? '▲' : '▼'}{Math.abs(debtNet).toFixed(1)}</span>}
            </strong>
          </div>
          <div><span>社員満足</span><strong>{averageSatisfaction}</strong></div>
          {game.ipo && (
            <div
              className="stat-wrap"
              title={`公開価格 ${formatYen(game.ipo.offerPrice)}・最高値 ${formatYen(game.ipo.peakPrice)}\n`
                + `時価総額 ${formatYen(marketCap(game))}（発行済 ${game.ipo.shares.toLocaleString()}株）\n`
                + `公開価格の${Math.round(IPO.delistingRatio * 100)}%を割り込むと上場廃止です`}
            >
              <span>株価 / 公開価格比</span>
              <strong className={game.ipo.sharePrice >= game.ipo.offerPrice ? 'stock-up' : 'stock-down'}>
                {formatYen(game.ipo.sharePrice)} / {(game.ipo.sharePrice / game.ipo.offerPrice).toFixed(2)}倍
              </strong>
            </div>
          )}
        </section>
        <div className="office-compact">
          <span className="office-seats">席 {game.employees.length}/{capacity}</span>
          <span className="muted">家賃 {formatYen(level.rentPerMonth)}/月</span>
          {move.next && move.blockers.length > 0 && (
            <span className="office-blockers" title={move.blockers.join(' / ')}>未達：{move.blockers[0]}</span>
          )}
          {move.next ? (
            <button
              type="button"
              className={move.blockers.length === 0 ? 'primary' : undefined}
              disabled={move.blockers.length > 0}
              title={move.blockers.length > 0
                ? `${move.next.name}へ移転する条件が未達です：${move.blockers.join(' / ')}`
                : `${move.next.name}へ移転（席 ${move.next.officeCapacity}人・家賃 ${formatYen(move.next.rentPerMonth)}/月）`}
              onClick={() => {
                if (window.confirm(`${formatYen(move.next!.movingCost)} を支払って「${move.next!.name}」へ移転しますか？ 家賃は月 ${formatYen(move.next!.rentPerMonth)} に上がります。`)) {
                  setGame(moveOffice)
                }
              }}
            >
              引っ越し {formatYen(move.next.movingCost)}
            </button>
          ) : (
            <span className="muted">最大規模</span>
          )}
        </div>

        <button
          className="advance-button"
          type="button"
          disabled={Boolean(game.gameOverReason) || Boolean(game.pendingEvent)}
          title={game.pendingEvent ? 'できごとへの対応を選んでください' : undefined}
          onClick={() => setGame(advanceWeek)}
        >
          次の週へ <span>→</span>
        </button>
        {/* 下段。左に案内、右に画面全体の操作を置き、1行で使い切る */}
        <div className="turn-foot">
          {!game.gameOverReason
            ? <p className="turn-hint" aria-label="次にやること"><strong>次にやること</strong>{nextStepHint}</p>
            : <span className="turn-hint-spacer" />}
          <div className="header-actions">
            {game.receivables.length > 0 && (
              <span
                className="receivable-badge"
                title={game.receivables
                  .map((receivable) => `第${receivable.dueWeek}週：${formatYen(receivable.amount)}（${receivable.label}）`)
                  .join('\n')}
              >
                入金待ち {formatYen(game.receivables.reduce((total, receivable) => total + receivable.amount, 0))}
                <span className="muted">第{Math.min(...game.receivables.map((receivable) => receivable.dueWeek))}週</span>
              </span>
            )}
            {game.loan.principal > 0 && (
              <span
                className="debt-badge"
                title={`次の月末に ${formatYen(monthlyLoanPayment(game.loan).total)}（利息 ${formatYen(monthlyLoanPayment(game.loan).interest)}）を返済します`}
              >
                残債 {formatYen(game.loan.principal)}
              </span>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => { setLoanAmount(''); setLoanOpen(true) }}
            >
              融資
            </button>
            <button
              type="button"
              className={game.ipo === null && ipoStatus(game).blockers.length === 0 ? 'primary' : 'secondary'}
              onClick={() => setIpoOpen(true)}
            >
              {game.ipo === null ? '上場' : '株価'}
            </button>
            <button type="button" className="secondary" onClick={() => setTutorialOpen(true)}>遊び方</button>
            <button type="button" className="secondary" onClick={resetGame}>新規ゲーム</button>
            <button type="button" className="primary" onClick={openSaveDialog}>保存 / 再開</button>
          </div>
        </div>
      </div>

      {ending && (
        <section className={`result ${ending.definition.tone}`} role={ending.definition.tone === 'good' ? 'status' : 'alert'}>
          <div className="result-heading">
            <span className="result-eyebrow">{game.gameOverReason}</span>
            <h2>{ending.definition.title}</h2>
            <p className="result-description">{ending.definition.description}</p>
          </div>

          <dl className="result-grid">
            {([
              ['プレイ期間', `${ending.summary.weeks} 週`],
              ['最終現金', formatYen(ending.summary.cash)],
              ['累計売上', formatYen(ending.summary.totalRevenue)],
              ['累計利益', formatYen(ending.summary.totalProfit)],
              ['営業利益率', `${Math.round(ending.summary.profitRate * 100)}%`],
              ['会社レベル', `${level.name}（Lv.${ending.summary.companyLevel}）`],
              ['最大社員数', `${ending.summary.peakEmployees} 人`],
              ['最終社員数', `${ending.summary.employees} 人`],
              ['納品案件', `${ending.summary.delivered} 件`],
              ['失敗案件', `${ending.summary.failed} 件`],
              ['炎上（納期超過）', `${ending.summary.overdueWeeks} 週`],
              ['退職者', `${ending.summary.resignations} 人`],
              ['残業させた週', `${ending.summary.overtimeWeeks} 週`],
              ['平均社員満足度', `${ending.summary.averageSatisfaction}`],
              ['評判', `${ending.summary.reputation}`],
              ['技術的負債', `${ending.summary.technicalDebt}`],
              ['専門職', `${ending.summary.specialists} 人`],
              ...(ending.summary.marketCap > 0
                ? [
                  ['時価総額', formatYen(ending.summary.marketCap)] as [string, string],
                  ['株価（公開価格比）', `${(ending.summary.priceGrowth).toFixed(2)} 倍`] as [string, string],
                ]
                : []),
            ] as [string, string][]).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <div className="result-score">
            <span>総合スコア</span>
            <strong>{ending.summary.score.toLocaleString()}</strong>
          </div>

          <div className="result-actions">
            <button type="button" onClick={copyShareText}>{shareCopied ? 'コピーしました' : '結果をコピー'}</button>
            <button type="button" className="primary" onClick={resetGame}>もう一度はじめる</button>
          </div>
        </section>
      )}

      {tutorialOpen && <TutorialModal onClose={() => setTutorialOpen(false)} />}

      {pendingEvent && (
        <div className="modal-backdrop" role="presentation">
          <section
            ref={eventRef as React.RefObject<HTMLElement>}
            className="modal event-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-title"
            tabIndex={-1}
          >
            <div className="modal-heading">
              <h2 id="event-title">{pendingEvent.definition.title}</h2>
              <span className="pill">{pendingEvent.definition.category}</span>
            </div>
            <p className="event-text">{game.pendingEvent!.text}</p>
            <ul className="event-choices">
              {pendingEvent.definition.choices.map((choice, index) => (
                <li key={choice.label}>
                  <button type="button" onClick={() => setGame((current) => resolveEvent(current, index))}>
                    <strong>{choice.label}</strong>
                    <span className="event-detail">{choice.detail}</span>
                    <span className="event-effects">
                      {choice.effects.length === 0
                        ? '影響なし'
                        : choice.effects.map((effect) => `${effectLabel[effect.type]} ${signed(effect.value)}`).join(' ・ ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="modal-note">対応を選ぶまで週を進められません。</p>
          </section>
        </div>
      )}


      {ipoOpen && (() => {
        const status = ipoStatus(game)
        const listed = game.ipo
        return (
          <div className="modal-backdrop" role="presentation" onClick={closeIpo}>
            <section
              ref={ipoRef as React.RefObject<HTMLElement>}
              className="modal ipo-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="ipo-dialog-title"
              tabIndex={-1}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="modal-heading">
                <h2 id="ipo-dialog-title">{listed ? '株式市場' : '株式公開（IPO）'}</h2>
                <button type="button" onClick={closeIpo}>閉じる</button>
              </div>

              {listed ? (
                <>
                  <dl className="loan-figures">
                    <div>
                      <dt>株価</dt>
                      <dd className={listed.sharePrice >= listed.offerPrice ? 'stock-up' : 'stock-down'}>
                        {formatYen(listed.sharePrice)}
                        <span className="muted">公開価格 {formatYen(listed.offerPrice)} の {(listed.sharePrice / listed.offerPrice).toFixed(2)}倍</span>
                      </dd>
                    </div>
                    <div><dt>時価総額</dt><dd>{formatYen(marketCap(game))}<span className="muted">発行済 {listed.shares.toLocaleString()}株</span></dd></div>
                    <div><dt>理論時価総額</dt><dd>{formatYen(Math.round(fairMarketCap(game)))}<span className="muted">株価はここへ引き寄せられます</span></dd></div>
                    <div><dt>最高株価</dt><dd>{formatYen(listed.peakPrice)}</dd></div>
                    <div><dt>調達額</dt><dd>{formatYen(listed.raised)}<span className="muted">第{listed.listedWeek}週に上場</span></dd></div>
                  </dl>
                  <p className="modal-note">
                    株価は毎週動きます。上がる確率は<strong>理論時価総額との乖離</strong>と、
                    その週の<strong>失敗案件・退職者・納期超過</strong>で決まります。
                    利益・評判・社員満足を保てば理論値が上がり、株価もついてきます。
                    <br />
                    公開価格の <strong>{Math.round(IPO.delistingRatio * 100)}%</strong> を割り込むと上場廃止です
                    （下限 {formatYen(Math.round(listed.offerPrice * IPO.delistingRatio))}）。
                  </p>
                </>
              ) : (
                <>
                  <dl className="loan-figures">
                    <div><dt>理論時価総額</dt><dd>{formatYen(Math.round(fairMarketCap(game)))}</dd></div>
                    <div>
                      <dt>調達できる額</dt>
                      <dd>{formatYen(status.raise)}<span className="muted">新株発行 {Math.round(IPO.raiseRatio * 100)}%</span></dd>
                    </div>
                  </dl>

                  {status.blockers.length > 0 ? (
                    <p className="modal-message">
                      <strong>未達の条件</strong>
                      <br />
                      {status.blockers.join(' / ')}
                    </p>
                  ) : (
                    <p className="modal-message">条件を満たしています。上場できます。</p>
                  )}

                  <div className="loan-actions">
                    <button
                      type="button"
                      className="primary"
                      disabled={status.blockers.length > 0}
                      onClick={() => {
                        if (window.confirm(`株式を公開します。${formatYen(status.raise)} を調達しますが、株式数が${Math.round(IPO.raiseRatio * 100)}%増え、以後は株価が毎週動きます。取り消せません。`)) {
                          setGame(goPublic)
                          setIpoOpen(false)
                        }
                      }}
                    >
                      上場する
                    </button>
                  </div>

                  <p className="modal-note">
                    条件：会社レベル{IPO.requiredCompanyLevel} ・ 評判{IPO.requiredReputation}以上 ・
                    累計売上 {formatYen(IPO.requiredTotalRevenue)}以上 ・
                    失敗案件が納品数の{Math.round(IPO.maxFailureRate * 100)}%以下 ・
                    借入残債が月次固定費{IPO.maxDebtMonths}か月分以内。
                    <br />
                    上場は<strong>到達点ではありません</strong>。株価は毎週動き、公開価格の
                    {Math.round(IPO.delistingRatio * 100)}%を割り込むと上場廃止になります。
                    時価総額と株価の伸びは最終評価に加算されます。
                  </p>
                </>
              )}
            </section>
          </div>
        )
      })()}

      {loanOpen && (() => {
        const limit = loanLimit(game)
        const available = borrowableAmount(game)
        const payment = monthlyLoanPayment(game.loan)
        const parsed = Math.floor(Number(loanAmount.replace(/[^0-9]/g, '')))
        const amount = Number.isFinite(parsed) && parsed > 0 ? parsed : 0
        const canBorrow = amount > 0 && amount <= available
        const canRepay = amount > 0 && game.loan.principal > 0 && game.cash > 0
        return (
          <div className="modal-backdrop" role="presentation" onClick={closeLoan}>
            <section
              ref={loanRef as React.RefObject<HTMLElement>}
              className="modal loan-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="loan-dialog-title"
              tabIndex={-1}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="modal-heading">
                <h2 id="loan-dialog-title">銀行融資</h2>
                <button type="button" onClick={closeLoan}>閉じる</button>
              </div>

              {limit === 0 && (
                <p className="modal-message">
                  会社レベル {LOAN.requiredCompanyLevel} 以上でないと融資を受けられません（現在 Lv.{game.companyLevel}）。
                  実績を作り、オフィスを移転してください。
                </p>
              )}

              <dl className="loan-figures">
                <div><dt>借入残債</dt><dd>{formatYen(game.loan.principal)}</dd></div>
                <div><dt>あと借りられる額</dt><dd>{formatYen(available)}</dd></div>
                <div><dt>借入上限</dt><dd>{formatYen(limit)}<span className="muted">（月次固定費 ×{LOAN.limitMultiplier}）</span></dd></div>
                <div>
                  <dt>次の月末の返済</dt>
                  <dd>
                    {formatYen(payment.total)}
                    {payment.total > 0 && <span className="muted">（利息 {formatYen(payment.interest)}＋元本 {formatYen(payment.principal)}）</span>}
                  </dd>
                </div>
              </dl>

              <label className="loan-input">
                <span>金額</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={loanAmount}
                  placeholder="例：3000000"
                  onChange={(event) => setLoanAmount(event.target.value)}
                />
              </label>

              <div className="loan-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={!canBorrow}
                  title={available === 0 ? '借入枠がありません' : `${formatYen(available)} まで借りられます`}
                  onClick={() => { setGame((current) => borrowMoney(current, amount)); setLoanAmount('') }}
                >
                  借りる
                </button>
                <button
                  type="button"
                  disabled={available === 0}
                  onClick={() => setLoanAmount(String(available))}
                >
                  上限まで
                </button>
                <button
                  type="button"
                  disabled={!canRepay}
                  title={game.loan.principal === 0 ? '返済する借入がありません' : '入力した額を繰上返済します'}
                  onClick={() => { setGame((current) => repayLoan(current, amount)); setLoanAmount('') }}
                >
                  返済する
                </button>
                <button
                  type="button"
                  disabled={game.loan.principal === 0}
                  onClick={() => setLoanAmount(String(Math.min(game.loan.principal, Math.max(0, game.cash))))}
                >
                  返せるだけ
                </button>
              </div>

              <p className="modal-note">
                月末に「元本の1/12＋利息（月{(LOAN.monthlyInterestRate * 100).toFixed(0)}%）」が固定費と一緒に引かれます。
                払えなければ倒産します。繰上返済はいつでも、好きな額をどうぞ。
                <br />
                残債があるうちは<strong>引っ越しと昇格ができません</strong>。
                {game.loan.totalBorrowed > 0 && (
                  <>
                    <br />
                    累計 {formatYen(game.loan.totalBorrowed)} を借り、利息を {formatYen(game.loan.totalInterest)} 払っています。
                  </>
                )}
              </p>
            </section>
          </div>
        )
      })()}

      {saveOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setSaveOpen(false)}>
          <section
            ref={saveRef as React.RefObject<HTMLElement>}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-dialog-title"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <h2 id="save-dialog-title">保存 / 再開</h2>
              <button type="button" onClick={closeSave}>閉じる</button>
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




      <div className={`game-grid${game.gameOverReason ? ' board-locked' : ''}`} inert={game.gameOverReason ? true : undefined}>
        <section className="column">
          <div className="section-heading">
            <div className="section-actions">
              <h2>案件候補</h2>
              <button
                className="small-action"
                type="button"
                title="営業人数とレベルが、案件数と契約条件を改善します"
                disabled={game.lastSalesWeek === game.week || Boolean(game.gameOverReason)}
                onClick={() => setGame(searchProjects)}
              >
                営業活動
              </button>
            </div>
            <div className="section-actions">
              <span title={`評判補正：案件候補 +${reputation.offerCountBonus}件、報酬 ×${reputation.rewardMultiplier.toFixed(2)}`}>
                {game.offers.length}件 ・ 営業 {salesPeople.length}人 / Lv.{salesLevel}
              </span>
              <ScrollNav target={offersRef} />
            </div>
          </div>
          <div className="card-list" ref={offersRef} tabIndex={0} role="group" aria-label="案件候補（横スクロール）">
            {game.offers.length === 0
              ? <p className="empty">候補がありません。「営業活動」で探しましょう。</p>
              : game.offers.map((project) => renderProject(project, false))}
          </div>
        </section>

        <section className="column">
          <div className="section-heading">
            <h2>進行中案件</h2>
            <div className="section-actions">
              <span>{activeProjects.length}件 ・ 納品 {completedCount} ・ 失敗 {failedCount}</span>
              <ScrollNav target={projectsRef} />
            </div>
          </div>
          <div className="card-list" ref={projectsRef} tabIndex={0} role="group" aria-label="進行中案件（横スクロール）">
            {activeProjects.length === 0 ? <p className="empty">進行中の案件はありません。</p> : activeProjects.map((project) => renderProject(project, true))}
          </div>
        </section>

        <section className="column employees-column">
          <div className="section-heading">
            <h2>社員</h2>
            <div className="section-actions">
              <span>{game.employees.length}/{capacity}人</span>
              <ScrollNav target={employeesRef} />
            </div>
          </div>
          <div className="employee-list" ref={employeesRef} tabIndex={0} role="group" aria-label="社員（横スクロール）">
            {game.employees.map((employee) => {
              const maxed = employee.level >= MAX_LEVEL
              const nextLevelAt = experienceForNextLevel(employee.level)
              const assignedProject = employee.assignedProjectId
                ? game.projects.find((project) => project.id === employee.assignedProjectId)
                : undefined
              const canTrain = !employee.training && !employee.assignedProjectId
              const promotable = availableSpecialties(employee)
              // 退職兆候（spec 5.5）。満足度が低いか疲労が高い社員をプレイヤーへ予告する
              const atRiskOfLeaving = employee.satisfaction < SATISFACTION_WARNING || employee.fatigue > 80
              // 配置できるのに遊んでいる社員は、給与だけ出ていく。帯を横に流し読みしても拾えるようにする
              const idle = isAvailableForAssignment(employee)
              return (
                <article className={`employee-card${idle ? ' idle' : ''}`} key={employee.id}>
                  <div className={`avatar ${employee.role}`}>{employee.name.slice(0, 1)}</div>
                  <div className="employee-body">
                    <h3>{employee.name}</h3>
                    <p title={employee.traits.map((trait) => `${trait}：${TRAIT_EFFECT_DESCRIPTIONS[trait] ?? '効果なし'}`).join('\n')}>
                      {employee.specialty ? SPECIALTY_TITLES[employee.specialty] : roleLabel[employee.role]} Lv.{employee.level} ・ {employee.traits.join(' / ')}
                    </p>
                    {showsSkills(employee.role) && (
                      <p className="skills">{SKILL_KEYS.map((skill) => `${skillLabel[skill]} ${Math.round(employee.skills[skill])}`).join(' / ')}</p>
                    )}
                    <div
                      className="experience-track"
                      role="progressbar"
                      aria-valuenow={maxed ? nextLevelAt : Math.round(employee.experience)}
                      aria-valuemin={0}
                      aria-valuemax={nextLevelAt}
                      aria-label={`${employee.name} の経験値`}
                    >
                      <div className="experience-fill" style={{ width: `${maxed ? 100 : (employee.experience / nextLevelAt) * 100}%` }} />
                    </div>
                    <p className="metrics">
                      {maxed ? '経験値 上限' : `経験値 ${Math.round(employee.experience)}/${nextLevelAt}`} ・{' '}
                      <span
                        className={employee.fatigue > FATIGUE_PENALTY_FROM ? 'metric-warn' : undefined}
                        title={`疲労 ${Math.round(employee.fatigue)}。${FATIGUE_PENALTY_FROM}を超えると進捗が落ちます（100で ×0.70）。`
                          + `\n待機中・研修中・休暇中は毎週 -${WEEKLY_FATIGUE_RECOVERY}、残業なしで稼働中も回復します。`
                          + `\n「休暇を付与」なら1週で -${WEEKLY_FATIGUE_RECOVERY + TRAINING_PROGRAMS.vacation.fatigueRelief}。`}
                      >
                        疲労 {Math.round(employee.fatigue)}
                      </span> ・ 満足 {Math.round(employee.satisfaction)} ・{' '}
                      {employee.training
                        ? `研修中（残り${employee.training.remainingWeeks}週）`
                        : employee.assignedProjectId
                          ? '案件に参画中'
                          : employee.internalWork === 'refactoring'
                            ? <span className="refactor-badge">社内改善中</span>
                          // 営業は案件へ配置できないので「待機中」は実態と違う。営業活動が続いているかを出す
                          : employee.role === 'sales'
                            ? salesActive
                              ? <span className="active-badge" title={`営業活動から${game.week - game.lastSalesWeek}週。${SATISFACTION_EFFECTS.idleWeeksBeforePenalty}週を超えると満足度が下がり始めます`}>営業活動中</span>
                              : <span className="stale-badge" title={`最後の営業活動から${game.week - game.lastSalesWeek}週が経ち、満足度が下がり続けています。営業活動を実施してください`}>商談が途切れています</span>
                            // 枠の色だけに意味を持たせない。色が見えなくても文字で分かるようにする
                            : <span className="idle-badge">待機中</span>}
                    </p>
                    {employee.assignedProjectId && (
                      <p className="assignment-note">
                        <span className="assignment-badge" title="案件に参画中は研修・休暇・社内改善を受けられません。先に解除してください">参画中</span>
                        <span className="assignment-target" title={assignedProject ? assignedProject.name : '案件'}>
                          {assignedProject ? assignedProject.name : '案件'}
                        </span>
                        <button
                          type="button"
                          className="unassign-button"
                          title="待機に戻します。研修を受けさせる場合は先に解除してください"
                          onClick={() => setGame((current) => unassignEmployee(current, employee.id))}
                        >
                          解除
                        </button>
                      </p>
                    )}
                    {employee.internalWork === 'refactoring' && (
                      <p className="assignment-note">
                        <span className="refactor-badge">社内改善</span>
                        <span className="assignment-target">負債 -{(employee.level * COMPANY_DEBT.reductionPerLevel).toFixed(1)}/週</span>
                        <button
                          type="button"
                          className="unassign-button"
                          title="待機に戻します。案件へ配置するには先に外してください"
                          onClick={() => setGame((current) => leaveRefactoring(current, employee.id))}
                        >
                          解除
                        </button>
                      </p>
                    )}

                    {atRiskOfLeaving && (
                      <p className="quit-warning">
                        退職の兆候があります（満足 {Math.round(employee.satisfaction)}・疲労 {Math.round(employee.fatigue)}）。
                        残業を止めるか、研修や案件配置で報いてください。
                      </p>
                    )}
                    {promotable.length > 0 && (
                      <div className="promotion">
                        <p className="promotion-note">
                          キャリアアップ可能です。専門は一度決めると変更できません。
                          <br />
                          一時費用 {formatYen(promotionCost(employee))}（月給{CAREER.promotionCostMonths}か月分）・
                          月給 {formatYen(employee.salary)} → {formatYen(Math.round(employee.salary * (1 + CAREER.salaryRaise) / 10_000) * 10_000)}・
                          専門職の枠 {specialistCount(game)}/{specialistCapacity(game.companyLevel)}人
                        </p>
                        <div className="promotion-buttons">
                          {promotable.map((specialty) => (
                            <button
                              key={specialty}
                              type="button"
                              className="primary"
                              title={`${SPECIALTY_TITLES[specialty]}になる：${skillLabel[specialty]} +${CAREER.skillBonus}（上限 ${CAREER.specialtySkillCap}）／月給 +${Math.round(CAREER.salaryRaise * 100)}%／${skillLabel[specialty]}を要求する案件で検収報酬 +${Math.round(CAREER.rewardPremium * 100)}%`}
                              disabled={game.cash < promotionCost(employee) || specialistCount(game) >= specialistCapacity(game.companyLevel)}
                              onClick={() => {
                                if (window.confirm(`${employee.name} を${SPECIALTY_TITLES[specialty]}にしますか？ 一時費用 ${formatYen(promotionCost(employee))} を支払います。この選択は取り消せません。`)) {
                                  setGame((current) => promoteEmployee(current, employee.id, specialty))
                                }
                              }}
                            >
                              {SPECIALTY_TITLES[specialty]}になる
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {canTrain && (
                      <details className="card-drawer">
                        <summary>育成<span className="drawer-count">研修・休暇 / {availableTrainingPrograms(employee.role).length}種</span></summary>
                      <div className="training-buttons">
                        {availableTrainingPrograms(employee.role).map((key) => {
                          const label = trainingLabel[key]
                          const definition = TRAINING_PROGRAMS[key]
                          const affordable = game.cash >= definition.cost
                          const improves = trainingImprovesEmployee(employee, key)
                          // 何度でも受けられるので、今回どこまで伸びるかをボタンに出す
                          const totalRelief = WEEKLY_FATIGUE_RECOVERY + definition.fatigueRelief
                          const gain = definition.fatigueRelief > 0
                            ? `疲労 ${Math.round(employee.fatigue)}→${Math.max(0, Math.round(employee.fatigue) - totalRelief)}`
                            : definition.skill
                              // 上限を100で決め打ちすると、専門職（上限115）が「111→100」と
                              // 下がるように見える。実際の伸びは skillCeiling が決める
                              ? `${Math.round(employee.skills[definition.skill])}→${Math.min(skillCeiling(employee, definition.skill), Math.round(employee.skills[definition.skill]) + definition.skillGain)}`
                              : `経験+${definition.experienceGain}`
                          const reason = !improves
                            ? (definition.fatigueRelief > 0
                              ? '疲労がないため休暇は不要です'
                              : definition.skill ? 'このスキルは上限に達しています' : 'レベルが上限に達しています')
                            : !affordable ? '資金が足りません'
                              : `${formatYen(definition.cost)} / ${definition.weeks}週。期間中は案件へ配置できません`
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={!affordable || !improves}
                              title={`${label}：${reason}`}
                              onClick={() => setGame((current) => startTraining(current, employee.id, key))}
                            >
                              {label} <span className="training-gain">{gain}</span>
                            </button>
                          )
                        })}
                      </div>
                      {/* 社内改善は研修ではないが、待機中の社員に対する選択肢として同じ引き出しに置く */}
                      {employee.role !== 'sales' && (
                        <button
                          className="refactor-button"
                          type="button"
                          title={`全社の技術的負債を毎週 -${(employee.level * COMPANY_DEBT.reductionPerLevel).toFixed(1)} します。期間中は案件へ配置できません`}
                          onClick={() => setGame((current) => assignRefactoring(current, employee.id))}
                        >
                          社内改善へ <span className="training-gain">負債 -{(employee.level * COMPANY_DEBT.reductionPerLevel).toFixed(1)}/週</span>
                        </button>
                      )}
                      </details>
                    )}
                    <button
                      className="dismiss-button"
                      type="button"
                      disabled={game.cash < severancePay(employee)}
                      title={game.cash < severancePay(employee)
                        ? `退職金 ${formatYen(severancePay(employee))} を支払えません`
                        : `退職金 ${formatYen(severancePay(employee))}（給与${SEVERANCE_MONTHS}か月分）が発生します`}
                      onClick={() => {
                        if (window.confirm(`${employee.name} を解雇しますか？ 退職金 ${formatYen(severancePay(employee))} を支払います。`)) {
                          setGame((current) => dismissEmployee(current, employee.id))
                        }
                      }}
                    >解雇（退職金 {formatYen(severancePay(employee))}）</button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        {/* 採用候補は社員の隣。全幅で4本目の帯にすると1画面に収まらなくなる */}
        <section className="column candidates-column">
          <div className="section-heading">
            <h2>採用候補</h2>
            <div className="section-actions">
              <span title={`Lv.${game.companyLevel} は毎月 ${candidateCount(game.companyLevel)}人。候補は月末に入れ替わります`}>
                {game.candidates.length}人 ・ 席 {game.employees.length}/{capacity}
              </span>
              <ScrollNav target={candidatesRef} />
            </div>
          </div>
          <div className="card-list" ref={candidatesRef} tabIndex={0} role="group" aria-label="採用候補（横スクロール）">
            {game.candidates.length === 0
              ? <p className="empty">今月の候補者はいません。</p>
              : game.candidates.map(renderCandidate)}
          </div>
        </section>

        <details className="log-panel">
          <summary>
            <span>経営ログ</span>
            <span className="log-latest">{game.logs[0] ?? '—'}</span>
          </summary>
          <div className="log-body">
            <CashChart history={game.cashHistory} />
            <ol>
              {game.logs.map((log, index) => <li key={`${log}-${index}`}>{log}</li>)}
            </ol>
          </div>
        </details>
      </div>
    </main>
  )
}

export default App
