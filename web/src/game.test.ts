import { describe, expect, it } from 'vitest'
import {
  COMPANY_DEBT,
  SKILL_KEYS,
  isAvailableForAssignment,
  companyDebtInflow,
  companyDebtProgressModifier,
  companyDebtQualityPenalty,
  refactoringPower,
  assignRefactoring,
  leaveRefactoring,
  IPO,
  nextSharePrice,
  ipoStatus,
  goPublic,
  fairMarketCap,
  candidateCount,
  DEFERRED_CASH_WEEKS,
  LOAN,
  loanLimit,
  borrowableAmount,
  borrowMoney,
  repayLoan,
  monthlyLoanPayment,
  monthlyFixedCost,
  WEEKLY_FATIGUE_RECOVERY,
  acceptProject,
  advanceWeek,
  assignEmployee,
  combinedPolicyEffect,
  createInitialState,
  dismissEmployee,
  experienceForNextLevel,
  fatigueModifier,
  hireCandidate,
  availableTemplates,
  companyLevelDefinition,
  isProjectActive,
  ON_THE_JOB_SKILL_CAP_OVER_REQUIREMENT,
  FIRST_QUIT_WEEK,
  REPUTATION_MONTHLY_DECAY,
  SATISFACTION_EFFECTS,
  quitChance,
  resolveEvent,
  gameEvents,
  findEvent,
  EVENT_EFFECT_TYPES,
  EVENT_HISTORY_COOLDOWN,
  resolveEnding,
  endingSummary,
  shareText,
  isGameOver,
  CAREER,
  availableSpecialties,
  promoteEmployee,
  specialistPremium,
  skillCeiling,
  promotionCost,
  specialistCapacity,
  specialistCount,
  requiresProjectManager,
  pmProgressModifier,
  missingPmModifier,
  PM_EFFECTS,
  trainingImprovesEmployee,
  unassignEmployee,
  availableTrainingPrograms,
  EXPERIENCE_PER_SALES_ACTIVITY,
  CASH_HISTORY_WEEKS,
  SEVERANCE_MONTHS,
  severancePay,
  moveOffice,
  officeCapacity,
  officeMoveStatus,
  rentPerMonth,
  reputationEffect,
  startTraining,
  teamModifier,
  teamQualityBonus,
  MAX_LEVEL,
  TRAINING_PROGRAMS,
  searchProjects,
  setProjectOvertime,
  setProjectPolicy,
  type DevelopmentPolicy,
  type GameState,
  type OvertimePolicy,
} from './game'

/** 案件を1件受注し、エンジニア全員を配置した状態を作る */
const staffedGame = (): GameState => {
  let state = acceptProject(createInitialState(), 'offer-2')
  for (const employee of state.employees.filter((person) => person.role === 'engineer')) {
    state = assignEmployee(state, state.projects[0].id, employee.id)
  }
  return state
}

/** 週を進める。イベントが出たら最初の選択肢で応答する（シミュレーション用） */
const step = (state: GameState): GameState => {
  const advanced = advanceWeek(state)
  return advanced.pendingEvent ? resolveEvent(advanced, 0) : advanced
}

/**
 * 指定の方針で3年間プレイし切るシミュレーション。
 * 常に1件へ全戦力を集中し、単価の高い案件を選ぶ「素直な良手」を再現する。
 */
const playThreeYears = (policy: DevelopmentPolicy, overtime: OvertimePolicy): GameState => {
  let state = createInitialState()
  let guard = 0
  while (!state.gameOverReason && guard++ < 200) {
    if (state.projects.filter(isProjectActive).length === 0) {
      state = searchProjects(state)
      const best = [...state.offers].sort((a, b) => b.reward / b.requiredWork - a.reward / a.requiredWork)[0]
      if (best) state = acceptProject(state, best.id)
    }
    const current = state.projects.find(isProjectActive)
    if (current) {
      state = setProjectPolicy(state, current.id, policy)
      state = setProjectOvertime(state, current.id, overtime)
      for (const person of state.employees.filter((employee) => !employee.assignedProjectId && employee.role !== 'sales')) {
        state = assignEmployee(state, current.id, person.id)
      }
    }
    state = step(state)
  }
  return state
}

