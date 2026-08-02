import { describe, expect, it } from 'vitest'
import { acceptProject, advanceWeek, assignEmployee, createInitialState, dismissEmployee, hireCandidate, searchProjects } from './game'

describe('会社経営のコアループ', () => {
  it('創業時は10人の初期チームで始まる', () => {
    const initial = createInitialState()

    expect(initial.employees).toHaveLength(10)
    expect(initial.officeCapacity).toBe(15)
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
    expect(next.employees[0].fatigue).toBeGreaterThan(0)
    expect(next.cashHistory.at(-1)).toBe(next.cash)
  })

  it('複数案件があっても、担当エンジニアの疲労は他案件によって回復しない', () => {
    const initial = createInitialState()
    const acceptedFirst = acceptProject(initial, initial.offers[0].id)
    const acceptedBoth = acceptProject(acceptedFirst, acceptedFirst.offers[0].id)
    const assigned = assignEmployee(acceptedBoth, acceptedBoth.projects[0].id, 'emp-001')

    const next = advanceWeek(assigned)

    expect(next.employees.find((employee) => employee.id === 'emp-001')?.fatigue).toBe(3)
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
