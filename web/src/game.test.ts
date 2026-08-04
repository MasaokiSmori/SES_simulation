import { describe, expect, it } from 'vitest'
import {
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
    state = advanceWeek(state)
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
    expect(next.cashHistory.at(-1)).toBe(next.cash)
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

    expect(next.projects[0].status).toBe('completed')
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
    const novices = engineers.map((employee) => ({ ...employee, level: 1, skills: { web: 10, mobile: 0, infrastructure: 10 } }))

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

  it('研修中の社員は案件へ配置できない', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const training = startTraining(accepted, 'emp-003', 'web')

    const next = assignEmployee(training, training.projects[0].id, 'emp-003')

    expect(next).toBe(training)
  })

  it('稼働中の社員や資金不足では研修を開始できない', () => {
    const accepted = acceptProject(createInitialState(), 'offer-0')
    const assigned = assignEmployee(accepted, accepted.projects[0].id, 'emp-003')
    expect(startTraining(assigned, 'emp-003', 'web')).toBe(assigned)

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
      state = advanceWeek({
        ...state,
        cash: 100_000_000,
        gameOverReason: null,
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

    expect(next.projects[0].status).toBe('failed')
    expect(next.employees.find((employee) => employee.id === 'emp-001')?.assignedProjectId).toBeNull()
  })
})

/**
 * 3年間プレイした結果が、勝ち筋・負け筋の両方を保っていることを検証する。
 * 数式の変更でバランスが片側へ振り切れた場合に検出するための回帰テスト。
 */
describe('バランス回帰', () => {
  it('標準・残業なしで堅実に回せば、3年を完走して黒字になる', () => {
    const result = playThreeYears('balanced', 'none')

    expect(result.gameOverReason).toBe('3年間の経営を完走しました。')
    expect(result.totalRevenue - result.totalExpense).toBeGreaterThan(0)
    expect(result.projects.filter((project) => project.status === 'completed').length).toBeGreaterThan(10)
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
    expect(marched.employees.length).toBeLessThan(5)
    expect(marched.gameOverReason).not.toBe('3年間の経営を完走しました。')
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

  it('品質優先は進捗が遅く、標準より利益が小さくなる', () => {
    const balanced = playThreeYears('balanced', 'none')
    const quality = playThreeYears('quality', 'none')

    expect(quality.totalRevenue - quality.totalExpense).toBeLessThan(balanced.totalRevenue - balanced.totalExpense)
    expect(quality.totalRevenue - quality.totalExpense).toBeGreaterThan(0)
  })

  it('どの開発方針でも、単独では必ず失敗するものは無い', () => {
    for (const policy of ['speed', 'balanced', 'quality'] as DevelopmentPolicy[]) {
      const result = playThreeYears(policy, 'none')
      expect(result.projects.filter((project) => project.status === 'completed').length).toBeGreaterThan(0)
    }
  })
})