describe('会社経営のコアループ', () => {
  it('創業時は10人の初期チームで始まる', () => {
    const initial = createInitialState()

    expect(initial.employees).toHaveLength(10)
    expect(initial.companyLevel).toBe(1)
    expect(officeCapacity(initial.companyLevel)).toBe(15)
    expect(initial.cash).toBe(20_000_000)
    expect(initial.employees.filter((employee) => employee.role === 'engineer')).toHaveLength(6)
  })

  it('案件受注時に着手金を受け取り、進行中案件へ移す', () => {
    const initial = createInitialState()
    const offer = initial.offers[0]

    const next = acceptProject(initial, offer.id)

    expect(next.offers).toHaveLength(initial.offers.length - 1)
    expect(next.projects).toHaveLength(1)
    expect(next.cash).toBe(initial.cash + offer.upfrontPayment)
    expect(next.totalRevenue).toBe(offer.upfrontPayment)
    // 現金推移は週次スナップショットのみを持つため、受注では増えない
    expect(next.cashHistory).toEqual(initial.cashHistory)
  })

  it('待機中エンジニアを受注案件へ配置できる', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const project = accepted.projects[0]
    const employee = accepted.employees[0]

    const next = assignEmployee(accepted, project.id, employee.id)

    expect(next.employees[0].assignedProjectId).toBe(project.id)
  })

  it('社員を配置した案件は週送りで進捗する', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const assigned = assignEmployee(accepted, accepted.projects[0].id, accepted.employees[0].id)

    const next = advanceWeek(assigned)

    expect(next.week).toBe(2)
    expect(next.projects[0].progress).toBeGreaterThan(0)
    expect(next.employees[0].assignedProjectId).toBe(accepted.projects[0].id)
    expect(next.cashHistory.at(-1)).toBe(next.cash)
  })

  it('複数案件があっても、担当エンジニアの疲労は担当案件の方針だけで決まる', () => {
    const initial = createInitialState()
    const acceptedFirst = acceptProject(initial, initial.offers[0].id)
    const acceptedBoth = acceptProject(acceptedFirst, acceptedFirst.offers[0].id)
    const assigned = assignEmployee(acceptedBoth, acceptedBoth.projects[0].id, 'emp-001')
    // 担当案件だけを残業ありにする。他案件の存在で値がぶれないことを確認する
    const overtime = setProjectOvertime(assigned, assigned.projects[0].id, 'moderate')
    const rested = { ...overtime, employees: overtime.employees.map((person) => ({ ...person, fatigue: 30 })) }

    const next = advanceWeek(rested)

    // バランス +3 と 適度な残業 +6 の合成で +9
    expect(next.employees.find((employee) => employee.id === 'emp-001')?.fatigue).toBe(39)
  })

  it('納品時の総売上は、着手金を含めて契約報酬を超えない', () => {
    const initial = createInitialState()
    const accepted = acceptProject(initial, initial.offers[0].id)
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-001')
    const project = { ...assigned.projects[0], requiredWork: 1 }

    const next = advanceWeek({ ...assigned, projects: [project] })

    expect(next.projects).toHaveLength(0)
    expect(next.results.delivered).toBe(1)
    expect(next.totalRevenue).toBeLessThanOrEqual(project.reward)
    expect(next.cash).toBe(initial.cash + next.totalRevenue)
  })

  it('PMを配置すると案件進捗と負債の両方に補正がかかる', () => {
    const initial = createInitialState()
    const accepted = acceptProject(initial, initial.offers[0].id)
    const engineerOnly = assignEmployee(accepted, accepted.projects[0].id, 'emp-001')
    const withPm = assignEmployee(engineerOnly, engineerOnly.projects[0].id, 'emp-009')

    const withoutPmNext = advanceWeek(engineerOnly)
    const withPmNext = advanceWeek(withPm)

    expect(withPmNext.projects[0].progress).toBeGreaterThan(withoutPmNext.projects[0].progress)
    expect(withPmNext.projects[0].technicalDebt).toBeLessThan(withoutPmNext.projects[0].technicalDebt)
  })

  it('推奨4人以上の案件はPM不在だと効率が落ちる', () => {
    const big = { recommendedPeople: 4 }
    const small = { recommendedPeople: 3 }

    expect(requiresProjectManager(big)).toBe(true)
    expect(requiresProjectManager(small)).toBe(false)
    expect(missingPmModifier(big, 0)).toBe(PM_EFFECTS.missingPmPenalty)
    expect(missingPmModifier(big, 3)).toBe(1)
    // 小規模案件ではPM不在でもペナルティは無い
    expect(missingPmModifier(small, 0)).toBe(1)
  })

  it('PMのレベルが進捗補正になり、上限で頭打ちになる', () => {
    expect(pmProgressModifier(0)).toBe(1)
    expect(pmProgressModifier(3)).toBeCloseTo(1 + 3 * PM_EFFECTS.progressPerLevel)
    expect(pmProgressModifier(MAX_LEVEL)).toBeCloseTo(1 + MAX_LEVEL * PM_EFFECTS.progressPerLevel)
    expect(pmProgressModifier(99)).toBe(1 + PM_EFFECTS.maxProgressBonus)
  })

  it('PMは担当チームの疲労増加を和らげる', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const base = assignEmployee(accepted, accepted.projects[0].id, 'emp-001')
    const overtime = setProjectOvertime(base, base.projects[0].id, 'moderate')
    const rested = { ...overtime, employees: overtime.employees.map((person) => ({ ...person, fatigue: 30 })) }
    const withPm = assignEmployee(rested, rested.projects[0].id, 'emp-009')

    const withoutPmFatigue = advanceWeek(rested).employees.find((e) => e.id === 'emp-001')!.fatigue
    const withPmFatigue = advanceWeek(withPm).employees.find((e) => e.id === 'emp-001')!.fatigue

    expect(withPmFatigue).toBeLessThan(withoutPmFatigue)
    // 残業なし（疲労が減る方向）では、PMがいても回復は加速しない
    const noOvertime = assignEmployee(rested, rested.projects[0].id, 'emp-009')
    expect(advanceWeek(setProjectOvertime(noOvertime, noOvertime.projects[0].id, 'none')).employees.find((e) => e.id === 'emp-001')!.fatigue)
      .toBe(advanceWeek(setProjectOvertime(rested, rested.projects[0].id, 'none')).employees.find((e) => e.id === 'emp-001')!.fatigue)
  })

  it('PMがいると納期超過の損害が軽くなる', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const base = assignEmployee(accepted, accepted.projects[0].id, 'emp-001')
    const overdue = (state: GameState) => advanceWeek({
      ...state,
      projects: state.projects.map((project) => ({ ...project, remainingWeeks: 1, requiredWork: 10_000 })),
    })

    const withoutPm = overdue(base)
    const withPm = overdue(assignEmployee(base, base.projects[0].id, 'emp-009'))

    expect(withPm.totalExpense).toBeLessThan(withoutPm.totalExpense)
    expect(withPm.projects[0].quality).toBeGreaterThan(withoutPm.projects[0].quality)
    expect(withPm.projects[0].clientSatisfaction).toBeGreaterThan(withoutPm.projects[0].clientSatisfaction)
  })

  it('納期を超過した未完了案件には追加費用が発生する', () => {
    const initial = createInitialState()
    const accepted = acceptProject(initial, initial.offers[0].id)
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-001')
    const project = { ...assigned.projects[0], remainingWeeks: 1, requiredWork: 10_000 }

    const next = advanceWeek({ ...assigned, projects: [project] })

    expect(next.projects[0].status).toBe('at_risk')
    expect(next.totalExpense).toBe(Math.round(project.penalty * 0.15))
  })

  it('営業活動は案件候補を更新し、同じ週には一度だけ実行できる', () => {
    const initial = createInitialState()
    const searched = searchProjects(initial)
    const repeated = searchProjects(searched)

    expect(searched.lastSalesWeek).toBe(initial.week)
    expect(searched.offers).toHaveLength(5)
    expect(repeated).toBe(searched)
  })

  it('営業を増やすと案件数と交渉後の報酬が上がる', () => {
    const initial = createInitialState()
    const oneSales = {
      ...initial,
      employees: initial.employees.filter((employee) => employee.role !== 'sales' || employee.id === 'emp-004'),
    }

    const oneSalesResult = searchProjects(oneSales)
    const twoSalesResult = searchProjects(initial)

    expect(twoSalesResult.offers.length).toBeGreaterThan(oneSalesResult.offers.length)
    expect(twoSalesResult.offers[0].reward).toBeGreaterThan(oneSalesResult.offers[0].reward)
  })

  it('評判は案件候補数・契約条件・採用候補の質を改善する', () => {
    const initial = createInitialState()
    const lowReputation = searchProjects({ ...initial, reputation: 0 })
    const highReputation = searchProjects({ ...initial, reputation: 100 })

    expect(reputationEffect(100).offerCountBonus).toBeGreaterThan(reputationEffect(0).offerCountBonus)
    expect(highReputation.offers.length).toBeGreaterThan(lowReputation.offers.length)
    expect(highReputation.offers[0].reward).toBeGreaterThan(lowReputation.offers[0].reward)

    const lowCandidates = advanceWeek({ ...initial, week: 4, reputation: 0 }).candidates
    const highCandidates = advanceWeek({ ...initial, week: 4, reputation: 100 }).candidates
    const totalSkills = (state: typeof lowCandidates) => state.reduce((total, candidate) => total + candidate.skills.web + candidate.skills.mobile + candidate.skills.infrastructure, 0)
    expect(totalSkills(highCandidates)).toBeGreaterThan(totalSkills(lowCandidates))
  })

  it('交渉上手とムードメーカーは営業活動へ効果を持つ', () => {
    const initial = createInitialState()
    const withoutNegotiator = {
      ...initial,
      employees: initial.employees.map((employee) => employee.id === 'emp-008' ? { ...employee, traits: [] } : employee),
    }
    const withoutMoodMaker = {
      ...initial,
      employees: initial.employees.map((employee) => employee.id === 'emp-004' ? { ...employee, traits: [] } : employee),
    }

    expect(searchProjects(initial).offers[0].reward).toBeGreaterThan(searchProjects(withoutNegotiator).offers[0].reward)
    const withMoodFatigue = searchProjects(initial).employees.find((employee) => employee.id === 'emp-004')!.fatigue
    const withoutMoodFatigue = searchProjects(withoutMoodMaker).employees.find((employee) => employee.id === 'emp-004')!.fatigue
    expect(withMoodFatigue).toBeLessThan(withoutMoodFatigue)
  })

  it('オフィス上限内で候補者を採用し、費用を支払う', () => {
    const initial = createInitialState()
    const candidate = initial.candidates[0]
    const cost = candidate.joiningBonus + candidate.hiringFee

    const next = hireCandidate(initial, candidate.id)

    expect(next.employees).toHaveLength(initial.employees.length + 1)
    expect(next.candidates).toHaveLength(initial.candidates.length - 1)
    expect(next.cash).toBe(initial.cash - cost)
  })

  it('退職処理した社員は一覧から除かれ、以後の給与は発生しない', () => {
    const initial = createInitialState()
    const employee = initial.employees[0]

    const next = dismissEmployee(initial, employee.id)

    expect(next.employees).toHaveLength(9)
    expect(next.employees.some((person) => person.id === employee.id)).toBe(false)
  })

  it.each(['completed', 'failed'] as const)('決着済み（%s）の案件には新規配置できない', (status) => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const closed = { ...accepted, projects: accepted.projects.map((project) => ({ ...project, status })) }

    const next = assignEmployee(closed, closed.projects[0].id, closed.employees[0].id)

    expect(next).toBe(closed)
    expect(next.employees[0].assignedProjectId).toBeNull()
  })

  it('納期超過（at_risk）の案件には引き続き配置でき、救済できる', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const atRisk = { ...accepted, projects: accepted.projects.map((project) => ({ ...project, status: 'at_risk' as const })) }

    const next = assignEmployee(atRisk, atRisk.projects[0].id, atRisk.employees[0].id)

    expect(next.employees[0].assignedProjectId).toBe(atRisk.projects[0].id)
    expect(advanceWeek(next).projects[0].progress).toBeGreaterThan(0)
  })

  it('残業なしなら、稼働中の社員でも疲労が回復する', () => {
    const staffed = staffedGame()
    const before = staffed.employees[0].fatigue

    const next = advanceWeek(staffed)

    // バランス +3 と 残業なし -8 の合成で -5。疲労0が下限なので初期値のまま据え置かれる
    expect(next.projects[0].policy).toBe('balanced')
    expect(next.projects[0].overtime).toBe('none')
    expect(next.employees[0].fatigue).toBeLessThanOrEqual(before)
  })

  // バランス方針(+3)との合成後の週あたり増減
  it.each([
    ['none', -5],
    ['moderate', 9],
    ['death_march', 19],
  ] as [OvertimePolicy, number][])('残業方針 %s は担当者の疲労を毎週 %i 変化させる', (overtime, delta) => {
    const staffed = staffedGame()
    // 下限0・上限100で切り捨てられないよう、あらかじめ中間の疲労を持たせる
    const rested = { ...staffed, employees: staffed.employees.map((person) => ({ ...person, fatigue: 40 })) }

    const next = advanceWeek(setProjectOvertime(rested, rested.projects[0].id, overtime))

    expect(next.employees[0].fatigue).toBe(40 + delta)
  })

  it('スピード優先は進捗を上げ、品質を下げ、負債を増やす', () => {
    const staffed = staffedGame()

    const balanced = advanceWeek(staffed).projects[0]
    const speed = advanceWeek(setProjectPolicy(staffed, staffed.projects[0].id, 'speed')).projects[0]

    expect(speed.progress).toBeGreaterThan(balanced.progress)
    expect(speed.quality).toBeLessThan(balanced.quality)
    expect(speed.technicalDebt).toBeGreaterThan(balanced.technicalDebt)
  })

  it('品質優先は進捗を下げ、品質を上げ、負債を減らす', () => {
    const staffed = staffedGame()
    const indebted = { ...staffed, projects: staffed.projects.map((project) => ({ ...project, technicalDebt: 20 })) }

    const balanced = advanceWeek(indebted).projects[0]
    const quality = advanceWeek(setProjectPolicy(indebted, indebted.projects[0].id, 'quality')).projects[0]

    expect(quality.progress).toBeLessThan(balanced.progress)
    expect(quality.quality).toBeGreaterThan(balanced.quality)
    expect(quality.technicalDebt).toBeLessThan(20)
  })

  it('デスマーチは進捗を最速にするが、疲労と品質の代償を伴う', () => {
    const staffed = staffedGame()
    const rested = { ...staffed, employees: staffed.employees.map((person) => ({ ...person, fatigue: 20 })) }

    const none = advanceWeek(rested).projects[0]
    const marched = advanceWeek(setProjectOvertime(rested, rested.projects[0].id, 'death_march'))

    expect(marched.projects[0].progress).toBeGreaterThan(none.progress)
    expect(marched.projects[0].quality).toBeLessThan(none.quality)
    expect(marched.employees[0].fatigue).toBe(39)
  })

  it('推奨人数を超えて投入すると、調整コストで効率が落ちる', () => {
    expect(teamModifier(3, 3)).toBe(1)
    // 推奨をわずかに超えるところが最も効率が良い
    expect(teamModifier(4, 3)).toBeGreaterThan(teamModifier(3, 3))
    // 倍以上を投入すると推奨人数ちょうどより悪くなる
    expect(teamModifier(6, 3)).toBeLessThan(teamModifier(3, 3))
    expect(teamModifier(9, 3)).toBeLessThan(teamModifier(6, 3))
    // 人手不足はそのまま効率低下
    expect(teamModifier(1, 3)).toBeLessThan(teamModifier(2, 3))
  })

  it('品質は目標へ収束し、期間が延びても上がり続けない', () => {
    // 納期超過による品質低下が混ざらないよう納期は十分に取り、進捗も止めて品質だけを観察する
    const hold = (weeks: number) => {
      let state = staffedGame()
      for (let week = 0; week < weeks; week += 1) {
        state = advanceWeek({ ...state, projects: state.projects.map((p) => ({ ...p, progress: 0, remainingWeeks: 50 })) })
      }
      return state.projects[0].quality
    }

    // 累積式なら期間に比例して伸び続けるが、収束式なら30週と60週でほぼ変わらない
    expect(Math.abs(hold(60) - hold(30))).toBeLessThan(3)
  })

  it('チームの練度が品質目標を押し上げる', () => {
    const staffed = staffedGame()
    const project = staffed.projects[0]
    const engineers = staffed.employees.filter((employee) => employee.assignedProjectId === project.id)
    const novices = engineers.map((employee) => ({ ...employee, level: 1, skills: { web: 10, mobile: 0, infrastructure: 10, security: 0, data: 0 } }))

    expect(teamQualityBonus(engineers, project)).toBeGreaterThan(0)
    expect(teamQualityBonus(novices, project)).toBeLessThan(0)
    // 方針の目標値に上乗せされる
    expect(combinedPolicyEffect('balanced', 'none').qualityTarget).toBe(68)
  })

  it('疲労70までは進捗に影響せず、それ以降で低下する', () => {
    expect(fatigueModifier(0)).toBe(1)
    expect(fatigueModifier(70)).toBe(1)
    expect(fatigueModifier(85)).toBeCloseTo(0.85)
    expect(fatigueModifier(100)).toBeCloseTo(0.7)
  })

  it('決着済みの案件は方針を変更できない', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const closed = { ...accepted, projects: accepted.projects.map((project) => ({ ...project, status: 'completed' as const })) }

    expect(setProjectPolicy(closed, closed.projects[0].id, 'speed')).toBe(closed)
    expect(setProjectOvertime(closed, closed.projects[0].id, 'death_march')).toBe(closed)
  })

  it('研修は費用を即時に支払い、期間終了時に効果が確定する', () => {
    const initial = createInitialState()
    const definition = TRAINING_PROGRAMS.web
    const before = initial.employees.find((employee) => employee.id === 'emp-003')!

    const started = startTraining(initial, 'emp-003', 'web')
    expect(started.cash).toBe(initial.cash - definition.cost)
    expect(started.employees.find((employee) => employee.id === 'emp-003')?.training)
      .toEqual({ program: 'web', remainingWeeks: definition.weeks })

    // 期間中は効果が出ない
    const midway = advanceWeek(started)
    expect(midway.employees.find((employee) => employee.id === 'emp-003')?.skills.web).toBe(before.skills.web)

    const finished = advanceWeek(midway)
    const after = finished.employees.find((employee) => employee.id === 'emp-003')!
    expect(after.training).toBeNull()
    expect(after.skills.web).toBe(before.skills.web + definition.skillGain)
    expect(after.experience).toBe(before.experience + definition.experienceGain)
  })

  it('解雇には退職金がかかり、払えなければ実行できない', () => {
    const initial = createInitialState()
    const [employee] = initial.employees
    const severance = severancePay(employee)

    const next = dismissEmployee(initial, employee.id)

    expect(severance).toBe(employee.salary * SEVERANCE_MONTHS)
    expect(next.cash).toBe(initial.cash - severance)
    expect(next.totalExpense).toBe(initial.totalExpense + severance)
    expect(next.employees).toHaveLength(initial.employees.length - 1)

    // 退職金を払えないときは解雇できない
    const broke = { ...initial, cash: severance - 1 }
    expect(dismissEmployee(broke, employee.id)).toBe(broke)
  })

  it('決着した案件は保持されず、集計へ畳み込まれる', () => {
    const initial = createInitialState()
    const accepted = acceptProject(initial, initial.offers[0].id)
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-001')
    const almostDone = { ...assigned.projects[0], requiredWork: 1 }

    const next = advanceWeek({ ...assigned, projects: [almostDone] })

    expect(next.projects).toHaveLength(0)
    expect(next.results.delivered).toBe(1)
    expect(next.results.failed).toBe(0)
    expect(next.results.deliveredRevenue).toBeGreaterThan(0)
    // 進行中の案件は残る
    const twoProjects = acceptProject(accepted, accepted.offers[0].id)
    expect(advanceWeek(twoProjects).projects.length).toBeGreaterThan(0)
  })

  it('現金推移は週次スナップショットを直近12週分だけ保持する', () => {
    let state = createInitialState()
    for (let week = 0; week < 30; week += 1) {
      state = advanceWeek({ ...state, cash: 100_000_000, gameOverReason: null })
    }

    expect(state.cashHistory).toHaveLength(CASH_HISTORY_WEEKS)
    expect(state.cashHistory.at(-1)).toBe(state.cash)
  })

  it('決着の種別が完走・倒産・全員退職で分かれる', () => {
    const initial = createInitialState()

    const completed = advanceWeek({ ...initial, week: 144 })
    expect(completed.gameOutcome).toBe('completed')

    const bankrupt = advanceWeek({ ...initial, week: 4, cash: 100 })
    expect(bankrupt.gameOutcome).toBe('bankrupt')

    const collapsed = advanceWeek({ ...initial, week: 40, employees: [] })
    expect(collapsed.gameOutcome).toBe('collapsed')

    // 継続中は決着なし
    expect(advanceWeek(initial).gameOutcome).toBeNull()
  })

  it('条件を満たすまでキャリアアップできない', () => {
    const initial = createInitialState()
    const [engineer] = initial.employees

    // 創業時は Lv.3・スキル95未満なので対象なし
    expect(availableSpecialties(engineer)).toEqual([])
    expect(promoteEmployee(initial, engineer.id, 'web')).toBe(initial)

    // レベルだけ満たしても、スキルが95未満なら不可
    const leveled = { ...initial, employees: initial.employees.map((p) => p.id === engineer.id ? { ...p, level: CAREER.requiredLevel } : p) }
    expect(promoteEmployee(leveled, engineer.id, 'web')).toBe(leveled)
  })

  it('キャリアアップでスキル上限が解放され、昇給する', () => {
    const initial = createInitialState()
    const ready: GameState = {
      ...initial,
      employees: initial.employees.map((person) => person.id === 'emp-001'
        ? { ...person, level: CAREER.requiredLevel, skills: { ...person.skills, data: CAREER.requiredSkill } }
        : person),
    }
    const before = ready.employees.find((person) => person.id === 'emp-001')!
    expect(availableSpecialties(before)).toEqual(['data'])

    const promoted = promoteEmployee(ready, 'emp-001', 'data')
    const after = promoted.employees.find((person) => person.id === 'emp-001')!

    expect(after.specialty).toBe('data')
    expect(after.skills.data).toBe(CAREER.requiredSkill + CAREER.skillBonus)
    expect(after.salary).toBeGreaterThan(before.salary)
    // 専門領域だけ上限が解放される
    expect(skillCeiling(after, 'data')).toBe(CAREER.specialtySkillCap)
    expect(skillCeiling(after, 'web')).toBe(100)
  })

  it('昇格には一時費用がかかり、払えなければ実行できない', () => {
    const initial = createInitialState()
    const ready: GameState = {
      ...initial,
      employees: initial.employees.map((person) => person.id === 'emp-001'
        ? { ...person, level: CAREER.requiredLevel, skills: { ...person.skills, data: CAREER.requiredSkill } }
        : person),
    }
    const target = ready.employees.find((person) => person.id === 'emp-001')!
    const cost = promotionCost(target)

    const promoted = promoteEmployee(ready, 'emp-001', 'data')
    expect(cost).toBe(target.salary * CAREER.promotionCostMonths)
    expect(promoted.cash).toBe(ready.cash - cost)
    expect(promoted.totalExpense).toBe(ready.totalExpense + cost)

    const broke = { ...ready, cash: cost - 1 }
    expect(promoteEmployee(broke, 'emp-001', 'data')).toBe(broke)
  })

  it('専門職は会社レベルごとの定員までしか抱えられない', () => {
    const initial = createInitialState()
    const capacity = specialistCapacity(initial.companyLevel)
    const ready: GameState = {
      ...initial,
      cash: 1_000_000_000,
      employees: initial.employees.map((person) => person.role === 'engineer'
        ? { ...person, level: CAREER.requiredLevel, skills: { ...person.skills, data: CAREER.requiredSkill } }
        : person),
    }

    let state = ready
    const engineers = ready.employees.filter((person) => person.role === 'engineer')
    for (const engineer of engineers) state = promoteEmployee(state, engineer.id, 'data')

    expect(capacity).toBe(1)
    expect(specialistCount(state)).toBe(capacity)
    // 定員に達したら、条件を満たす社員がいても昇格できない
    const spare = engineers.find((person) => state.employees.find((p) => p.id === person.id)?.specialty === null)!
    expect(promoteEmployee(state, spare.id, 'data')).toBe(state)
  })

  it('キャリアアップは不可逆で、二度目は選べない', () => {
    const initial = createInitialState()
    const ready: GameState = {
      ...initial,
      employees: initial.employees.map((person) => person.id === 'emp-001'
        ? { ...person, level: CAREER.requiredLevel, skills: { web: 95, mobile: 95, infrastructure: 95, security: 95, data: 95 } }
        : person),
    }
    const promoted = promoteEmployee({ ...ready, cash: 1_000_000_000 }, 'emp-001', 'security')

    expect(availableSpecialties(promoted.employees.find((p) => p.id === 'emp-001')!)).toEqual([])
    expect(promoteEmployee(promoted, 'emp-001', 'data')).toBe(promoted)
  })

  it('専門職を参画させると、その領域を要求する案件で検収報酬が上がる', () => {
    const initial = createInitialState()
    const specialist = { ...initial.employees[0], specialty: 'web' as const }
    const generalist = { ...initial.employees[1], specialty: null }
    // Webを要求する案件では上乗せされ、要求しない案件では上乗せされない
    const webProject = { requiredSkills: { web: 60, mobile: 0, infrastructure: 30, security: 10, data: 0 } }
    const dataOnly = { requiredSkills: { web: 0, mobile: 0, infrastructure: 0, security: 0, data: 80 } }

    expect(specialistPremium([specialist, generalist], webProject)).toBe(CAREER.rewardPremium)
    expect(specialistPremium([specialist], dataOnly)).toBe(0)
    // 人数では積み上がらない。頭数を並べても上乗せは一定
    expect(specialistPremium(Array.from({ length: 10 }, () => specialist), webProject)).toBe(CAREER.rewardPremium)
  })

  it('専門職の参画は納品時の入金を増やす', () => {
    const initial = createInitialState()
    const accepted = acceptProject(initial, initial.offers[0].id)
    const almostDone = (state: GameState) => advanceWeek({
      ...state,
      projects: state.projects.map((project) => ({ ...project, requiredWork: 1 })),
    })
    const plain = almostDone(assignEmployee(accepted, accepted.projects[0].id, 'emp-001'))
    const withSpecialist = almostDone(assignEmployee({
      ...accepted,
      employees: accepted.employees.map((p) => p.id === 'emp-001' ? { ...p, specialty: 'web' as const } : p),
    }, accepted.projects[0].id, 'emp-001'))

    expect(withSpecialist.results.deliveredRevenue).toBeGreaterThan(0)
    expect(withSpecialist.cash).toBeGreaterThan(plain.cash)
  })

  it('納品集計は品質による減額と専門職プレミアムを反映した実入金額になる', () => {
    const initial = createInitialState()
    const accepted = acceptProject(initial, initial.offers[0].id)
    const project = {
      ...accepted.projects[0],
      requiredWork: 1,
      quality: 50,
      qualityRequirement: 75,
      clientSatisfaction: 50,
      technicalDebt: 0,
    }
    const staffed = assignEmployee({
      ...accepted,
      projects: [project],
      employees: accepted.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, specialty: 'web' as const }
        : employee),
    }, project.id, 'emp-001')

    const next = advanceWeek(staffed)
    const remainingContractValue = project.reward - project.upfrontPayment
    // 品質不足で検収は70%、Web専門職の参画で15%上乗せされる。
    expect(next.results.deliveredRevenue).toBe(Math.round(remainingContractValue * 0.7 * (1 + CAREER.rewardPremium)))
  })

  it('研修は職種ごとに受講できるものが分かれる', () => {
    // 休暇は職種を問わないため、どの職種にも並ぶ
    expect(availableTrainingPrograms('engineer')).toEqual(['web', 'mobile', 'infrastructure', 'security', 'data', 'leadership', 'vacation'])
    expect(availableTrainingPrograms('sales')).toEqual(['negotiation', 'leadership', 'vacation'])
    expect(availableTrainingPrograms('pm')).toEqual(['management', 'leadership', 'vacation'])
  })

  it('職種に合わない研修は開始できない', () => {
    const initial = createInitialState()
    // emp-004 は営業。スキルは成果に使われないためスキル研修を受けさせない
    expect(startTraining(initial, 'emp-004', 'web')).toBe(initial)
    expect(startTraining(initial, 'emp-004', 'negotiation')).not.toBe(initial)
    // emp-001 はエンジニア。商談研修は対象外
    expect(startTraining(initial, 'emp-001', 'negotiation')).toBe(initial)
    expect(startTraining(initial, 'emp-001', 'web')).not.toBe(initial)
  })

  it('営業は営業活動で経験値を得てレベルが上がる', () => {
    const initial = createInitialState()
    const nearLevelUp: GameState = {
      ...initial,
      employees: initial.employees.map((person) => person.id === 'emp-004'
        ? { ...person, level: 2, experience: experienceForNextLevel(2) - EXPERIENCE_PER_SALES_ACTIVITY }
        : person),
    }

    const next = searchProjects(nearLevelUp)
    const sales = next.employees.find((employee) => employee.id === 'emp-004')!

    expect(sales.level).toBe(3)
    // エンジニアは営業活動では成長しない
    expect(next.employees.find((employee) => employee.id === 'emp-001')?.experience).toBe(0)
  })

  it('営業のレベルが上がると案件数と契約条件が改善する', () => {
    const initial = createInitialState()
    const veteran = {
      ...initial,
      employees: initial.employees.map((person) => person.role === 'sales' ? { ...person, level: MAX_LEVEL } : person),
    }

    const junior = searchProjects(initial)
    const senior = searchProjects(veteran)

    expect(senior.offers.length).toBeGreaterThanOrEqual(junior.offers.length)
    expect(senior.offers[0].reward).toBeGreaterThan(junior.offers[0].reward)
  })

  it('研修は効果が残っている限り何度でも受けられる', () => {
    let state = { ...createInitialState(), cash: 1_000_000_000 }
    const before = state.employees.find((employee) => employee.id === 'emp-003')!.skills.web
    const run = () => {
      state = startTraining(state, 'emp-003', 'web')
      for (let week = 0; week < TRAINING_PROGRAMS.web.weeks; week += 1) {
        state = advanceWeek({ ...state, cash: 1_000_000_000, gameOverReason: null })
      }
      return state.employees.find((employee) => employee.id === 'emp-003')!
    }

    expect(run().skills.web).toBe(before + TRAINING_PROGRAMS.web.skillGain)
    expect(run().skills.web).toBe(before + TRAINING_PROGRAMS.web.skillGain * 2)
    expect(run().skills.web).toBe(before + TRAINING_PROGRAMS.web.skillGain * 3)
  })

  it('効果が無くなった研修は受けられない', () => {
    const initial = { ...createInitialState(), cash: 1_000_000_000 }
    const maxedSkill = {
      ...initial,
      employees: initial.employees.map((person) => person.id === 'emp-003'
        ? { ...person, skills: { ...person.skills, web: 100 } }
        : person),
    }
    const maxedLevel = {
      ...initial,
      employees: initial.employees.map((person) => person.id === 'emp-003' ? { ...person, level: MAX_LEVEL } : person),
    }

    expect(trainingImprovesEmployee(maxedSkill.employees.find((e) => e.id === 'emp-003')!, 'web')).toBe(false)
    expect(startTraining(maxedSkill, 'emp-003', 'web')).toBe(maxedSkill)
    // レベル上限では経験値が捨てられるので、経験値だけの研修も受けられない
    expect(startTraining(maxedLevel, 'emp-003', 'leadership')).toBe(maxedLevel)
    // スキル研修はまだ伸びるので受けられる
    expect(startTraining(maxedLevel, 'emp-003', 'web')).not.toBe(maxedLevel)
  })

  it('案件に参画中の社員は研修を受けられない', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-003')

    expect(startTraining(assigned, 'emp-003', 'web')).toBe(assigned)
  })

  it('配置解除で待機に戻り、研修を受けられるようになる', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-003')

    const released = unassignEmployee(assigned, 'emp-003')
    expect(released.employees.find((person) => person.id === 'emp-003')?.assignedProjectId).toBeNull()

    const training = startTraining(released, 'emp-003', 'web')
    expect(training.employees.find((person) => person.id === 'emp-003')?.training?.program).toBe('web')

    // 待機中の社員に対しては何も起きない
    expect(unassignEmployee(released, 'emp-003')).toBe(released)
  })

  it('配置解除した社員は案件の進捗に寄与しなくなる', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-003')

    const withMember = advanceWeek(assigned).projects[0].progress
    const withoutMember = advanceWeek(unassignEmployee(assigned, 'emp-003')).projects[0].progress

    expect(withoutMember).toBeLessThan(withMember)
  })

  it('研修中の社員は案件へ配置できない', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const training = startTraining(accepted, 'emp-003', 'web')

    const next = assignEmployee(training, training.projects[0].id, 'emp-003')

    expect(next).toBe(training)
  })

  it('資金が足りなければ研修を開始できない', () => {
    const broke = { ...createInitialState(), cash: 1000 }

    expect(startTraining(broke, 'emp-003', 'web')).toBe(broke)
  })

  it('案件で稼働すると経験値が入り、閾値でレベルが上がる', () => {
    const staffed = staffedGame()
    const nearLevelUp = {
      ...staffed,
      employees: staffed.employees.map((employee) => employee.id === 'emp-002'
        ? { ...employee, level: 2, experience: experienceForNextLevel(2) - 1 }
        : employee),
    }

    const next = advanceWeek(nearLevelUp)
    const grown = next.employees.find((employee) => employee.id === 'emp-002')!

    expect(grown.level).toBe(3)
    expect(grown.experience).toBeLessThan(experienceForNextLevel(3))
  })

  it('実務で使ったスキルは案件の要求水準を少し超えるところまで伸びる', () => {
    // モバイルを要求しない案件を選び、鈴木(Web35/モバイル20)を張り付ける。
    // カタログの並び順に依存しないよう、案件はIDではなく条件で選ぶ。
    const initial = createInitialState()
    const target = initial.offers.find((offer) => offer.requiredSkills.web >= 55 && offer.requiredSkills.mobile === 0)!
    const ceiling = Math.min(100, target.requiredSkills.web + ON_THE_JOB_SKILL_CAP_OVER_REQUIREMENT)

    // スキル成長だけを見たいので、進捗・納期・資金は毎週リセットして倒産させない
    let state = acceptProject(initial, target.id)
    state = assignEmployee(state, state.projects[0].id, 'emp-003')
    for (let week = 0; week < 120; week += 1) {
      state = step({
        ...state,
        cash: 100_000_000,
        gameOverReason: null,
        pendingEvent: null,
        projects: state.projects.map((p) => ({ ...p, progress: 0, remainingWeeks: 90 })),
      })
    }
    const grown = state.employees.find((employee) => employee.id === 'emp-003')!

    expect(grown.skills.web).toBe(ceiling)
    // 要求されていないモバイルは伸びない
    expect(grown.skills.mobile).toBe(20)
  })

  it('スキルとレベルの向上は進捗と品質の両方を押し上げる', () => {
    const build = (level: number, web: number) => {
      let state = acceptProject(createInitialState(), 'offer-2')
      state = { ...state, employees: state.employees.map((e) => e.id === 'emp-003' ? { ...e, level, skills: { ...e.skills, web } } : e) }
      state = assignEmployee(state, state.projects[0].id, 'emp-003')
      const next = advanceWeek(state)
      return { progress: next.projects[0].progress, quality: next.projects[0].quality }
    }

    const base = build(2, 35)
    const skilled = build(2, 47)
    const senior = build(4, 35)

    expect(skilled.progress).toBeGreaterThan(base.progress)
    expect(skilled.quality).toBeGreaterThan(base.quality)
    expect(senior.progress).toBeGreaterThan(base.progress)
    expect(senior.quality).toBeGreaterThan(base.quality)
  })

  it('火消し屋・メンター・新技術好き・レガシー職人も週次解決に作用する', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const withFirefighter = assignEmployee(assignEmployee({
      ...accepted,
      projects: accepted.projects.map((project) => ({ ...project, status: 'at_risk' as const, remainingWeeks: 8 })),
    }, accepted.projects[0].id, 'emp-001'), accepted.projects[0].id, 'emp-009')
    const withoutFirefighter = {
      ...withFirefighter,
      employees: withFirefighter.employees.map((employee) => employee.id === 'emp-009' ? { ...employee, traits: [] } : employee),
    }
    expect(advanceWeek(withFirefighter).projects[0].progress).toBeGreaterThan(advanceWeek(withoutFirefighter).projects[0].progress)

    const withMentor = assignEmployee(accepted, accepted.projects[0].id, 'emp-005')
    const withoutMentor = { ...withMentor, employees: withMentor.employees.map((employee) => employee.id === 'emp-005' ? { ...employee, traits: [] } : employee) }
    expect(advanceWeek(withMentor).employees.find((employee) => employee.id === 'emp-005')!.experience)
      .toBeGreaterThan(advanceWeek(withoutMentor).employees.find((employee) => employee.id === 'emp-005')!.experience)

    const withNewTech = assignEmployee(accepted, accepted.projects[0].id, 'emp-007')
    const withoutNewTech = { ...withNewTech, employees: withNewTech.employees.map((employee) => employee.id === 'emp-007' ? { ...employee, traits: [] } : employee) }
    expect(advanceWeek(withNewTech).employees.find((employee) => employee.id === 'emp-007')!.skills.web)
      .toBeGreaterThan(advanceWeek(withoutNewTech).employees.find((employee) => employee.id === 'emp-007')!.skills.web)

    const withLegacy = assignEmployee(accepted, accepted.projects[0].id, 'emp-006')
    const withoutLegacy = { ...withLegacy, employees: withLegacy.employees.map((employee) => employee.id === 'emp-006' ? { ...employee, traits: [] } : employee) }
    expect(advanceWeek(withLegacy).projects[0].technicalDebt).toBeLessThan(advanceWeek(withoutLegacy).projects[0].technicalDebt)
  })

  it('条件を満たさないうちはオフィス引っ越しできない', () => {
    const initial = createInitialState()
    const status = officeMoveStatus(initial)

    expect(status.next?.level).toBe(2)
    // 創業時は社員数も累計売上も足りない
    expect(status.blockers.length).toBeGreaterThan(0)
    expect(moveOffice(initial)).toBe(initial)
  })

  it('条件を満たすとオフィス引っ越しで会社レベルが上がる', () => {
    const initial = createInitialState()
    const next = companyLevelDefinition(2)
    const ready: GameState = {
      ...initial,
      cash: next.movingCost + 10_000_000,
      totalRevenue: next.requiredTotalRevenue,
      reputation: next.requiredReputation,
      employees: Array.from({ length: next.requiredEmployees }, (_, index) => ({
        ...initial.employees[index % initial.employees.length],
        id: `emp-ready-${index}`,
      })),
    }
    expect(officeMoveStatus(ready).blockers).toEqual([])

    const moved = moveOffice(ready)

    expect(moved.companyLevel).toBe(2)
    expect(moved.cash).toBe(ready.cash - next.movingCost)
    expect(officeCapacity(moved.companyLevel)).toBe(next.officeCapacity)
    // 家賃は恒久的に上がる
    expect(rentPerMonth(moved.companyLevel)).toBeGreaterThan(rentPerMonth(1))
  })

  it('会社レベルが上がると、単価の高い案件帯へ入れ替わる', () => {
    const averageReward = (level: number) => {
      const catalogue = availableTemplates(level)
      return catalogue.reduce((total, template) => total + template.reward, 0) / catalogue.length
    }

    expect(averageReward(2)).toBeGreaterThan(averageReward(1))
    expect(averageReward(3)).toBeGreaterThan(averageReward(2))
    expect(averageReward(4)).toBeGreaterThan(averageReward(3))
    expect(averageReward(5)).toBeGreaterThan(averageReward(4))
    // 小口案件は市場から姿を消す
    expect(availableTemplates(3).some((template) => template.id === 'landing_page_renewal')).toBe(false)
  })

  it('会社レベルが上がると、採用候補の質が上がる', () => {
    const averageLevel = (companyLevel: number) => {
      const candidates = createInitialState().candidates
      const scaled = { ...createInitialState(), companyLevel }
      // 月末の採用市場更新を1回通す
      const refreshed = advanceWeek({ ...scaled, week: 4 }).candidates
      expect(candidates.length).toBe(3)
      return refreshed.reduce((total, candidate) => total + candidate.level, 0) / refreshed.length
    }

    expect(averageLevel(4)).toBeGreaterThan(averageLevel(1))
  })

  it('残業方針によって満足度がそれぞれの水準へ収束する', () => {
    const staffed = staffedGame()
    // 退職で人が減っても比較できるよう、在籍者の平均で見る
    const run = (overtime: OvertimePolicy, weeks: number) => {
      let state = setProjectOvertime(staffed, staffed.projects[0].id, overtime)
      for (let week = 0; week < weeks; week += 1) {
        state = advanceWeek({ ...state, cash: 100_000_000, gameOverReason: null, projects: state.projects.map((p) => ({ ...p, progress: 0, remainingWeeks: 90 })) })
      }
      const assigned = state.employees.filter((employee) => employee.assignedProjectId !== null)
      return assigned.length === 0 ? 0 : assigned.reduce((total, employee) => total + employee.satisfaction, 0) / assigned.length
    }

    const none = run('none', 30)
    const moderate = run('moderate', 30)
    const marched = run('death_march', 30)

    expect(none).toBeGreaterThan(staffed.employees[0].satisfaction)
    expect(moderate).toBeLessThan(none)
    expect(marched).toBeLessThan(moderate)
    // 適度な残業は底が浅く、デスマーチほどは落ちない
    expect(moderate).toBeGreaterThan(SATISFACTION_EFFECTS.targets.death_march)
  })

  it('満足度が高い社員は退職せず、低い社員ほど退職しやすい', () => {
    const [employee] = createInitialState().employees
    const content = { ...employee, satisfaction: 80, fatigue: 90 }
    const unhappy = { ...employee, satisfaction: 30, fatigue: 90 }

    expect(quitChance(content, 50)).toBe(0)
    expect(quitChance(unhappy, 50)).toBeGreaterThan(0)
    // 評判が高いほど人が残る
    expect(quitChance(unhappy, 100)).toBeLessThan(quitChance(unhappy, 0))
  })

  it('満足度の低い社員は退職し、評判も下がる', () => {
    const initial = createInitialState()
    const miserable: GameState = {
      ...initial,
      week: 40,
      employees: initial.employees.map((person) => ({ ...person, satisfaction: 0, fatigue: 100 })),
    }

    let state = miserable
    for (let week = 0; week < 12; week += 1) state = advanceWeek({ ...state, cash: 100_000_000, gameOverReason: null })

    expect(state.employees.length).toBeLessThan(initial.employees.length)
    expect(state.reputation).toBeLessThan(initial.reputation)
  })

  it('週12までは退職しない', () => {
    const initial = createInitialState()
    const miserable: GameState = {
      ...initial,
      employees: initial.employees.map((person) => ({ ...person, satisfaction: 0, fatigue: 100 })),
    }

    let state = miserable
    while (state.week < FIRST_QUIT_WEEK) state = advanceWeek({ ...state, cash: 100_000_000, gameOverReason: null })

    expect(state.employees).toHaveLength(initial.employees.length)
  })

  it('評判は月末に自然減衰する', () => {
    const initial = { ...createInitialState(), week: 4, reputation: 50 }

    const next = advanceWeek(initial)

    expect(next.reputation).toBe(50 - REPUTATION_MONTHLY_DECAY)
  })

  it('評判が足りないと高単価の案件帯が出現しない', () => {
    const highTier = availableTemplates(4, 100).filter((template) => template.minReputation > 0)
    expect(highTier.length).toBeGreaterThan(0)

    // 同じ会社レベルでも評判が低ければ、その帯は市場に出ない
    const withLowReputation = availableTemplates(4, 10)
    expect(withLowReputation.every((template) => template.minReputation <= 10)).toBe(true)
  })

  it('評判が足りないとオフィス引っ越しできない', () => {
    const initial = createInitialState()
    const next = companyLevelDefinition(2)
    const scaledButUnknown: GameState = {
      ...initial,
      cash: next.movingCost + 10_000_000,
      totalRevenue: next.requiredTotalRevenue,
      reputation: next.requiredReputation - 1,
      employees: Array.from({ length: next.requiredEmployees }, (_, index) => ({
        ...initial.employees[index % initial.employees.length],
        id: `emp-scaled-${index}`,
      })),
    }

    expect(officeMoveStatus(scaledButUnknown).blockers).toContain(`評判 ${next.requiredReputation - 1}/${next.requiredReputation}`)
    expect(moveOffice(scaledButUnknown)).toBe(scaledButUnknown)
  })

  it('失敗した案件の社員は解放され、再配置の対象に戻る', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    // 品質を要求より大きく下回らせ、納期も超過させて失敗させる
    const doomed = {
      ...accepted,
      projects: [{ ...accepted.projects[0], progress: accepted.projects[0].requiredWork - 1, quality: 0, remainingWeeks: 0 }],
    }
    const assigned = assignEmployee(doomed, doomed.projects[0].id, 'emp-001')

    const next = advanceWeek(assigned)

    expect(next.results.failed).toBe(1)
    expect(next.projects).toHaveLength(0)
    expect(next.employees.find((employee) => employee.id === 'emp-001')?.assignedProjectId).toBeNull()
  })
})

