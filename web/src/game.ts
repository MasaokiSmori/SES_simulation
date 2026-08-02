export type Role = 'engineer' | 'sales' | 'pm'
export type ProjectStatus = 'offered' | 'accepted' | 'development' | 'at_risk' | 'completed' | 'failed'

export type Skills = Record<'web' | 'mobile' | 'infrastructure', number>

export type Employee = {
  id: string
  name: string
  role: Role
  level: number
  salary: number
  fatigue: number
  satisfaction: number
  skills: Skills
  traits: string[]
  assignedProjectId: string | null
}

export type Candidate = Omit<Employee, 'assignedProjectId'> & {
  joiningBonus: number
  hiringFee: number
}

export type Project = {
  id: string
  name: string
  category: string
  reward: number
  upfrontPayment: number
  requiredWork: number
  progress: number
  deadlineWeeks: number
  remainingWeeks: number
  recommendedPeople: number
  requiredSkills: Skills
  qualityRequirement: number
  quality: number
  technicalDebt: number
  clientSatisfaction: number
  reputationReward: number
  penalty: number
  status: ProjectStatus
}

export type GameState = {
  week: number
  cash: number
  totalRevenue: number
  totalExpense: number
  reputation: number
  technicalDebt: number
  officeCapacity: number
  employees: Employee[]
  offers: Project[]
  projects: Project[]
  candidates: Candidate[]
  cashHistory: number[]
  lastSalesWeek: number
  marketBatch: number
  logs: string[]
  gameOverReason: string | null
}

export const RENT_PER_MONTH = 200_000
export const CLOUD_COST_PER_ACTIVE_PROJECT = 10_000

const projectTemplates: Omit<Project, 'id' | 'progress' | 'remainingWeeks' | 'quality' | 'technicalDebt' | 'clientSatisfaction' | 'status'>[] = [
  {
    name: '物流会社の業務システム', category: '業務システム', reward: 4_200_000, upfrontPayment: 1_680_000,
    requiredWork: 320, deadlineWeeks: 14, recommendedPeople: 2,
    requiredSkills: { web: 60, mobile: 0, infrastructure: 35 }, qualityRequirement: 65,
    reputationReward: 6, penalty: 900_000,
  },
  {
    name: '老舗企業のクラウド移行', category: 'インフラ移行', reward: 5_600_000, upfrontPayment: 2_240_000,
    requiredWork: 420, deadlineWeeks: 16, recommendedPeople: 2,
    requiredSkills: { web: 20, mobile: 0, infrastructure: 75 }, qualityRequirement: 70,
    reputationReward: 8, penalty: 1_200_000,
  },
  {
    name: '地域スーパーECサイト開発', category: 'ECサイト', reward: 8_000_000, upfrontPayment: 3_200_000,
    requiredWork: 500, deadlineWeeks: 16, recommendedPeople: 3,
    requiredSkills: { web: 60, mobile: 0, infrastructure: 30 }, qualityRequirement: 60,
    reputationReward: 8, penalty: 1_500_000,
  },
]

const createOffer = (template: (typeof projectTemplates)[number], number: number): Project => ({
  ...template,
  id: `offer-${number}`,
  progress: 0,
  remainingWeeks: template.deadlineWeeks,
  quality: 50,
  technicalDebt: 0,
  clientSatisfaction: 50,
  status: 'offered',
})

const createSalesOffers = (state: GameState, salesPeople: Employee[]): Project[] => {
  const totalLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const offerCount = Math.min(6, 2 + salesPeople.length + Math.floor(totalLevel / 4))
  const rewardMultiplier = 1 + totalLevel * 0.025
  const upfrontMultiplier = 1 + totalLevel * 0.015

  return Array.from({ length: offerCount }, (_, index) => {
    const template = projectTemplates[(state.marketBatch + index) % projectTemplates.length]
    const offer = createOffer(template, state.marketBatch * 10 + index + 1)
    const variation = 1 + ((index % 3) - 1) * 0.04
    return {
      ...offer,
      name: index >= projectTemplates.length ? `${offer.name}（紹介案件）` : offer.name,
      reward: Math.round(offer.reward * rewardMultiplier * variation),
      upfrontPayment: Math.round(offer.upfrontPayment * upfrontMultiplier * variation),
    }
  })
}