/**
 * 3年間プレイした結果が、勝ち筋・負け筋の両方を保っていることを検証する。
 * 数式の変更でバランスが片側へ振り切れた場合に検出するための回帰テスト。
 */
describe('乱数と再現性', () => {
  it('同じシードからは同じ盤面が始まる', () => {
    const a = createInitialState(1234)
    const b = createInitialState(1234)

    expect(a).toEqual(b)
  })

  it('シードが違えば案件も採用候補も変わる', () => {
    const a = createInitialState(1)
    const b = createInitialState(2)

    expect(a.candidates.map((candidate) => candidate.name)).not.toEqual(b.candidates.map((candidate) => candidate.name))
  })

  it('営業活動のたびに案件の顔ぶれと条件が変わる', () => {
    let state = createInitialState(99)
    const batches: string[] = []
    for (let round = 0; round < 3; round += 1) {
      state = searchProjects(state)
      batches.push(state.offers.map((offer) => `${offer.name}:${offer.reward}`).join('|'))
      state = advanceWeek(state)
    }

    expect(new Set(batches).size).toBe(batches.length)
  })

  it('同じシード・同じ操作列なら結果が一致する（spec 2.1）', () => {
    const run = () => {
      let state = createInitialState(555)
      for (let week = 0; week < 40; week += 1) {
        state = searchProjects(state)
        const best = [...state.offers].sort((a, b) => b.reward / b.requiredWork - a.reward / a.requiredWork)[0]
        if (best && state.projects.filter(isProjectActive).length < 2) state = acceptProject(state, best.id)
        const current = state.projects.find(isProjectActive)
        if (current) {
          for (const person of state.employees.filter((e) => !e.assignedProjectId && e.role !== 'sales')) {
            state = assignEmployee(state, current.id, person.id)
          }
        }
        state = advanceWeek(state)
      }
      return state
    }

    expect(run()).toEqual(run())
  })

  it('乱数を引くたびにカーソルが進む', () => {
    const initial = createInitialState(7)
    const searched = searchProjects(initial)

    expect(searched.rng.seed).toBe(initial.rng.seed)
    expect(searched.rng.cursor).toBeGreaterThan(initial.rng.cursor)
  })
})

describe('イベント', () => {
  it('未処理のイベントがある間は週送りできない', () => {
    const pending: GameState = {
      ...createInitialState(1),
      pendingEvent: { eventId: gameEvents[0].id, targetProjectId: null, targetEmployeeId: null, text: 'テスト' },
    }

    expect(advanceWeek(pending)).toBe(pending)
  })

  it('選択肢を選ぶと効果が反映され、週送りを再開できる', () => {
    const initial = createInitialState(1)
    const pending: GameState = {
      ...initial,
      pendingEvent: { eventId: 'subsidy', targetProjectId: null, targetEmployeeId: null, text: '補助金' },
    }
    const subsidy = findEvent('subsidy')!
    const cashEffect = subsidy.choices[0].effects.find((effect) => effect.type === 'cash')!

    const resolved = resolveEvent(pending, 0)

    expect(resolved.pendingEvent).toBeNull()
    expect(resolved.cash).toBe(initial.cash + cashEffect.value)
    expect(resolved.eventHistory).toContain('subsidy')
    expect(advanceWeek(resolved).week).toBe(initial.week + 1)
  })

  it('存在しない選択肢では状態が変わらない', () => {
    const pending: GameState = {
      ...createInitialState(1),
      pendingEvent: { eventId: 'subsidy', targetProjectId: null, targetEmployeeId: null, text: '補助金' },
    }

    expect(resolveEvent(pending, 99)).toBe(pending)
    expect(resolveEvent(createInitialState(1), 0)).toEqual(createInitialState(1))
  })

  it('対象案件への効果は、その案件だけに適用される', () => {
    const initial = createInitialState(1)
    let state = acceptProject(initial, initial.offers[0].id)
    state = acceptProject(state, state.offers[0].id)
    const [target, other] = state.projects
    const pending: GameState = {
      ...state,
      pendingEvent: { eventId: 'requirement_gap', targetProjectId: target.id, targetEmployeeId: null, text: '要件漏れ' },
    }

    const resolved = resolveEvent(pending, 0)

    expect(resolved.projects.find((project) => project.id === target.id)?.clientSatisfaction)
      .toBeGreaterThan(target.clientSatisfaction)
    expect(resolved.projects.find((project) => project.id === other.id)?.clientSatisfaction)
      .toBe(other.clientSatisfaction)
  })

  it('3年間で十分な回数のイベントが起きる（spec 13.2）', () => {
    const result = playThreeYears('balanced', 'none')

    expect(result.eventHistory.length).toBeGreaterThanOrEqual(3)
    // 同じイベントが連続しないよう、直近はクールダウンされる
    const recent = result.eventHistory.slice(-EVENT_HISTORY_COOLDOWN)
    expect(new Set(recent).size).toBe(recent.length)
  })

  it('カタログの効果はホワイトリストに収まっている（spec 7.1）', () => {
    for (const event of gameEvents) {
      for (const choice of event.choices) {
        for (const effect of choice.effects) {
          expect(EVENT_EFFECT_TYPES).toContain(effect.type)
        }
      }
    }
    expect(gameEvents.length).toBeGreaterThan(10)
  })
})