const createCandidates = (): Candidate[] => [
  { id: 'candidate-001', name: '小林 陽介', role: 'engineer', level: 2, salary: 370_000, fatigue: 0, satisfaction: 72, skills: { web: 65, mobile: 25, infrastructure: 30 }, traits: ['新技術好き'], joiningBonus: 180_000, hiringFee: 120_000 },
  { id: 'candidate-002', name: '渡辺 彩', role: 'pm', level: 3, salary: 480_000, fatigue: 0, satisfaction: 74, skills: { web: 35, mobile: 20, infrastructure: 35 }, traits: ['メンター'], joiningBonus: 250_000, hiringFee: 150_000 },
  { id: 'candidate-003', name: '山本 直人', role: 'sales', level: 2, salary: 360_000, fatigue: 0, satisfaction: 68, skills: { web: 0, mobile: 0, infrastructure: 0 }, traits: ['交渉上手'], joiningBonus: 150_000, hiringFee: 100_000 },
]

export const createInitialState = (): GameState => ({
  week: 1,
  cash: 20_000_000,
  totalRevenue: 0,
  totalExpense: 0,
  reputation: 20,
  technicalDebt: 0,
  officeCapacity: 15,
  employees: [
    { id: 'emp-001', name: '佐藤 拓也', role: 'engineer', level: 3, salary: 420_000, fatigue: 0, satisfaction: 70, skills: { web: 70, mobile: 30, infrastructure: 45 }, traits: ['高速実装'], assignedProjectId: null },
    { id: 'emp-002', name: '田中 美咲', role: 'engineer', level: 2, salary: 360_000, fatigue: 0, satisfaction: 70, skills: { web: 55, mobile: 45, infrastructure: 25 }, traits: ['完璧主義'], assignedProjectId: null },
    { id: 'emp-003', name: '鈴木 健', role: 'engineer', level: 2, salary: 350_000, fatigue: 0, satisfaction: 70, skills: { web: 35, mobile: 20, infrastructure: 65 }, traits: ['火消し屋'], assignedProjectId: null },
    { id: 'emp-004', name: '高橋 玲奈', role: 'sales', level: 2, salary: 340_000, fatigue: 0, satisfaction: 70, skills: { web: 0, mobile: 0, infrastructure: 0 }, traits: ['ムードメーカー'], assignedProjectId: null },
    { id: 'emp-005', name: '山田 翔', role: 'engineer', level: 3, salary: 440_000, fatigue: 0, satisfaction: 72, skills: { web: 78, mobile: 35, infrastructure: 30 }, traits: ['メンター'], assignedProjectId: null },
    { id: 'emp-006', name: '中島 海', role: 'engineer', level: 2, salary: 370_000, fatigue: 0, satisfaction: 69, skills: { web: 30, mobile: 20, infrastructure: 72 }, traits: ['レガシー職人'], assignedProjectId: null },
    { id: 'emp-007', name: '伊藤 真央', role: 'engineer', level: 2, salary: 360_000, fatigue: 0, satisfaction: 74, skills: { web: 42, mobile: 68, infrastructure: 25 }, traits: ['新技術好き'], assignedProjectId: null },
    { id: 'emp-008', name: '加藤 恒一', role: 'sales', level: 3, salary: 410_000, fatigue: 0, satisfaction: 71, skills: { web: 0, mobile: 0, infrastructure: 0 }, traits: ['交渉上手'], assignedProjectId: null },
    { id: 'emp-009', name: '森田 恒一', role: 'pm', level: 3, salary: 490_000, fatigue: 0, satisfaction: 70, skills: { web: 45, mobile: 25, infrastructure: 40 }, traits: ['火消し屋'], assignedProjectId: null },
    { id: 'emp-010', name: '吉田 紗季', role: 'pm', level: 2, salary: 430_000, fatigue: 0, satisfaction: 73, skills: { web: 50, mobile: 35, infrastructure: 30 }, traits: ['完璧主義'], assignedProjectId: null },
  ],
  offers: projectTemplates.map(createOffer),
  projects: [],
  candidates: createCandidates(),
  cashHistory: [20_000_000],
  lastSalesWeek: 0,
  marketBatch: 1,
  logs: ['創業しました。案件を選び、エンジニアを配置してください。'],
  gameOverReason: null,
})