describe('決着後の操作', () => {
  const bankrupt = (): GameState => ({
    ...createInitialState(1),
    week: 40,
    cash: -1,
    gameOverReason: '月末の支払いができず倒産しました。',
    gameOutcome: 'bankrupt',
  })

  it('倒産後はあらゆる操作を受け付けない', () => {
    const state = bankrupt()
    const accepted = { ...state, projects: createInitialState(1).offers.slice(0, 1).map((offer) => ({ ...offer, status: 'development' as const })) }

    expect(isGameOver(state)).toBe(true)
    expect(advanceWeek(state)).toBe(state)
    expect(acceptProject(state, state.offers[0].id)).toBe(state)
    expect(searchProjects(state)).toBe(state)
    expect(hireCandidate(state, state.candidates[0].id)).toBe(state)
    expect(dismissEmployee(state, state.employees[0].id)).toBe(state)
    expect(startTraining(state, 'emp-003', 'web')).toBe(state)
    expect(moveOffice(state)).toBe(state)
    expect(promoteEmployee(state, 'emp-001', 'web')).toBe(state)
    expect(assignEmployee(accepted, accepted.projects[0].id, 'emp-001')).toBe(accepted)
    expect(unassignEmployee(state, 'emp-001')).toBe(state)
    expect(setProjectPolicy(accepted, accepted.projects[0].id, 'speed')).toBe(accepted)
    expect(setProjectOvertime(accepted, accepted.projects[0].id, 'moderate')).toBe(accepted)
    expect(resolveEvent({ ...state, pendingEvent: { eventId: 'subsidy', targetProjectId: null, targetEmployeeId: null, text: '補助金' } }, 0).cash)
      .toBe(state.cash)
  })

  it('継続中は操作できる', () => {
    const running = createInitialState(1)

    expect(isGameOver(running)).toBe(false)
    expect(acceptProject(running, running.offers[0].id)).not.toBe(running)
  })
})

describe('エンディングとリザルト', () => {
  const finished = (overrides: Partial<GameState>): GameState => ({
    ...createInitialState(1),
    week: 145,
    gameOverReason: '3年間の経営を完走しました。',
    gameOutcome: 'completed',
    ...overrides,
  })

  it('倒産と全員退職は決着種別から直接決まる', () => {
    expect(resolveEnding(finished({ gameOutcome: 'bankrupt' })).id).toBe('bankrupt')
    expect(resolveEnding(finished({ gameOutcome: 'collapsed', employees: [] })).id).toBe('collapsed')
  })

  it('どの条件にも当てはまらなければ標準エンディングになる', () => {
    const plain = finished({
      totalRevenue: 50_000_000,
      totalExpense: 48_000_000,
      employees: createInitialState(1).employees.map((person) => ({ ...person, satisfaction: 70 })),
    })

    expect(resolveEnding(plain).id).toBe('standard')
  })

  it('残業漬けはブラック開発会社になる', () => {
    const black = finished({
      results: { ...createInitialState(1).results, overtimeWeeks: 150 },
      employees: createInitialState(1).employees.map((person) => ({ ...person, satisfaction: 60 })),
    })

    expect(resolveEnding(black).id).toBe('blackCompany')
  })

  it('売上はあっても炎上だらけなら炎上SIerになる', () => {
    const burning = finished({
      totalRevenue: 400_000_000,
      totalExpense: 300_000_000,
      results: { ...createInitialState(1).results, failed: 12, overdueWeeks: 90 },
    })

    expect(resolveEnding(burning).id).toBe('burningSier')
  })

  it('評判と専門職が揃い、失敗ゼロなら技術で選ばれる会社になる', () => {
    const tech = finished({
      reputation: 85,
      technicalDebt: 10,
      employees: createInitialState(1).employees.map((person, index) => index === 0
        ? { ...person, specialty: 'security' as const }
        : person),
    })

    expect(resolveEnding(tech).id).toBe('techLeader')
  })

  it('スコアは失敗と退職で下がる', () => {
    const clean = finished({ totalRevenue: 200_000_000, totalExpense: 100_000_000 })
    const messy = finished({
      totalRevenue: 200_000_000,
      totalExpense: 100_000_000,
      results: { ...createInitialState(1).results, failed: 5, resignations: 4 },
    })

    expect(resolveEnding(messy).summary.score).toBeLessThan(resolveEnding(clean).summary.score)
    expect(resolveEnding(clean).summary.score).toBeGreaterThan(0)
  })

  it('リザルトは集計値をそのまま返す', () => {
    const state = finished({
      results: { delivered: 30, failed: 2, deliveredRevenue: 1, penaltiesPaid: 1, overdueWeeks: 7, resignations: 3, overtimeWeeks: 9, peakEmployees: 22 },
    })
    const summary = endingSummary(state)

    expect(summary.weeks).toBe(144)
    expect(summary.delivered).toBe(30)
    expect(summary.peakEmployees).toBe(22)
    expect(summary.resignations).toBe(3)
  })

  it('共有テキストに会社タイプとスコアが入る', () => {
    const text = shareText(finished({ totalRevenue: 200_000_000, totalExpense: 100_000_000 }))

    expect(text).toContain('会社タイプ')
    expect(text).toContain('総合スコア')
    expect(text).toContain('#DevCompany')
  })
})

describe('バランス回帰', () => {
  /**
   * 疲労が閾値を超えた社員を休暇へ回しながら3年回す。
   * 休暇が「残業の罰を金で消す」抜け道になっていないかを測るための駆動。
   */
  const playWithVacations = (policy: DevelopmentPolicy, overtime: OvertimePolicy, vacationAt: number): GameState => {
    let state = createInitialState()
    let guard = 0
    while (!state.gameOverReason && guard++ < 200) {
      for (const person of state.employees.filter((employee) =>
        employee.fatigue >= vacationAt && !employee.training && employee.role !== 'sales')) {
        state = startTraining(unassignEmployee(state, person.id), person.id, 'vacation')
      }
      if (state.projects.filter(isProjectActive).length === 0) {
        state = searchProjects(state)
        const best = [...state.offers].sort((a, b) => b.reward / b.requiredWork - a.reward / a.requiredWork)[0]
        if (best) state = acceptProject(state, best.id)
      }
      const current = state.projects.find(isProjectActive)
      if (current) {
        state = setProjectPolicy(state, current.id, policy)
        state = setProjectOvertime(state, current.id, overtime)
        for (const person of state.employees.filter((employee) =>
          !employee.assignedProjectId && employee.role !== 'sales' && !employee.training)) {
          state = assignEmployee(state, current.id, person.id)
        }
      }
      state = step(state)
    }
    return state
  }

  it('休暇を買ってもデスマーチは儲からない（抜け道にならない）', () => {
    // 疲労を金で戻せても、休暇代と稼働の穴が残る。
    // 閾値によっては3年持つが、その場合も赤字で終わる（実測：閾値50で -277万）
    const outcomes = [50, 60, 70, 80].map((threshold) => playWithVacations('balanced', 'death_march', threshold))

    for (const bought of outcomes) {
      expect(bought.totalRevenue - bought.totalExpense).toBeLessThan(0)
    }
    // 大半は資金が尽きる
    expect(outcomes.filter((bought) => bought.gameOverReason === '月末の支払いができず倒産しました。').length)
      .toBeGreaterThanOrEqual(3)
  })

  it('残業なしで回していれば休暇は一度も要らない', () => {
    const withOption = playWithVacations('balanced', 'none', 80)
    const without = playThreeYears('balanced', 'none')

    // 疲労が閾値へ届かないので、休暇を選べても結果が変わらない
    expect(withOption.totalRevenue - withOption.totalExpense)
      .toBe(without.totalRevenue - without.totalExpense)
  })

  it('標準・残業なしで堅実に回せば、3年を完走して黒字になる', () => {
    const result = playThreeYears('balanced', 'none')

    expect(result.gameOverReason).toBe('3年間の経営を完走しました。')
    expect(result.totalRevenue - result.totalExpense).toBeGreaterThan(0)
    expect(result.results.delivered).toBeGreaterThan(10)
  })

  it('残業なしを選べば、稼働し続けても疲労は蓄積しない', () => {
    const result = playThreeYears('balanced', 'none')

    expect(Math.max(...result.employees.map((employee) => employee.fatigue))).toBeLessThan(20)
  })

  it('適度な残業は続けられるが、利益は残業なしより小さくなる', () => {
    const none = playThreeYears('balanced', 'none')
    const moderate = playThreeYears('balanced', 'moderate')

    expect(moderate.gameOverReason).toBe('3年間の経営を完走しました。')
    expect(moderate.totalRevenue - moderate.totalExpense)
      .toBeLessThan((none.totalRevenue - none.totalExpense) * 0.85)
  })

  it('デスマーチを続けると社員が次々と辞め、会社が持たない', () => {
    const none = playThreeYears('balanced', 'none')
    const marched = playThreeYears('balanced', 'death_march')

    expect(none.employees).toHaveLength(10)
    // 10人中8人以上が辞め、会社として立ち行かなくなる
    expect(marched.employees.length).toBeLessThan(3)
    expect(marched.totalRevenue - marched.totalExpense)
      .toBeLessThan((none.totalRevenue - none.totalExpense) * 0.2)
  })

  it('研修に投資しすぎると資金が尽きて倒産する（負け筋の存在）', () => {
    let state = createInitialState()
    let guard = 0
    while (!state.gameOverReason && guard++ < 200) {
      // 稼働させず、手が空いた技術者を延々と研修へ送り続ける
      for (const person of state.employees.filter((employee) => employee.role === 'engineer' && !employee.training)) {
        state = startTraining(state, person.id, 'leadership')
      }
      state = advanceWeek(state)
    }

    expect(state.gameOverReason).toBe('月末の支払いができず倒産しました。')
    expect(state.week).toBeLessThan(60)
  })

  it('社員は3年間の稼働でレベルが伸びるが、上限には届かない', () => {
    const result = playThreeYears('balanced', 'none')
    const engineers = result.employees.filter((employee) => employee.role === 'engineer')
    const averageLevel = engineers.reduce((total, employee) => total + employee.level, 0) / engineers.length

    expect(averageLevel).toBeGreaterThan(3)
    expect(Math.max(...engineers.map((employee) => employee.level))).toBeLessThan(MAX_LEVEL)
  })

  it('品質優先は成長が最も速く、レベルで標準を上回る', () => {
    const balanced = playThreeYears('balanced', 'none')
    const quality = playThreeYears('quality', 'none')
    const averageLevel = (state: GameState) => {
      const engineers = state.employees.filter((employee) => employee.role === 'engineer')
      return engineers.reduce((total, employee) => total + employee.level, 0) / engineers.length
    }

    expect(averageLevel(quality)).toBeGreaterThan(averageLevel(balanced))
  })

  it('品質優先は進捗が遅く、こなせる案件数が減る', () => {
    const balanced = playThreeYears('balanced', 'none')
    const quality = playThreeYears('quality', 'none')

    // 利益の順位はイベント次第で入れ替わるが、進捗×0.85 の分だけ納品数は必ず減る
    expect(quality.results.delivered).toBeLessThan(balanced.results.delivered)
    expect(quality.totalRevenue - quality.totalExpense).toBeGreaterThan(0)
  })

  it('どの開発方針でも、単独では必ず失敗するものは無い', () => {
    for (const policy of ['speed', 'balanced', 'quality'] as DevelopmentPolicy[]) {
      const result = playThreeYears(policy, 'none')
      expect(result.results.delivered).toBeGreaterThan(0)
    }
  })
})

describe('休暇', () => {
  /** 疲労させた社員を1人だけ作る */
  const tiredState = (fatigue: number) => {
    const base = createInitialState(1)
    return {
      ...base,
      employees: base.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, fatigue }
        : employee),
    }
  }
  const emp = (state: GameState) => state.employees.find((employee) => employee.id === 'emp-001')!

  it('1週で待機の4週分を超えて回復する', () => {
    const state = startTraining(tiredState(90), 'emp-001', 'vacation')
    expect(emp(state).training).toEqual({ program: 'vacation', remainingWeeks: 1 })

    const after = advanceWeek(state)

    // 週次回復8 + 休暇25 = 33。待機で放置した場合の8とは別物であること
    expect(emp(after).fatigue).toBe(90 - WEEKLY_FATIGUE_RECOVERY - TRAINING_PROGRAMS.vacation.fatigueRelief)
    expect(emp(after).training).toBeNull()
    expect(emp(advanceWeek(tiredState(90))).fatigue).toBe(90 - WEEKLY_FATIGUE_RECOVERY)
  })

  it('費用を取り、資金が足りなければ実行しない', () => {
    const rich = tiredState(50)
    expect(startTraining(rich, 'emp-001', 'vacation').cash).toBe(rich.cash - TRAINING_PROGRAMS.vacation.cost)

    const poor = { ...rich, cash: 1000 }
    expect(startTraining(poor, 'emp-001', 'vacation')).toBe(poor)
  })

  it('疲労0の社員には付与できない', () => {
    const fresh = tiredState(0)
    expect(trainingImprovesEmployee(emp(fresh), 'vacation')).toBe(false)
    expect(startTraining(fresh, 'emp-001', 'vacation')).toBe(fresh)
  })

  it('疲労を0より下へは進めない', () => {
    const after = advanceWeek(startTraining(tiredState(5), 'emp-001', 'vacation'))
    expect(emp(after).fatigue).toBe(0)
  })

  it('職種を問わず付与できる', () => {
    for (const role of ['engineer', 'sales', 'pm'] as const) {
      expect(availableTrainingPrograms(role)).toContain('vacation')
    }
  })

  it('案件に参画中の社員には付与できない', () => {
    const base = tiredState(80)
    const started = acceptProject(base, base.offers[0].id)
    const assigned = assignEmployee(started, started.projects[0].id, 'emp-001')

    expect(startTraining(assigned, 'emp-001', 'vacation')).toBe(assigned)
  })
})

describe('休暇と満足度', () => {
  const tired = (fatigue: number, satisfaction: number) => {
    const base = createInitialState(1)
    return {
      ...base,
      employees: base.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, fatigue, satisfaction }
        : employee),
    }
  }
  const emp = (state: GameState) => state.employees.find((employee) => employee.id === 'emp-001')!

  it('休暇は体力を戻すが、士気は研修ほど戻さない', () => {
    const start = tired(90, 30)
    const rested = advanceWeek(startTraining(start, 'emp-001', 'vacation'))
    // リーダー研修は3週なので、同じ週数だけ進めて比較する
    let trained = startTraining(start, 'emp-001', 'leadership')
    for (let i = 0; i < 3; i += 1) trained = advanceWeek(trained)

    // 疲労は休暇のほうが速く戻る（1週で33、研修は3週かけて24）
    expect(emp(rested).fatigue).toBeLessThan(emp(trained).fatigue)
    // 満足度は研修のほうが上。休暇に一度きりの加点は無い
    expect(emp(rested).satisfaction).toBeLessThan(emp(trained).satisfaction)
  })

  it('毎週の休暇で満足度を積み増せない', () => {
    // 研修と同じ一度きり加点を付けると、1週で終わる休暇では毎週入り、
    // 「酷使して毎週休ませる」が成立してしまう。加点が無いことを固定する
    let state = tired(100, 40)
    for (let i = 0; i < 6; i += 1) {
      state = advanceWeek(startTraining(state, 'emp-001', 'vacation'))
    }

    expect(emp(state).satisfaction).toBeLessThanOrEqual(SATISFACTION_EFFECTS.vacationTarget + 1)
  })
})

describe('銀行融資', () => {
  /** レベル2の会社を作る。融資はレベル2以上でしか受けられない */
  const leveledUp = (): GameState => ({ ...createInitialState(1), companyLevel: 2 })
  const emp = (state: GameState) => state.employees.find((employee) => employee.id === 'emp-001')!

  it('レベル1の会社には貸さない', () => {
    const initial = createInitialState(1)

    expect(loanLimit(initial)).toBe(0)
    expect(borrowableAmount(initial)).toBe(0)
    expect(borrowMoney(initial, 1_000_000)).toBe(initial)
  })

  it('上限は月次固定費の1.5倍', () => {
    const state = leveledUp()

    expect(loanLimit(state)).toBe(Math.round(monthlyFixedCost(state) * LOAN.limitMultiplier))
  })

  it('上限を超える借入はできず、上限までなら借りられる', () => {
    const state = leveledUp()
    const limit = loanLimit(state)

    expect(borrowMoney(state, limit + 1)).toBe(state)
    const borrowed = borrowMoney(state, limit)
    expect(borrowed.cash).toBe(state.cash + limit)
    expect(borrowed.loan).toEqual({ principal: limit, totalBorrowed: limit, totalInterest: 0 })
    // 使い切ったら追加では借りられない
    expect(borrowableAmount(borrowed)).toBe(0)
    expect(borrowMoney(borrowed, 1)).toBe(borrowed)
  })

  it('好きな額をいつでも繰上返済できる', () => {
    const borrowed = borrowMoney(leveledUp(), 3_000_000)

    const partly = repayLoan(borrowed, 1_000_000)
    expect(partly.loan.principal).toBe(2_000_000)
    expect(partly.cash).toBe(borrowed.cash - 1_000_000)
    // 借入枠は返した分だけ戻る
    expect(borrowableAmount(partly)).toBe(borrowableAmount(borrowed) + 1_000_000)

    // 残債を超えて払っても、超過分は取られない
    const fully = repayLoan(partly, 99_000_000)
    expect(fully.loan.principal).toBe(0)
    expect(fully.cash).toBe(partly.cash - 2_000_000)
  })

  it('手元資金を超える返済はできない', () => {
    const borrowed = { ...borrowMoney(leveledUp(), 3_000_000), cash: 500_000 }

    const paid = repayLoan(borrowed, 3_000_000)

    expect(paid.cash).toBe(0)
    expect(paid.loan.principal).toBe(2_500_000)
  })

  it('月末に利息と元本を引かれ、残債が減る', () => {
    let state = borrowMoney(leveledUp(), 6_000_000)
    const expected = monthlyLoanPayment(state.loan)
    expect(expected.interest).toBe(180_000) // 600万 × 3%

    // 月末は4週ごと
    for (let i = 0; i < 4; i += 1) state = advanceWeek(state)

    expect(state.loan.principal).toBe(6_000_000 - expected.principal)
    expect(state.loan.totalInterest).toBe(expected.interest)
    expect(state.loan.totalBorrowed).toBe(6_000_000)
  })

  it('残債があるうちは引っ越しも昇格もできない', () => {
    const borrowed = borrowMoney(leveledUp(), 1_000_000)

    expect(officeMoveStatus(borrowed).blockers.some((blocker) => blocker.includes('残債'))).toBe(true)
    expect(moveOffice(borrowed)).toBe(borrowed)

    // 昇格条件を満たした社員でも、返済中は昇格できない
    const ready = {
      ...borrowed,
      employees: borrowed.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, level: CAREER.requiredLevel, skills: { ...employee.skills, data: CAREER.requiredSkill } }
        : employee),
    }
    expect(availableSpecialties(emp(ready))).toContain('data')
    expect(promoteEmployee(ready, 'emp-001', 'data')).toBe(ready)
    // 完済すれば昇格できる
    expect(promoteEmployee(repayLoan(ready, 1_000_000), 'emp-001', 'data')).not.toBe(ready)
  })

  it('返せなければ従来どおり月末に倒産する', () => {
    // 借入上限まで借りたうえで、返済も固定費も払えない状態にする
    const broke = { ...borrowMoney(leveledUp(), 5_000_000), cash: 100_000 }

    let state = broke
    for (let i = 0; i < 4; i += 1) state = advanceWeek(state)

    expect(state.gameOverReason).toBe('月末の支払いができず倒産しました。')
  })

  it('決着後は借入も返済もできない', () => {
    const over = { ...borrowMoney(leveledUp(), 1_000_000), gameOverReason: '倒産' }

    expect(borrowMoney(over, 100_000)).toBe(over)
    expect(repayLoan(over, 100_000)).toBe(over)
  })

  it('0以下や不正な額は無視する', () => {
    const state = leveledUp()

    for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(borrowMoney(state, amount)).toBe(state)
      expect(repayLoan(borrowMoney(state, 1_000_000), amount).loan.principal).toBe(1_000_000)
    }
  })
})