const addLog = (state: GameState, message: string) => [message, ...state.logs].slice(0, 12)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** 受注済みで、まだ決着していない案件。人員配置と週次解決の対象になる。 */
export const isProjectActive = (project: Project): boolean =>
  project.status === 'accepted' || project.status === 'development' || project.status === 'at_risk'

/** 納品・失敗で決着済みの案件。新規配置も週次解決も行わない。 */
export const isProjectClosed = (project: Project): boolean =>
  project.status === 'completed' || project.status === 'failed'

export const acceptProject = (state: GameState, projectId: string): GameState => {
  const offer = state.offers.find((project) => project.id === projectId)
  if (!offer) return state

  const project: Project = { ...offer, id: `project-${offer.id}`, status: 'accepted' }
  return {
    ...state,
    cash: state.cash + project.upfrontPayment,
    totalRevenue: state.totalRevenue + project.upfrontPayment,
    cashHistory: [...state.cashHistory, state.cash + project.upfrontPayment],
    offers: state.offers.filter((candidate) => candidate.id !== projectId),
    projects: [...state.projects, project],
    logs: addLog(state, `「${project.name}」を受注。着手金 ${formatYen(project.upfrontPayment)} を受領。`),
  }
}

export const assignEmployee = (state: GameState, projectId: string, employeeId: string): GameState => {
  const project = state.projects.find((candidate) => candidate.id === projectId)
  const employee = state.employees.find((candidate) => candidate.id === employeeId)
  // spec 4.3: 完了・失敗した案件には新規配置できない
  if (!project || !employee || isProjectClosed(project) || employee.assignedProjectId || employee.role === 'sales') return state

  return {
    ...state,
    employees: state.employees.map((candidate) => candidate.id === employeeId ? { ...candidate, assignedProjectId: projectId } : candidate),
    logs: addLog(state, `${employee.name} を「${project.name}」へ配置。`),
  }
}

export const searchProjects = (state: GameState): GameState => {
  if (state.lastSalesWeek === state.week) return state
  const salesPeople = state.employees.filter((employee) => employee.role === 'sales')
  if (salesPeople.length === 0) return state

  const salesLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const offers = createSalesOffers(state, salesPeople)
  const salesFatigue = Math.max(3, 10 - salesPeople.length * 2)
  return {
    ...state,
    offers,
    employees: state.employees.map((employee) => employee.role === 'sales' ? { ...employee, fatigue: clamp(employee.fatigue + salesFatigue, 0, 100) } : employee),
    lastSalesWeek: state.week,
    marketBatch: state.marketBatch + 1,
    logs: addLog(state, `営業活動を実施（営業${salesPeople.length}人・営業力Lv.${salesLevel}）。${offers.length}件の案件候補を獲得し、条件交渉に成功しました。`),
  }
}

export const hireCandidate = (state: GameState, candidateId: string): GameState => {
  const candidate = state.candidates.find((person) => person.id === candidateId)
  const hiringCost = candidate ? candidate.joiningBonus + candidate.hiringFee : 0
  if (!candidate || state.employees.length >= state.officeCapacity || state.cash < hiringCost) return state

  const employee: Employee = { ...candidate, assignedProjectId: null }
  return {
    ...state,
    cash: state.cash - hiringCost,
    totalExpense: state.totalExpense + hiringCost,
    cashHistory: [...state.cashHistory, state.cash - hiringCost],
    employees: [...state.employees, employee],
    candidates: state.candidates.filter((person) => person.id !== candidateId),
    logs: addLog(state, `${candidate.name} を採用。採用費・入社一時金 ${formatYen(hiringCost)} を支出。`),
  }
}