describe('融資のバランス', () => {
  /** レベル2・資金ショート寸前の会社。月末の固定費を払えない */
  const nearDefault = (): GameState => {
    const base = { ...createInitialState(1), companyLevel: 2 }
    return { ...base, cash: 1_000_000 }
  }
  const runMonth = (state: GameState): GameState => {
    let current = state
    for (let i = 0; i < 4; i += 1) current = advanceWeek(current)
    return current
  }

  it('借りれば資金ショートを1か月は越えられる', () => {
    const broke = nearDefault()

    expect(runMonth(broke).gameOverReason).toBe('月末の支払いができず倒産しました。')
    expect(runMonth(borrowMoney(broke, borrowableAmount(broke))).gameOverReason).toBeNull()
  })

  it('埋められるのは1か月分の穴だけで、稼げなければ翌月に倒産する', () => {
    // 借りたうえで案件を取らず、収入ゼロのまま2か月進める
    const rescued = runMonth(borrowMoney(nearDefault(), borrowableAmount(nearDefault())))

    expect(runMonth(rescued).gameOverReason).toBe('月末の支払いができず倒産しました。')
  })

  it('利息の分だけ支出が増える', () => {
    const borrowed = borrowMoney({ ...createInitialState(1), companyLevel: 2 }, 6_000_000)
    const after = runMonth(borrowed)

    // 借入は収益ではないので売上には入らない。利息だけが支出に乗る
    expect(after.totalRevenue).toBe(borrowed.totalRevenue)
    expect(after.loan.totalInterest).toBeGreaterThan(0)
    expect(after.totalExpense - borrowed.totalExpense)
      .toBe(monthlyFixedCost(after) + monthlyLoanPayment(borrowed.loan).total)
  })
})

describe('入金の先送り（売掛金）', () => {
  /** 入金遅延イベントを発生させた状態を作る */
  const withDelayEvent = (): GameState => ({
    ...createInitialState(1),
    week: 20,
    pendingEvent: { eventId: 'payment_delay', targetProjectId: null, targetEmployeeId: null, text: '' },
  })

  it('了承すると現金は減るが、4週後に同額が戻る', () => {
    const before = withDelayEvent()
    const accepted = resolveEvent(before, 0)

    expect(accepted.cash).toBe(before.cash - 1_800_000)
    expect(accepted.receivables).toEqual([
      { dueWeek: before.week + DEFERRED_CASH_WEEKS, amount: 1_800_000, label: '入金の遅延' },
    ])

    // 期日まで進めると入金される
    let state = accepted
    for (let i = 0; i < DEFERRED_CASH_WEEKS; i += 1) state = step(state)

    expect(state.receivables).toEqual([])
    // 週送りの収支があるため、差額そのものではなく「受け取った事実」を見る
    expect(state.logs.some((log) => log.includes('遅れていた入金'))).toBe(true)
  })

  it('先送りは損失ではないので、支出には計上しない', () => {
    const before = withDelayEvent()
    const accepted = resolveEvent(before, 0)

    expect(accepted.totalExpense).toBe(before.totalExpense)
  })

  it('断れば現金は動かず、評判だけ下がる', () => {
    const before = withDelayEvent()
    const refused = resolveEvent(before, 1)

    expect(refused.cash).toBe(before.cash)
    expect(refused.receivables).toEqual([])
    expect(refused.reputation).toBe(before.reputation - 3)
  })

  it('入金前に資金が尽きれば倒産する（凌げなければ意味がない）', () => {
    // 月末の固定費を払えない状態で先送りを了承する
    const broke = { ...withDelayEvent(), cash: 4_000_000 }
    let state = resolveEvent(broke, 0)
    for (let i = 0; i < DEFERRED_CASH_WEEKS; i += 1) state = step(state)

    expect(state.gameOverReason).toBe('月末の支払いができず倒産しました。')
  })

  it('入金は月末の支払いより先に入る', () => {
    // 期日と月末が重なる週でも、入金を原資に支払える
    const base = { ...createInitialState(1), week: 20, cash: 3_000_000 }
    const withDue = { ...base, receivables: [{ dueWeek: 21, amount: 8_000_000, label: 'テスト' }] }

    expect(advanceWeek(base).cash).toBeLessThan(advanceWeek(withDue).cash)
    expect(advanceWeek(withDue).receivables).toEqual([])
  })
})

describe('採用候補の人数', () => {
  it('会社レベルに応じて増える', () => {
    // 必要人数（12→21→35→56人）に対して、月3人固定では追いつかない
    expect([1, 2, 3, 4, 5].map(candidateCount)).toEqual([3, 5, 7, 9, 11])
  })

  it('創業時は3人のまま', () => {
    expect(createInitialState(1).candidates).toHaveLength(3)
  })

  it('月末の入れ替えで、そのときのレベルの人数になる', () => {
    // 第4週の週送りで採用市場が更新される
    let state: GameState = { ...createInitialState(1), companyLevel: 3, week: 4 }
    state = advanceWeek(state)

    expect(state.candidates).toHaveLength(candidateCount(3))
    // IDは重複しない
    expect(new Set(state.candidates.map((candidate) => candidate.id)).size).toBe(state.candidates.length)
  })

  it('増えた候補も採用でき、席数の上限は効く', () => {
    const base: GameState = { ...createInitialState(1), companyLevel: 3, week: 4 }
    const refreshed = advanceWeek(base)
    const before = refreshed.employees.length

    const hired = hireCandidate(refreshed, refreshed.candidates[refreshed.candidates.length - 1].id)

    expect(hired.employees).toHaveLength(before + 1)
    expect(hired.employees.length).toBeLessThanOrEqual(officeCapacity(hired.companyLevel))
  })
})

describe('上場（IPO）', () => {
  /** 上場条件を満たした Lv5 の会社 */
  const listable = (over: Partial<GameState> = {}): GameState => {
    const base = createInitialState(1)
    return {
      ...base, week: 100, companyLevel: 5, reputation: 82, technicalDebt: 22,
      totalRevenue: 2_400_000_000, totalExpense: 1_700_000_000, cash: 300_000_000,
      employees: Array.from({ length: 60 }, (_, index) => ({ ...base.employees[0], id: `e${index}`, satisfaction: 84 })),
      results: { ...base.results, delivered: 70, failed: 3, peakEmployees: 62 },
      ...over,
    }
  }

  it('条件を満たさなければ上場できない', () => {
    for (const [over, expected] of [
      [{ companyLevel: 4 }, '会社レベル'],
      [{ reputation: 50 }, '評判'],
      [{ totalRevenue: 500_000_000 }, '累計売上'],
      [{ results: { ...createInitialState(1).results, delivered: 70, failed: 30 } }, '失敗案件'],
    ] as const) {
      const state = listable(over)
      const status = ipoStatus(state)

      expect(status.blockers.some((blocker) => blocker.includes(expected)), status.blockers.join(',')).toBe(true)
      expect(goPublic(state)).toBe(state)
    }
  })

  it('借入は残っていてよいが、重すぎると上場できない', () => {
    const light = listable({ loan: { principal: monthlyFixedCost(listable()) * 2, totalBorrowed: 0, totalInterest: 0 } })
    const heavy = listable({ loan: { principal: monthlyFixedCost(listable()) * 5, totalBorrowed: 0, totalInterest: 0 } })

    expect(ipoStatus(light).blockers).toEqual([])
    expect(ipoStatus(heavy).blockers.some((blocker) => blocker.includes('借入残債'))).toBe(true)
  })

  it('上場すると資金を調達し、株式数が希薄化する', () => {
    const before = listable()
    const raise = ipoStatus(before).raise
    const after = goPublic(before)

    expect(raise).toBe(Math.round(fairMarketCap(before) * IPO.raiseRatio))
    expect(after.cash).toBe(before.cash + raise)
    expect(after.ipo?.shares).toBe(Math.round(IPO.shares * (1 + IPO.raiseRatio)))
    expect(after.ipo?.raised).toBe(raise)
  })

  it('上場直後の株価は理論値と釣り合う（発行で自動的に下がらない）', () => {
    // 調達した現金を企業価値に含めていないと、希薄化した分だけ理論値割れが確定する
    const after = goPublic(listable())
    const fairPrice = fairMarketCap(after) / after.ipo!.shares

    expect(Math.abs(fairPrice - after.ipo!.offerPrice) / after.ipo!.offerPrice).toBeLessThan(0.02)
  })

  it('借入は時価総額を押し下げる', () => {
    const noDebt = fairMarketCap(listable())
    const withDebt = fairMarketCap(listable({ loan: { principal: 100_000_000, totalBorrowed: 100_000_000, totalInterest: 0 } }))

    expect(noDebt - withDebt).toBe(100_000_000)
  })

  it('株価は毎週動き、同じ状態からは同じ値動きになる', () => {
    const listed = goPublic(listable())
    const a = step(listed)
    const b = step(listed)

    expect(a.ipo?.sharePrice).toBe(b.ipo?.sharePrice)
    expect(a.ipo?.sharePrice).not.toBe(listed.ipo?.sharePrice)
  })

  it('上昇確率は週の成績で条件付けられている', () => {
    // 20週の値動きを比べても乱数に埋もれるため、確率そのものを測る
    const listed = goPublic(listable())
    const upRate = (signal: { failedThisWeek: number; resignedThisWeek: number; overdueThisWeek: number }) => {
      let rng = listed.rng
      let ups = 0
      for (let i = 0; i < 400; i += 1) {
        const next = nextSharePrice(listed, listed.ipo!, signal, rng)
        if (next.sharePrice > listed.ipo!.sharePrice) ups += 1
        rng = next.rng
      }
      return ups / 400
    }

    const calm = upRate({ failedThisWeek: 0, resignedThisWeek: 0, overdueThisWeek: 0 })
    const rough = upRate({ failedThisWeek: 2, resignedThisWeek: 3, overdueThisWeek: 4 })

    expect(rough).toBeLessThan(calm - 0.2)
  })

  it('理論値より安ければ上がりやすい（平均回帰）', () => {
    const listed = goPublic(listable())
    const upRate = (sharePrice: number) => {
      let rng = listed.rng
      let ups = 0
      for (let i = 0; i < 400; i += 1) {
        const next = nextSharePrice(listed, { ...listed.ipo!, sharePrice }, { failedThisWeek: 0, resignedThisWeek: 0, overdueThisWeek: 0 }, rng)
        if (next.sharePrice > sharePrice) ups += 1
        rng = next.rng
      }
      return ups / 400
    }

    const cheap = upRate(Math.round(listed.ipo!.offerPrice * 0.6))
    const expensive = upRate(Math.round(listed.ipo!.offerPrice * 1.6))

    expect(cheap).toBeGreaterThan(0.6)
    expect(expensive).toBeLessThan(0.4)
  })

  it('公開価格を大きく割り込むと上場廃止になる', () => {
    const listed = goPublic(listable())
    const crashed: GameState = {
      ...listed,
      // 理論値を大きく下回らせる
      totalExpense: listed.totalRevenue + 1_000_000_000,
      cash: 1_000_000,
      ipo: { ...listed.ipo!, sharePrice: Math.round(listed.ipo!.offerPrice * 0.26) },
    }
    const after = advanceWeek(crashed)

    expect(after.ipo).toBeNull()
    expect(after.logs.some((log) => log.includes('上場廃止'))).toBe(true)
  })

  it('上場したまま完走すると専用エンディングになる', () => {
    const listed = goPublic(listable())
    const done: GameState = { ...listed, week: 145, gameOutcome: 'completed', gameOverReason: '3年間の経営を完走しました。' }
    const ending = resolveEnding(done)

    expect(ending.id).toBe('publicCompany')
    expect(ending.summary.marketCap).toBe(listed.ipo!.sharePrice * listed.ipo!.shares)
    // 未上場なら時価総額は0で、別のエンディングになる
    expect(resolveEnding({ ...done, ipo: null }).id).not.toBe('publicCompany')
  })

  it('時価総額と株価の伸びがスコアに乗る', () => {
    const listed = goPublic(listable())
    const done: GameState = { ...listed, week: 145, gameOutcome: 'completed', gameOverReason: '3年間の経営を完走しました。' }
    const doubled: GameState = { ...done, ipo: { ...listed.ipo!, sharePrice: listed.ipo!.offerPrice * 2, peakPrice: listed.ipo!.offerPrice * 2 } }

    expect(resolveEnding(doubled).summary.score).toBeGreaterThan(resolveEnding(done).summary.score)
    expect(resolveEnding(done).summary.score).toBeGreaterThan(resolveEnding({ ...done, ipo: null }).summary.score)
  })
})

describe('専門職の定員', () => {
  it('最大レベルでは撤廃される', () => {
    expect(specialistCapacity(1)).toBe(1)
    expect(specialistCapacity(4)).toBe(7)
    // 実力があるのに会社都合で名乗れないのは不自然。昇給が経済的な歯止めになる
    expect(specialistCapacity(5)).toBe(Number.POSITIVE_INFINITY)
  })

  it('Lv5なら定員を超えて昇格できる', () => {
    const base = createInitialState(1)
    const ready: GameState = {
      ...base,
      companyLevel: 5,
      employees: Array.from({ length: 14 }, (_, index) => ({
        ...base.employees[0], id: `e${index}`, role: 'engineer' as const, level: CAREER.requiredLevel,
        skills: { ...base.employees[0].skills, data: CAREER.requiredSkill }, specialty: null,
      })),
      cash: 500_000_000,
    }

    let state = ready
    for (const employee of ready.employees) state = promoteEmployee(state, employee.id, 'data')

    // Lv5 の旧定員は11人。全14人が昇格できる
    expect(specialistCount(state)).toBe(14)
  })
})

describe('全社の技術的負債と社内改善', () => {
  const emp = (state: GameState, id = 'emp-001') => state.employees.find((employee) => employee.id === id)!
  /** 進行中案件を n 件抱えた状態 */
  const withProjects = (count: number, projectDebt: number): GameState => {
    let state = createInitialState(1)
    for (const offer of state.offers.slice(0, count)) state = acceptProject(state, offer.id)
    return {
      ...state,
      projects: state.projects.map((project) => ({ ...project, status: 'development' as const, technicalDebt: projectDebt })),
    }
  }

  it('負債の流入は案件数に比例する（規模が大きいほど溜まる）', () => {
    expect(companyDebtInflow(withProjects(1, 20).projects)).toBeCloseTo(20 * COMPANY_DEBT.inflowRate, 5)
    expect(companyDebtInflow(withProjects(4, 20).projects)).toBeCloseTo(80 * COMPANY_DEBT.inflowRate, 5)
  })

  it('閾値までは無害で、超えると進捗と品質が落ちる', () => {
    expect(companyDebtProgressModifier(COMPANY_DEBT.penaltyThreshold)).toBe(1)
    expect(companyDebtQualityPenalty(COMPANY_DEBT.penaltyThreshold)).toBe(0)
    expect(companyDebtProgressModifier(100)).toBeLessThan(0.6)
    expect(companyDebtQualityPenalty(100)).toBeGreaterThan(5)
    // 下限は設けてある（進捗が0になって詰まないように）
    expect(companyDebtProgressModifier(1000)).toBe(0.5)
  })

  it('社内改善に就けると毎週負債が減る', () => {
    const base = { ...withProjects(4, 30), technicalDebt: 60 }
    const withoutFix = advanceWeek(base)
    const withFix = advanceWeek(assignRefactoring(base, 'emp-001'))

    expect(withoutFix.technicalDebt).toBeGreaterThan(base.technicalDebt)
    expect(withFix.technicalDebt).toBeLessThan(withoutFix.technicalDebt)
    expect(refactoringPower(withFix.employees)).toBe(emp(base).level * COMPANY_DEBT.reductionPerLevel)
  })

  it('社内改善中は案件へ配置できず、研修にも出せない', () => {
    const state = assignRefactoring(createInitialState(1), 'emp-001')
    const started = acceptProject(state, state.offers[0].id)

    expect(isAvailableForAssignment(emp(state))).toBe(false)
    expect(assignEmployee(started, started.projects[0].id, 'emp-001')).toBe(started)
    expect(startTraining(state, 'emp-001', 'web')).toBe(state)
  })

  it('社内改善は仕事なので、干されている扱いにならない', () => {
    let state = assignRefactoring(createInitialState(1), 'emp-001')
    for (let i = 0; i < 6; i += 1) state = step(state)

    expect(emp(state).idleWeeks).toBe(0)
    // 待機し続けた社員より満足度が高い
    expect(emp(state).satisfaction).toBeGreaterThan(emp(state, 'emp-002').satisfaction)
    // 経験値も入る
    expect(emp(state).experience).toBeGreaterThan(0)
  })

  it('営業は社内改善に就けない', () => {
    const state = createInitialState(1)
    expect(assignRefactoring(state, 'emp-004')).toBe(state)
  })

  it('社内改善から待機へ戻せる', () => {
    const assigned = assignRefactoring(createInitialState(1), 'emp-001')
    const released = leaveRefactoring(assigned, 'emp-001')

    expect(emp(released).internalWork).toBeNull()
    expect(isAvailableForAssignment(emp(released))).toBe(true)
  })
})

describe('技術的負債のバランス', () => {
  /** maxProjects 件まで抱え、refactorers 人を社内改善に置いて3年回す */
  const playAtScale = (maxProjects: number, refactorers: number): GameState => {
    let state = createInitialState()
    let guard = 0
    while (!state.gameOverReason && guard++ < 200) {
      if (state.employees.length < officeCapacity(state.companyLevel) && state.candidates.length > 0
        && state.cash > monthlyFixedCost(state) * 3) {
        state = hireCandidate(state, state.candidates[0].id)
      }
      if (officeMoveStatus(state).blockers.length === 0) state = moveOffice(state)

      const onRefactor = state.employees.filter((employee) => employee.internalWork === 'refactoring').length
      if (onRefactor < refactorers) {
        const free = state.employees.filter((employee) =>
          !employee.assignedProjectId && !employee.training && !employee.internalWork && employee.role === 'engineer')
        for (const person of free.slice(0, refactorers - onRefactor)) state = assignRefactoring(state, person.id)
      }

      const freeEngineers = state.employees.filter((employee) =>
        !employee.assignedProjectId && !employee.training && !employee.internalWork && employee.role !== 'sales').length
      const active = state.projects.filter(isProjectActive).length
      const room = Math.min(maxProjects, active + Math.floor(freeEngineers / 3)) - active
      if (room > 0) {
        state = searchProjects(state)
        for (const offer of [...state.offers].sort((a, b) => b.reward / b.requiredWork - a.reward / a.requiredWork).slice(0, room)) {
          state = acceptProject(state, offer.id)
        }
      }
      for (const project of state.projects.filter(isProjectActive)) {
        state = setProjectPolicy(state, project.id, 'balanced')
        state = setProjectOvertime(state, project.id, 'none')
      }
      const running = state.projects.filter(isProjectActive)
      let index = 0
      for (const person of state.employees.filter((employee) =>
        !employee.assignedProjectId && employee.role !== 'sales' && !employee.training && !employee.internalWork)) {
        const target = running[index++ % Math.max(1, running.length)]
        if (target) state = assignEmployee(state, target.id, person.id)
      }
      state = step(state)
    }
    return state
  }

  it('1件へ集中している限り負債は溜まらない（序盤の難度を上げない）', () => {
    const focused = playThreeYears('balanced', 'none')

    expect(focused.technicalDebt).toBeLessThan(COMPANY_DEBT.penaltyThreshold)
    expect(focused.gameOverReason).toBe('3年間の経営を完走しました。')
  })

  it('多件数を抱えて負債を放置すると、利益が大きく落ちる', () => {
    const ignored = playAtScale(4, 0)
    const managed = playAtScale(4, 2)

    // 放置すると負債が上限に張り付く
    expect(ignored.technicalDebt).toBeGreaterThan(90)
    expect(managed.technicalDebt).toBeLessThan(COMPANY_DEBT.penaltyThreshold)
    // 2人を社内改善へ回すだけで利益が数倍になる
    expect(managed.totalRevenue - managed.totalExpense)
      .toBeGreaterThan((ignored.totalRevenue - ignored.totalExpense) * 3)
  })

  it('抱えすぎて負債を放置すると倒産する', () => {
    const overloaded = playAtScale(8, 0)

    expect(overloaded.gameOverReason).toBe('月末の支払いができず倒産しました。')
    expect(overloaded.technicalDebt).toBeGreaterThan(90)
  })
})

describe('疲労は整数で持つ', () => {
  it('どの経路を通っても小数にならない', () => {
    // PM の軽減（レベル×0.6）やムードメーカーで小数になり、画面に 86.40000000000002 と出ていた
    let state = createInitialState(1)
    state = acceptProject(state, state.offers[0].id)
    for (const employee of state.employees.filter((person) => person.role !== 'sales').slice(0, 5)) {
      state = assignEmployee(state, state.projects[0].id, employee.id)
    }
    state = setProjectOvertime(state, state.projects[0].id, 'moderate')

    for (let i = 0; i < 30; i += 1) {
      if (state.projects.filter(isProjectActive).length === 0) {
        state = searchProjects(state)
        state = acceptProject(state, state.offers[0].id)
      }
      const current = state.projects.find(isProjectActive)
      if (current) {
        state = setProjectOvertime(state, current.id, 'moderate')
        for (const employee of state.employees.filter((person) =>
          !person.assignedProjectId && person.role !== 'sales' && !person.training)) {
          state = assignEmployee(state, current.id, employee.id)
        }
      }
      state = step(state)
      for (const employee of state.employees) {
        expect(Number.isInteger(employee.fatigue), `${employee.name} の疲労が ${employee.fatigue}`).toBe(true)
      }
    }
    // 実際に疲労が動いていることも確かめる（全員0のまま通っても意味がない）
    expect(Math.max(...state.employees.map((employee) => employee.fatigue))).toBeGreaterThan(20)
  })

  it('満足度とスキルは小数のまま保つ', () => {
    // 満足度は目標値との差×0.08、スキルは週0.8。整数に丸めると
    // 目標の手前で凍結したり、成長が0.8→1に加速して balance が変わる
    let state = createInitialState(1)
    state = acceptProject(state, state.offers[0].id)
    for (const employee of state.employees.filter((person) => person.role === 'engineer')) {
      state = assignEmployee(state, state.projects[0].id, employee.id)
    }
    for (let i = 0; i < 10; i += 1) state = step(state)

    expect(state.employees.some((employee) => !Number.isInteger(employee.satisfaction))).toBe(true)
    // 案件の要求を満たしている社員は伸びないため、全体で1つでも小数があればよい
    const anyFractionalSkill = state.employees.some((employee) =>
      SKILL_KEYS.some((skill) => !Number.isInteger(employee.skills[skill])))
    expect(anyFractionalSkill).toBe(true)
  })
})

describe('無料の回復と有料の休暇', () => {
  it('イベントで無料に回復できる量は、有料の休暇より小さい', () => {
    // データ側を触ったときに、有料の手段が無意味にならないよう固定する
    const paid = WEEKLY_FATIGUE_RECOVERY + TRAINING_PROGRAMS.vacation.fatigueRelief
    const freeRecovery = (eventId: string) => {
      const event = findEvent(eventId)
      if (!event) throw new Error(`${eventId} が見つかりません`)
      return Math.max(...event.choices.map((choice) => Math.max(
        0,
        ...choice.effects
          .filter((effect) => effect.type === 'employeeFatigue' || effect.type === 'teamFatigue' || effect.type === 'allFatigue')
          .map((effect) => -effect.value),
      )))
    }

    expect(freeRecovery('burnout_risk')).toBeLessThan(paid)
  })

  it('どのイベントも、有料の休暇を超える疲労回復を配らない', () => {
    const paid = WEEKLY_FATIGUE_RECOVERY + TRAINING_PROGRAMS.vacation.fatigueRelief
    for (const event of gameEvents) {
      for (const choice of event.choices) {
        for (const effect of choice.effects) {
          if (!['employeeFatigue', 'teamFatigue', 'allFatigue'].includes(effect.type)) continue
          expect(-effect.value, `${event.id} / ${choice.label}`).toBeLessThan(paid)
        }
      }
    }
  })
})