export const dismissEmployee = (state: GameState, employeeId: string): GameState => {
  const employee = state.employees.find((person) => person.id === employeeId)
  if (!employee) return state

  const assignmentNote = employee.assignedProjectId ? ' 担当案件は人員不足になりました。' : ''
  return {
    ...state,
    employees: state.employees.filter((person) => person.id !== employeeId),
    logs: addLog(state, `${employee.name} を退職処理しました。月額 ${formatYen(employee.salary)} の固定費が減少。${assignmentNote}`),
  }
}

const skillFit = (employee: Employee, project: Project): number => {
  const entries = Object.entries(project.requiredSkills) as [keyof Skills, number][]
  const required = entries.reduce((total, [, value]) => total + value, 0)
  if (required === 0) return 1
  const matched = entries.reduce((total, [skill, value]) => total + Math.min(employee.skills[skill], value), 0)
  return clamp(0.6 + (matched / required) * 0.7, 0.6, 1.3)
}

export const advanceWeek = (state: GameState): GameState => {
  if (state.gameOverReason) return state

  let cash = state.cash
  let totalRevenue = state.totalRevenue
  let totalExpense = state.totalExpense
  let reputation = state.reputation
  let logs = state.logs
  const workedEmployeeIds = new Set<string>()
  const releasedProjectIds = new Set<string>()

  const projects = state.projects.map((project) => {
    if (isProjectClosed(project)) return project
    const assigned = state.employees.filter((employee) => employee.assignedProjectId === project.id)
    const engineers = assigned.filter((employee) => employee.role === 'engineer')
    const pmLevel = Math.max(0, ...assigned.filter((employee) => employee.role === 'pm').map((employee) => employee.level))
    const remainingWeeks = project.remainingWeeks - 1

    if (engineers.length === 0) {
      const updated = {
        ...project,
        remainingWeeks,
        clientSatisfaction: clamp(project.clientSatisfaction - 5, 0, 100),
      }
      logs = addLog({ ...state, logs }, `「${project.name}」はエンジニア不在で進捗しませんでした。`)
      const delayed = applyDelayPenalty(updated)
      if (delayed.cost > 0) {
        cash -= delayed.cost
        totalExpense += delayed.cost
        logs = addLog({ ...state, logs }, `「${project.name}」は納期遅延。追加費用 ${formatYen(delayed.cost)}。`)
      }
      return delayed.project
    }

    for (const employee of assigned) workedEmployeeIds.add(employee.id)
    const baseProgress = engineers.reduce((total, employee) => {
      const traitModifier = employee.traits.includes('高速実装') ? 1.2 : employee.traits.includes('完璧主義') ? 0.9 : 1
      return total + employee.level * 5 * skillFit(employee, project) * (1 - employee.fatigue / 200) * traitModifier
    }, 0)
    const teamModifier = clamp(0.7 + (engineers.length / project.recommendedPeople) * 0.3, 0.7, 1.15)
    const pmModifier = 1 + Math.min(pmLevel * 0.03, 0.25)
    const progressGain = baseProgress * teamModifier * pmModifier

    const updated = {
      ...project,
      status: 'development' as ProjectStatus,
      progress: Math.min(project.requiredWork, project.progress + progressGain),
      remainingWeeks,
      quality: clamp(project.quality + 2, 0, 100),
      technicalDebt: clamp(project.technicalDebt + (pmLevel > 0 ? 0.7 : 1), 0, 100),
    }

    if (updated.progress < updated.requiredWork) {
      logs = addLog({ ...state, logs }, `「${updated.name}」: 進捗 +${Math.round(progressGain)}（${projectProgress(updated)}%）`)
      const delayed = applyDelayPenalty(updated)
      if (delayed.cost > 0) {
        cash -= delayed.cost
        totalExpense += delayed.cost
        logs = addLog({ ...state, logs }, `「${project.name}」は納期遅延。追加費用 ${formatYen(delayed.cost)}。`)
      }
      return delayed.project
    }

    const overdueWeeks = Math.max(0, -updated.remainingWeeks)
    const deliveryScore = updated.quality - updated.qualityRequirement + updated.clientSatisfaction / 10 - updated.technicalDebt / 8 - overdueWeeks * 10
    const remainingContractValue = Math.max(0, updated.reward - updated.upfrontPayment)
    releasedProjectIds.add(project.id)

    if (deliveryScore <= -15) {
      cash -= updated.penalty
      totalExpense += updated.penalty
      reputation = clamp(reputation - updated.reputationReward * 2, 0, 100)
      logs = addLog({ ...state, logs }, `「${updated.name}」は納品に失敗。違約金 ${formatYen(updated.penalty)} を支払いました。`)
      return { ...updated, status: 'failed' as ProjectStatus }
    }

    const payoutRate = deliveryScore >= 10 ? 1 : deliveryScore >= 0 ? 0.9 : 0.7
    const payout = Math.round(remainingContractValue * payoutRate)
    cash += payout
    totalRevenue += payout
    reputation = clamp(reputation + (deliveryScore >= 0 ? updated.reputationReward : -updated.reputationReward), 0, 100)
    logs = addLog({ ...state, logs }, `「${updated.name}」を納品。検収売上 ${formatYen(payout)}。`)
    return { ...updated, status: 'completed' as ProjectStatus }
  })

  const employees = state.employees.map((employee) => {
    if (employee.assignedProjectId && releasedProjectIds.has(employee.assignedProjectId)) {
      return { ...employee, assignedProjectId: null, fatigue: clamp(employee.fatigue + 3, 0, 100) }
    }
    if (workedEmployeeIds.has(employee.id)) {
      return { ...employee, fatigue: clamp(employee.fatigue + 3, 0, 100) }
    }
    if (employee.role === 'sales' && state.lastSalesWeek === state.week) return employee
    return { ...employee, fatigue: clamp(employee.fatigue - 8, 0, 100) }
  })

  const nextWeek = state.week + 1
  if ((nextWeek - 1) % 4 === 0) {
    const salaries = employees.reduce((total, employee) => total + employee.salary, 0)
    const fixedCost = salaries + RENT_PER_MONTH + projects.filter((project) => project.status === 'development').length * CLOUD_COST_PER_ACTIVE_PROJECT
    cash -= fixedCost
    totalExpense += fixedCost
    logs = addLog({ ...state, logs }, `月末処理: 給与・固定費 ${formatYen(fixedCost)}。採用市場が更新されました。`)
  }

  const gameOverReason = cash < 0 ? '月末の支払いができず倒産しました。' : nextWeek > 144 ? '3年間の経営を完走しました。' : null
  const candidates = (nextWeek - 1) % 4 === 0 ? createCandidates().map((candidate, index) => ({ ...candidate, id: `${candidate.id}-m${nextWeek}-${index}` })) : state.candidates
  const activeProjects = projects.filter(isProjectActive)
  const companyDebt = activeProjects.length === 0
    ? Math.max(0, state.technicalDebt - 2)
    : clamp(state.technicalDebt * 0.8 + activeProjects.reduce((total, project) => total + project.technicalDebt, 0) / activeProjects.length * 0.2, 0, 100)
  return { ...state, week: nextWeek, cash, totalRevenue, totalExpense, reputation, technicalDebt: companyDebt, employees, projects, candidates, cashHistory: [...state.cashHistory, cash], logs, gameOverReason }
}

function applyDelayPenalty(project: Project): { project: Project; cost: number } {
  if (project.remainingWeeks > 0) return { project, cost: 0 }
  const delayCost = Math.round(project.penalty * 0.15)
  return {
    cost: delayCost,
    project: {
      ...project,
      status: 'at_risk',
      clientSatisfaction: clamp(project.clientSatisfaction - 8, 0, 100),
      quality: clamp(project.quality - 4, 0, 100),
    },
  }
}

export const projectProgress = (project: Project) => Math.round((project.progress / project.requiredWork) * 100)
export const formatYen = (value: number) => `¥${new Intl.NumberFormat('ja-JP').format(value)}`
