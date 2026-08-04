import { projectTemplates } from './data/projects'
import { companyLevelDefinition, MAX_COMPANY_LEVEL } from './data/companyLevels'
import type { CompanyLevelDefinition } from './data/companyLevels'

export { COMPANY_LEVELS, MAX_COMPANY_LEVEL, companyLevelDefinition } from './data/companyLevels'
export type { CompanyLevelDefinition } from './data/companyLevels'

export type Role = 'engineer' | 'sales' | 'pm'
export type ProjectStatus = 'offered' | 'accepted' | 'development' | 'at_risk' | 'completed' | 'failed'
export type DevelopmentPolicy = 'speed' | 'balanced' | 'quality'
export type OvertimePolicy = 'none' | 'moderate' | 'death_march'

/**
 * 特性は表示用のフレーバーではなく、必ず週次解決か営業活動のどちらかへ接続する。
 * UIでも同じ定義を参照して、プレイヤーが採用・配置の判断に使えるようにする。
 */
export const TRAIT_EFFECT_DESCRIPTIONS: Record<string, string> = {
  '高速実装': '案件進捗 +20%',
  '完璧主義': '案件進捗 -10%、チーム品質目標 +5',
  '火消し屋': '参加案件が納期超過時、チーム進捗 +15%',
  'メンター': '実務経験値 +25%',
  '新技術好き': '実務スキル成長 +50%',
  'レガシー職人': '案件技術的負債を毎週 -1',
  'ムードメーカー': '同一案件チーム／営業活動の疲労増加を -2',
  '交渉上手': '営業活動時の契約条件を改善',
}

/**
 * 満足度の週次増減。spec 5.5 の退職判定へ入力される唯一の値であり、
 * 「今週どう働かせたか」を不可逆な損失（退職）へ橋渡しする役割を持つ。
 */
export const SATISFACTION_EFFECTS = {
  /**
   * 満足度は品質と同じく「働かせ方が決める目標値」への収束として扱う。
   * 増減の累積式では適度な残業でも満足度が0まで落ち切り、
   * 半年で全員が退職して「適度」と「デスマーチ」の差が消えた（計測で確認）。
   */
  targets: { none: 90, moderate: 55, death_march: 25 } as Record<OvertimePolicy, number>,
  /** 案件に就いていない社員が向かう水準。腐りはするが働いていれば戻る。 */
  idleTarget: 50,
  trainingTarget: 80,
  convergenceRate: 0.08,
  /** 疲労70超は超過分に比例して目標値を押し下げる。 */
  fatigueThreshold: 70,
  fatigueDivisor: 4,
  /** 3週以上続けて仕事が無いと「干されている」扱いになる。 */
  idleWeeksBeforePenalty: 3,
  /** 会社の技術的負債が高いと開発体験が悪化する。 */
  companyDebtThreshold: 60,
  companyDebtTargetPenalty: 10,
  /** 一度きりの出来事による加減算。 */
  trainingCompleted: 8,
  levelUp: 6,
  deliverySuccess: 5,
  deliveryFailure: -12,
} as const

/** 退職の危険が見え始める満足度。UIで警告を出す境目。 */
export const SATISFACTION_WARNING = 45
/** この値以上なら退職判定そのものを行わない（spec 5.5）。 */
export const SATISFACTION_SAFE = 60
/** 序盤の理不尽な離職を避けるため、退職判定はこの週以降に限る（spec 15）。 */
export const FIRST_QUIT_WEEK = 12
/** 退職者が出ると評判が下がる。離職率の高い会社は市場での評価も落ちる。 */
export const REPUTATION_LOSS_PER_QUIT = 2
/** 評判は月末に自然減衰する。維持しなければ天井に張り付かない。 */
export const REPUTATION_MONTHLY_DECAY = 1

/**
 * spec 5.5 の退職確率。満足度と疲労が高いほど上がり、評判が高いほど下がる。
 * 良い会社ほど人が残る、という関係をここで表現する。
 */
export const quitChance = (employee: Employee, reputation: number): number => {
  if (employee.satisfaction >= SATISFACTION_SAFE) return 0
  // 係数は spec 5.5 から引き下げてある。spec の値では疲労100が単独で週10%の離職率を生み、
  // 適度な残業でも半年で全員が辞めた。評判が高い会社ほど人が残る関係は維持している。
  return Math.max(0, 0.004
    + Math.max(0, employee.fatigue - 70) / 1500
    + Math.max(0, SATISFACTION_SAFE - 5 - employee.satisfaction) / 600
    - reputation / 2000)
}

export type ReputationEffect = {
  offerCountBonus: number
  rewardMultiplier: number
  upfrontMultiplier: number
  candidateSkillBonus: number
}

/** 評判は案件の量・条件と採用候補の質へ継続的に作用する。 */
export const reputationEffect = (reputation: number): ReputationEffect => {
  const normalized = clamp(reputation, 0, 100)
  return {
    offerCountBonus: Math.floor(normalized / 25),
    rewardMultiplier: 1 + normalized * 0.002,
    upfrontMultiplier: 1 + normalized * 0.001,
    candidateSkillBonus: Math.floor(normalized / 20),
  }
}

/**
 * 週次解決に効く方針の効果。spec 5.2 / 5.3 の表に対応する。
 *
 * 品質は spec の「毎週 ±n の累積」ではなく `qualityTarget` への収束として扱う。
 * 累積式では長期案件ほど品質が上がるという逆転が起き、スピード優先が
 * どの案件でも必ず納品失敗する（計測で確認）ため、方針が到達する品質水準を
 * 直接定義するモデルに変更した。開発方針が目標値を、残業方針がその補正を担う。
 */
export type PolicyEffect = {
  progressModifier: number
  qualityTarget: number
  debt: number
  fatigue: number
}

/** 品質が毎週 目標値へ近づく割合。 */
export const QUALITY_CONVERGENCE_RATE = 0.25

export const DEVELOPMENT_POLICY_EFFECTS: Record<DevelopmentPolicy, PolicyEffect> = {
  speed: { progressModifier: 1.2, qualityTarget: 48, debt: 5, fatigue: 4 },
  balanced: { progressModifier: 1, qualityTarget: 68, debt: 1, fatigue: 3 },
  quality: { progressModifier: 0.85, qualityTarget: 88, debt: -3, fatigue: 2 },
}

/**
 * 残業方針の `qualityTarget` は開発方針の目標値に対する補正値として加算される。
 *
 * 疲労の増加量は spec 5.3 の +10 / +30 から引き下げてある。spec の値では
 * デスマーチ3週で得られる進捗（約0.4週分）に対して回復に約20週かかり、
 * 損益比が 1:13 になって「納期に間に合わせるために一時的に使う」判断が成立しなかった（計測で確認）。
 */
export const OVERTIME_POLICY_EFFECTS: Record<OvertimePolicy, PolicyEffect> = {
  none: { progressModifier: 1, qualityTarget: 0, debt: 0, fatigue: -8 },
  moderate: { progressModifier: 1.15, qualityTarget: -6, debt: 1, fatigue: 6 },
  // spec の -5/週 相当（目標 -22）では品質46に落ち、要求品質60〜70のどの案件でも
  // 必ず納品失敗した。デスマーチは「納期は守れるが報酬7割」に着地させる。
  death_march: { progressModifier: 1.35, qualityTarget: -12, debt: 4, fatigue: 16 },
}

/**
 * 疲労が進捗に与える係数。spec 5.3 の「疲労70超は進捗低下」に合わせ、
 * 70までは影響を与えず、そこから100で0.70まで線形に低下させる。
 * 常時ペナルティだと短期の残業が常に損になり、残業方針が選択肢にならない。
 */
export const fatigueModifier = (fatigue: number): number =>
  fatigue <= 70 ? 1 : 1 - (fatigue - 70) / 100

/** 案件に設定された2つの方針を合成し、その週の実効値を返す。 */
export const combinedPolicyEffect = (policy: DevelopmentPolicy, overtime: OvertimePolicy): PolicyEffect => {
  const development = DEVELOPMENT_POLICY_EFFECTS[policy]
  const over = OVERTIME_POLICY_EFFECTS[overtime]
  return {
    progressModifier: development.progressModifier * over.progressModifier,
    qualityTarget: clamp(development.qualityTarget + over.qualityTarget, 0, 100),
    debt: development.debt + over.debt,
    fatigue: development.fatigue + over.fatigue,
  }
}

export type Skills = Record<'web' | 'mobile' | 'infrastructure', number>

/** 受講中の研修。残り週数が0になった週末に効果が確定する。 */
export type Training = {
  program: TrainingProgram
  remainingWeeks: number
}

export type Employee = {
  id: string
  name: string
  role: Role
  level: number
  experience: number
  salary: number
  fatigue: number
  satisfaction: number
  skills: Skills
  traits: string[]
  assignedProjectId: string | null
  training: Training | null
  /** 連続で仕事が無い週数。長く干されると満足度が下がる。 */
  idleWeeks: number
}

export type Candidate = Omit<Employee, 'assignedProjectId' | 'training' | 'idleWeeks'> & {
  joiningBonus: number
  hiringFee: number
}

export const MAX_LEVEL = 5

/**
 * 次のレベルに必要な経験値。レベルが上がるほど必要量が増える。
 * レベルは進捗へ線形に効くため、3年で 2 → 4 程度に収まる曲線にしてある
 * （150刻みでは Lv5 へ届いてしまい、利益が2.5倍に膨らんだ）。
 */
export const experienceForNextLevel = (level: number) => level * 260

/**
 * 案件で稼働した1週あたりに得る経験値。開発方針で学びの量が変わる。
 * 品質優先は進捗と利益で劣る代わりに、社員の成長が最も速い。
 */
export const EXPERIENCE_PER_WEEK: Record<DevelopmentPolicy, number> = {
  speed: 5,
  balanced: 8,
  quality: 11,
}

/** 実務で使ったスキルが1週に伸びる量と、案件の要求水準に対する到達上限。 */
export const ON_THE_JOB_SKILL_GAIN = 0.8
export const ON_THE_JOB_SKILL_CAP_OVER_REQUIREMENT = 10

export type TrainingProgram = 'web' | 'mobile' | 'infrastructure' | 'leadership'

export type TrainingProgramDefinition = {
  cost: number
  weeks: number
  skill: keyof Skills | null
  skillGain: number
  experienceGain: number
}

export const TRAINING_PROGRAMS: Record<TrainingProgram, TrainingProgramDefinition> = {
  web: { cost: 300_000, weeks: 2, skill: 'web', skillGain: 12, experienceGain: 20 },
  mobile: { cost: 300_000, weeks: 2, skill: 'mobile', skillGain: 12, experienceGain: 20 },
  infrastructure: { cost: 300_000, weeks: 2, skill: 'infrastructure', skillGain: 12, experienceGain: 20 },
  leadership: { cost: 800_000, weeks: 3, skill: null, skillGain: 0, experienceGain: 120 },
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
  policy: DevelopmentPolicy
  overtime: OvertimePolicy
}

/** 案件カタログの1件。`data/projects.ts` が実データを持つ。 */
export type ProjectTemplate = Omit<
  Project,
  'progress' | 'remainingWeeks' | 'quality' | 'technicalDebt' | 'clientSatisfaction' | 'status' | 'policy' | 'overtime'
> & {
  minCompanyLevel: number
  /** この案件が市場に出るために必要な評判。高単価帯ほど高い。 */
  minReputation: number
}

export type GameState = {
  week: number
  cash: number
  totalRevenue: number
  totalExpense: number
  reputation: number
  technicalDebt: number
  companyLevel: number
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

export const CLOUD_COST_PER_ACTIVE_PROJECT = 10_000

/** 現在の会社レベルにおけるオフィス上限人数。 */
export const officeCapacity = (companyLevel: number) => companyLevelDefinition(companyLevel).officeCapacity

/** 現在の会社レベルにおける月額家賃。引っ越すほど恒久的に重くなる。 */
export const rentPerMonth = (companyLevel: number) => companyLevelDefinition(companyLevel).rentPerMonth

const createOffer = (template: ProjectTemplate, number: number): Project => ({
  ...template,
  id: `offer-${number}`,
  progress: 0,
  remainingWeeks: template.deadlineWeeks,
  quality: 50,
  technicalDebt: 0,
  clientSatisfaction: 50,
  status: 'offered',
  policy: 'balanced',
  overtime: 'none',
})

/**
 * 現在の会社レベルで受注しうる案件帯。ひとつ下のレベルまでを残し、
 * それより小さい案件は市場から姿を消す。レベルを上げるほど単価が底上げされる。
 */
export const availableTemplates = (companyLevel: number, reputation = 100): ProjectTemplate[] => {
  const floor = companyLevel <= 1 ? 1 : companyLevel - 1
  const banded = projectTemplates.filter((template) => template.minCompanyLevel <= companyLevel && template.minCompanyLevel >= floor)
  const affordable = banded.filter((template) => reputation >= template.minReputation)
  // 評判が足りず1件も残らない場合は、下位帯まで落として必ず何か受注できるようにする
  return affordable.length > 0
    ? affordable
    : projectTemplates.filter((template) => template.minCompanyLevel <= companyLevel && reputation >= template.minReputation)
}

const createSalesOffers = (state: GameState, salesPeople: Employee[]): Project[] => {
  const totalLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const reputation = reputationEffect(state.reputation)
  const negotiationBonus = salesPeople
    .filter((employee) => employee.traits.includes('交渉上手'))
    .reduce((total, employee) => total + employee.level * 0.015, 0)
  const offerCount = Math.min(6, 2 + salesPeople.length + Math.floor(totalLevel / 4) + reputation.offerCountBonus)
  const rewardMultiplier = (1 + totalLevel * 0.025 + negotiationBonus) * reputation.rewardMultiplier
  const upfrontMultiplier = (1 + totalLevel * 0.015 + negotiationBonus * 0.5) * reputation.upfrontMultiplier
  const catalogue = availableTemplates(state.companyLevel, state.reputation)

  return Array.from({ length: offerCount }, (_, index) => {
    const template = catalogue[(state.marketBatch + index) % catalogue.length]
    const offer = createOffer(template, state.marketBatch * 10 + index + 1)
    const variation = 1 + ((index % 3) - 1) * 0.04
    return {
      ...offer,
      name: index >= catalogue.length ? `${offer.name}（紹介案件）` : offer.name,
      reward: Math.round(offer.reward * rewardMultiplier * variation),
      upfrontPayment: Math.round(offer.upfrontPayment * upfrontMultiplier * variation),
    }
  })
}

/**
 * 決定性を保ったまま候補者に散らばりを与えるための擬似乱数。
 * spec 2.1 が求める `RngService` が入るまでの暫定実装で、同じ seed からは常に同じ値を返す。
 */
/** 文字列IDから安定した数値を作る。決定的な抽選のシードに使う。 */
const hashCode = (value: string): number => {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0
  }
  return Math.abs(hash)
}

const pseudoRandom = (seed: number): number => {
  const value = Math.sin(seed * 12.9898) * 43758.5453
  return value - Math.floor(value)
}

const CANDIDATE_FAMILY_NAMES = ['小林', '渡辺', '山本', '中村', '斎藤', '藤井', '岡田', '長谷川', '村上', '大野', '三浦', '福田']
const CANDIDATE_GIVEN_NAMES = ['陽介', '彩', '直人', '智子', '拓海', '美穂', '涼', '悠真', '結衣', '健太', '真司', '香織']
const CANDIDATE_TRAITS = ['新技術好き', 'メンター', '交渉上手', '高速実装', '完璧主義', '火消し屋', 'レガシー職人', 'ムードメーカー']

/**
 * 会社レベルに応じた採用候補を生成する。
 * レベルが上がるほど候補のレベル・スキルが高くなるが、要求給与と一時金も上がる。
 */
const createCandidates = (companyLevel: number, batch: number, reputation: number): Candidate[] =>
  Array.from({ length: 3 }, (_, index) => {
    const seed = batch * 17 + index * 5
    const roleRoll = pseudoRandom(seed)
    const role: Role = roleRoll < 0.6 ? 'engineer' : roleRoll < 0.8 ? 'sales' : 'pm'
    const level = Math.round(clamp(1 + companyLevel * 0.55 + pseudoRandom(seed + 1) * 1.7, 1, MAX_LEVEL))
    // スキルの重心をずらして、Web寄り・インフラ寄り・モバイル寄りの人材を作り分ける
    const focus = pseudoRandom(seed + 2)
    const base = 24 + companyLevel * 8 + level * 6 + reputationEffect(reputation).candidateSkillBonus
    const spread = (weight: number) => Math.round(clamp(base * weight + pseudoRandom(seed + 3 + weight) * 14, 0, 96))
    const skills: Skills = role === 'sales'
      ? { web: 0, mobile: 0, infrastructure: 0 }
      : {
        web: spread(focus < 0.45 ? 1.35 : focus < 0.8 ? 0.55 : 0.8),
        mobile: spread(focus < 0.45 ? 0.45 : focus < 0.8 ? 0.4 : 1.3),
        infrastructure: spread(focus < 0.45 ? 0.5 : focus < 0.8 ? 1.35 : 0.45),
      }
    const salary = Math.round((250_000 + level * 72_000 + companyLevel * 18_000 + pseudoRandom(seed + 4) * 60_000) / 10_000) * 10_000

    return {
      id: `candidate-${batch}-${index}`,
      name: `${CANDIDATE_FAMILY_NAMES[(seed * 3 + index) % CANDIDATE_FAMILY_NAMES.length]} ${CANDIDATE_GIVEN_NAMES[(seed * 7 + index * 3) % CANDIDATE_GIVEN_NAMES.length]}`,
      role,
      level,
      experience: 0,
      salary,
      fatigue: 0,
      satisfaction: 70,
      skills,
      traits: [CANDIDATE_TRAITS[(seed + index) % CANDIDATE_TRAITS.length]],
      joiningBonus: Math.round(salary * 0.5 / 10_000) * 10_000,
      hiringFee: Math.round(salary * 0.35 / 10_000) * 10_000,
    }
  })

export const createInitialState = (): GameState => ({
  week: 1,
  cash: 20_000_000,
  totalRevenue: 0,
  totalExpense: 0,
  reputation: 20,
  technicalDebt: 0,
  companyLevel: 1,
  employees: [
    { id: 'emp-001', name: '佐藤 拓也', role: 'engineer', level: 3, salary: 420_000, fatigue: 0, satisfaction: 70, skills: { web: 70, mobile: 30, infrastructure: 45 }, traits: ['高速実装'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-002', name: '田中 美咲', role: 'engineer', level: 2, salary: 360_000, fatigue: 0, satisfaction: 70, skills: { web: 55, mobile: 45, infrastructure: 25 }, traits: ['完璧主義'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-003', name: '鈴木 健', role: 'engineer', level: 2, salary: 350_000, fatigue: 0, satisfaction: 70, skills: { web: 35, mobile: 20, infrastructure: 65 }, traits: ['火消し屋'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-004', name: '高橋 玲奈', role: 'sales', level: 2, salary: 340_000, fatigue: 0, satisfaction: 70, skills: { web: 0, mobile: 0, infrastructure: 0 }, traits: ['ムードメーカー'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-005', name: '山田 翔', role: 'engineer', level: 3, salary: 440_000, fatigue: 0, satisfaction: 72, skills: { web: 78, mobile: 35, infrastructure: 30 }, traits: ['メンター'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-006', name: '中島 海', role: 'engineer', level: 2, salary: 370_000, fatigue: 0, satisfaction: 69, skills: { web: 30, mobile: 20, infrastructure: 72 }, traits: ['レガシー職人'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-007', name: '伊藤 真央', role: 'engineer', level: 2, salary: 360_000, fatigue: 0, satisfaction: 74, skills: { web: 42, mobile: 68, infrastructure: 25 }, traits: ['新技術好き'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-008', name: '加藤 恒一', role: 'sales', level: 3, salary: 410_000, fatigue: 0, satisfaction: 71, skills: { web: 0, mobile: 0, infrastructure: 0 }, traits: ['交渉上手'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-009', name: '森田 恒一', role: 'pm', level: 3, salary: 490_000, fatigue: 0, satisfaction: 70, skills: { web: 45, mobile: 25, infrastructure: 40 }, traits: ['火消し屋'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
    { id: 'emp-010', name: '吉田 紗季', role: 'pm', level: 2, salary: 430_000, fatigue: 0, satisfaction: 73, skills: { web: 50, mobile: 35, infrastructure: 30 }, traits: ['完璧主義'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0 },
  ],
  offers: availableTemplates(1, 20).map(createOffer),
  projects: [],
  candidates: createCandidates(1, 1, 20),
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
  // spec 4.3: 完了・失敗した案件には新規配置できない。研修中の社員も配置対象にしない
  if (!project || !employee || isProjectClosed(project) || employee.assignedProjectId || employee.training || employee.role === 'sales') return state

  return {
    ...state,
    employees: state.employees.map((candidate) => candidate.id === employeeId ? { ...candidate, assignedProjectId: projectId } : candidate),
    logs: addLog(state, `${employee.name} を「${project.name}」へ配置。`),
  }
}

const updateProject = (state: GameState, projectId: string, patch: Partial<Project>): GameState => {
  const project = state.projects.find((candidate) => candidate.id === projectId)
  if (!project || isProjectClosed(project)) return state

  return {
    ...state,
    projects: state.projects.map((candidate) => candidate.id === projectId ? { ...candidate, ...patch } : candidate),
  }
}

export const setProjectPolicy = (state: GameState, projectId: string, policy: DevelopmentPolicy): GameState =>
  updateProject(state, projectId, { policy })

export const setProjectOvertime = (state: GameState, projectId: string, overtime: OvertimePolicy): GameState =>
  updateProject(state, projectId, { overtime })

export const searchProjects = (state: GameState): GameState => {
  if (state.lastSalesWeek === state.week) return state
  const salesPeople = state.employees.filter((employee) => employee.role === 'sales')
  if (salesPeople.length === 0) return state

  const salesLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const offers = createSalesOffers(state, salesPeople)
  const salesMoodRelief = salesPeople.some((employee) => employee.traits.includes('ムードメーカー')) ? 2 : 0
  const salesFatigue = Math.max(1, 10 - salesPeople.length * 2 - salesMoodRelief)
  return {
    ...state,
    offers,
    employees: state.employees.map((employee) => employee.role === 'sales' ? { ...employee, fatigue: clamp(employee.fatigue + salesFatigue, 0, 100) } : employee),
    lastSalesWeek: state.week,
    marketBatch: state.marketBatch + 1,
    logs: addLog(state, `営業活動を実施（営業${salesPeople.length}人・営業力Lv.${salesLevel}・評判${state.reputation}）。${offers.length}件の案件候補を獲得し、条件交渉に成功しました。`),
  }
}

export const hireCandidate = (state: GameState, candidateId: string): GameState => {
  const candidate = state.candidates.find((person) => person.id === candidateId)
  const hiringCost = candidate ? candidate.joiningBonus + candidate.hiringFee : 0
  if (!candidate || state.employees.length >= officeCapacity(state.companyLevel) || state.cash < hiringCost) return state

  const employee: Employee = { ...candidate, assignedProjectId: null, training: null, idleWeeks: 0 }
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

export type OfficeMoveStatus = {
  next: CompanyLevelDefinition | null
  /** 未達の条件。空なら引っ越しを実行できる。 */
  blockers: string[]
}

/** 次のレベルへ引っ越せるか、満たしていない条件は何かを返す。UIのボタン状態と理由表示に使う。 */
export const officeMoveStatus = (state: GameState): OfficeMoveStatus => {
  if (state.companyLevel >= MAX_COMPANY_LEVEL) return { next: null, blockers: ['最大規模に到達しています'] }

  const next = companyLevelDefinition(state.companyLevel + 1)
  const blockers: string[] = []
  if (state.employees.length < next.requiredEmployees) {
    blockers.push(`社員 ${state.employees.length}/${next.requiredEmployees}人`)
  }
  if (state.totalRevenue < next.requiredTotalRevenue) {
    blockers.push(`累計売上 ${formatYen(state.totalRevenue)}/${formatYen(next.requiredTotalRevenue)}`)
  }
  // spec 20: レベルアップは規模だけでは許可しない
  if (state.reputation < next.requiredReputation) {
    blockers.push(`評判 ${state.reputation}/${next.requiredReputation}`)
  }
  if (state.cash < next.movingCost) {
    blockers.push(`引っ越し費用 ${formatYen(next.movingCost)} に対し現金不足`)
  }
  return { next, blockers }
}

/**
 * オフィス引っ越しで会社レベルを1つ上げる。
 * 一時費用を支払い、オフィス上限と受注できる案件帯が広がる代わりに、家賃が恒久的に上がる。
 */
export const moveOffice = (state: GameState): GameState => {
  const { next, blockers } = officeMoveStatus(state)
  if (!next || blockers.length > 0) return state

  return {
    ...state,
    cash: state.cash - next.movingCost,
    totalExpense: state.totalExpense + next.movingCost,
    cashHistory: [...state.cashHistory, state.cash - next.movingCost],
    companyLevel: next.level,
    logs: addLog(
      state,
      `オフィスを移転し「${next.name}」へ成長しました（費用 ${formatYen(next.movingCost)}）。`
      + `席数 ${next.officeCapacity}人・家賃 ${formatYen(next.rentPerMonth)}/月。より大型の案件が受注できます。`,
    ),
  }
}

/**
 * 社員を研修へ出す。費用は即時に支払い、効果は研修終了週にまとめて反映される。
 * 研修中は案件へ配置できないため、目先の戦力と将来の能力のトレードオフになる。
 */
export const startTraining = (state: GameState, employeeId: string, program: TrainingProgram): GameState => {
  const employee = state.employees.find((person) => person.id === employeeId)
  const definition = TRAINING_PROGRAMS[program]
  if (!employee || employee.assignedProjectId || employee.training) return state
  if (state.cash < definition.cost) return state

  return {
    ...state,
    cash: state.cash - definition.cost,
    totalExpense: state.totalExpense + definition.cost,
    cashHistory: [...state.cashHistory, state.cash - definition.cost],
    employees: state.employees.map((person) => person.id === employeeId
      ? { ...person, training: { program, remainingWeeks: definition.weeks } }
      : person),
    logs: addLog(state, `${employee.name} を研修へ送りました（${definition.weeks}週・${formatYen(definition.cost)}）。期間中は案件に配置できません。`),
  }
}

/** 経験値を加算し、閾値に達していればレベルアップさせる。 */
const applyExperience = (employee: Employee, gained: number): Employee => {
  let level = employee.level
  let experience = employee.experience + gained
  while (level < MAX_LEVEL && experience >= experienceForNextLevel(level)) {
    experience -= experienceForNextLevel(level)
    level += 1
  }
  return { ...employee, level, experience: level >= MAX_LEVEL ? 0 : experience }
}

/** 案件で実際に使ったスキルを、その案件の要求水準を少し超えるところまで伸ばす。 */
const applyOnTheJobSkillGrowth = (employee: Employee, project: Project): Skills => {
  const entries = Object.entries(project.requiredSkills) as [keyof Skills, number][]
  const grown = { ...employee.skills }
  for (const [skill, required] of entries) {
    if (required <= 0) continue
    const ceiling = Math.min(100, required + ON_THE_JOB_SKILL_CAP_OVER_REQUIREMENT)
    const gain = ON_THE_JOB_SKILL_GAIN * (employee.traits.includes('新技術好き') ? 1.5 : 1)
    if (grown[skill] < ceiling) grown[skill] = Math.min(ceiling, grown[skill] + gain)
  }
  return grown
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

/**
 * 人員充足度から効率係数を求める。
 * 推奨人数までは増員が効くが、超過すると調整コストで効率が落ちる（ブルックスの法則）。
 * これにより「一案件へ全戦力を集中させる」戦略が常に最適にはならない。
 */
export const teamModifier = (engineers: number, recommendedPeople: number): number => {
  const ratio = engineers / Math.max(1, recommendedPeople)
  if (ratio <= 1) return 0.7 + ratio * 0.3
  const excess = ratio - 1
  return clamp(1 + excess * 0.2 - excess ** 2 * 0.25, 0.45, 1.05)
}

/** 要求水準を超えたスキルが評価される上限（スキル1種あたり）。 */
export const SKILL_SURPLUS_CAP = 30

const skillFit = (employee: Employee, project: Project): number => {
  const entries = Object.entries(project.requiredSkills) as [keyof Skills, number][]
  const required = entries.reduce((total, [, value]) => total + value, 0)
  if (required === 0) return 1
  const matched = entries.reduce((total, [skill, value]) => total + Math.min(employee.skills[skill], value), 0)
  // 要求水準を超えた分も逓減した重みで加算する。頭打ちだと研修でスキルを伸ばす意味が無くなる。
  const surplus = entries.reduce((total, [skill, value]) => value > 0
    ? total + clamp(employee.skills[skill] - value, 0, SKILL_SURPLUS_CAP)
    : total, 0)
  return clamp(0.6 + (matched / required) * 0.7 + (surplus / required) * 0.3, 0.6, 1.5)
}

/**
 * 担当チームの練度が品質目標を押し上げ／押し下げる量。
 * 方針だけで品質が決まると社員を育てる意味が無いため、スキル適合とレベルを接続する。
 * 適合度1.3・レベル5なら約+16、適合度0.6・レベル1なら約-13。
 */
export const teamQualityBonus = (engineers: Employee[], project: Project): number => {
  if (engineers.length === 0) return 0
  const averageSkillFit = engineers.reduce((total, employee) => total + skillFit(employee, project), 0) / engineers.length
  const averageLevel = engineers.reduce((total, employee) => total + employee.level, 0) / engineers.length
  const perfectionistBonus = engineers.filter((employee) => employee.traits.includes('完璧主義')).length / engineers.length * 5
  return (averageSkillFit - 1) * 25 + (averageLevel - 2) * 3 + perfectionistBonus
}

export const advanceWeek = (state: GameState): GameState => {
  if (state.gameOverReason) return state

  let cash = state.cash
  let totalRevenue = state.totalRevenue
  let totalExpense = state.totalExpense
  let reputation = state.reputation
  let logs = state.logs
  // 疲労・経験値・スキル成長は案件ごとの方針と要求スキルで決まるため、社員IDごとに集める
  const fatigueByEmployeeId = new Map<string, number>()
  const experienceByEmployeeId = new Map<string, number>()
  const workedProjectByEmployeeId = new Map<string, Project>()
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

    const effect = combinedPolicyEffect(project.policy, project.overtime)
    const moodRelief = assigned.some((employee) => employee.traits.includes('ムードメーカー')) ? 2 : 0
    const legacyDebtReduction = engineers.filter((employee) => employee.traits.includes('レガシー職人')).length
    const emergencyProgressModifier = project.status === 'at_risk' && assigned.some((employee) => employee.traits.includes('火消し屋')) ? 1.15 : 1
    const debtDelta = effect.debt - legacyDebtReduction
    for (const employee of assigned) {
      fatigueByEmployeeId.set(employee.id, effect.fatigue - moodRelief)
      experienceByEmployeeId.set(employee.id, EXPERIENCE_PER_WEEK[project.policy] * (employee.traits.includes('メンター') ? 1.25 : 1))
      workedProjectByEmployeeId.set(employee.id, project)
    }

    const baseProgress = engineers.reduce((total, employee) => {
      const traitModifier = (employee.traits.includes('高速実装') ? 1.2 : 1)
        * (employee.traits.includes('完璧主義') ? 0.9 : 1)
      return total + employee.level * 5 * skillFit(employee, project) * fatigueModifier(employee.fatigue) * traitModifier
    }, 0)
    const team = teamModifier(engineers.length, project.recommendedPeople)
    const pmModifier = 1 + Math.min(pmLevel * 0.03, 0.25)
    const progressGain = baseProgress * team * pmModifier * effect.progressModifier * emergencyProgressModifier
    const qualityTarget = clamp(effect.qualityTarget + teamQualityBonus(engineers, project), 0, 100)

    const updated = {
      ...project,
      status: 'development' as ProjectStatus,
      progress: Math.min(project.requiredWork, project.progress + progressGain),
      remainingWeeks,
      quality: clamp(project.quality + (qualityTarget - project.quality) * QUALITY_CONVERGENCE_RATE, 0, 100),
      // PM は案件負債の増加を30%軽減する（spec 5.3）。負債が減る方針では軽減しない。
      technicalDebt: clamp(project.technicalDebt + (debtDelta > 0 && pmLevel > 0 ? debtDelta * 0.7 : debtDelta), 0, 100),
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
    const released = employee.assignedProjectId !== null && releasedProjectIds.has(employee.assignedProjectId)
    const workedFatigue = fatigueByEmployeeId.get(employee.id)

    /**
     * その週の働かせ方から満足度の目標値を決め、そこへ収束させる。
     * 昇格・研修完了・納品結果だけは一度きりの加減算として上乗せする。
     */
    const withSatisfaction = <T extends Employee>(person: T, baseTarget: number, oneShot: number, idleWeeks: number): T => {
      const fatiguePenalty = person.fatigue > SATISFACTION_EFFECTS.fatigueThreshold
        ? (person.fatigue - SATISFACTION_EFFECTS.fatigueThreshold) / SATISFACTION_EFFECTS.fatigueDivisor
        : 0
      const idlePenalty = idleWeeks >= SATISFACTION_EFFECTS.idleWeeksBeforePenalty
        ? Math.max(0, baseTarget - SATISFACTION_EFFECTS.idleTarget)
        : 0
      const debtPenalty = state.technicalDebt > SATISFACTION_EFFECTS.companyDebtThreshold
        ? SATISFACTION_EFFECTS.companyDebtTargetPenalty
        : 0
      const levelUpBonus = person.level > employee.level ? SATISFACTION_EFFECTS.levelUp : 0
      const target = clamp(baseTarget - fatiguePenalty - idlePenalty - debtPenalty, 0, 100)
      const converged = employee.satisfaction + (target - employee.satisfaction) * SATISFACTION_EFFECTS.convergenceRate
      return { ...person, satisfaction: clamp(converged + oneShot + levelUpBonus, 0, 100), idleWeeks }
    }

    if (workedFatigue !== undefined) {
      const workedProject = workedProjectByEmployeeId.get(employee.id)
      const grown = applyExperience(employee, experienceByEmployeeId.get(employee.id) ?? 0)
      const outcome = released && workedProject
        ? (projects.find((project) => project.id === workedProject.id)?.status === 'failed'
          ? SATISFACTION_EFFECTS.deliveryFailure
          : SATISFACTION_EFFECTS.deliverySuccess)
        : 0
      const target = workedProject ? SATISFACTION_EFFECTS.targets[workedProject.overtime] : SATISFACTION_EFFECTS.idleTarget
      return withSatisfaction({
        ...grown,
        // 実務によるスキル成長はエンジニアだけが得る
        skills: workedProject && employee.role === 'engineer' ? applyOnTheJobSkillGrowth(employee, workedProject) : employee.skills,
        assignedProjectId: released ? null : employee.assignedProjectId,
        fatigue: clamp(employee.fatigue + workedFatigue, 0, 100),
      }, target, outcome, 0)
    }

    if (employee.training) {
      const remainingWeeks = employee.training.remainingWeeks - 1
      const restedFatigue = clamp(employee.fatigue - 8, 0, 100)
      if (remainingWeeks > 0) {
        // 研修中は「干されている」扱いにしない
        return withSatisfaction({ ...employee, fatigue: restedFatigue, training: { ...employee.training, remainingWeeks } }, SATISFACTION_EFFECTS.trainingTarget, 0, 0)
      }
      // 研修終了。効果をまとめて反映する
      const definition = TRAINING_PROGRAMS[employee.training.program]
      const completed = applyExperience(employee, definition.experienceGain)
      const skills = definition.skill
        ? { ...employee.skills, [definition.skill]: clamp(employee.skills[definition.skill] + definition.skillGain, 0, 100) }
        : employee.skills
      logs = addLog({ ...state, logs }, `${employee.name} の研修が完了しました。`)
      return withSatisfaction({ ...completed, skills, fatigue: restedFatigue, training: null }, SATISFACTION_EFFECTS.trainingTarget, SATISFACTION_EFFECTS.trainingCompleted, 0)
    }

    // 営業は案件へ配置できないため、営業活動そのものを稼働とみなす。
    // そうしないと役割上の理由だけで「干されている」判定になり、必ず離職してしまう。
    const salesRecentlyWorked = employee.role === 'sales'
      && state.week - state.lastSalesWeek <= SATISFACTION_EFFECTS.idleWeeksBeforePenalty
    const idleWeeks = salesRecentlyWorked ? 0 : employee.idleWeeks + 1

    // 営業活動をした週の営業は疲労を回復させない
    if (employee.role === 'sales' && state.lastSalesWeek === state.week) return withSatisfaction(employee, SATISFACTION_EFFECTS.targets.none, 0, 0)
    return withSatisfaction({
      ...employee,
      assignedProjectId: released ? null : employee.assignedProjectId,
      fatigue: clamp(employee.fatigue - 8, 0, 100),
    }, salesRecentlyWorked ? SATISFACTION_EFFECTS.targets.none : SATISFACTION_EFFECTS.idleTarget, 0, idleWeeks)
  })

  const nextWeek = state.week + 1

  // 退職判定（spec 5.5）。序盤の理不尽な離職を避けるため FIRST_QUIT_WEEK 以降に限る。
  let remaining = employees
  if (nextWeek > FIRST_QUIT_WEEK) {
    const leaving = employees.filter((employee) => {
      const chance = quitChance(employee, reputation)
      // 乱数は RngService 未導入のため、社員IDと週から決定的に引く
      return chance > 0 && pseudoRandom(hashCode(employee.id) + nextWeek * 31) < chance
    })
    if (leaving.length > 0) {
      const leavingIds = new Set(leaving.map((employee) => employee.id))
      remaining = employees.filter((employee) => !leavingIds.has(employee.id))
      reputation = clamp(reputation - leaving.length * REPUTATION_LOSS_PER_QUIT, 0, 100)
      for (const employee of leaving) {
        logs = addLog({ ...state, logs }, `${employee.name}（Lv.${employee.level}）が退職しました。満足度 ${Math.round(employee.satisfaction)}・疲労 ${employee.fatigue}。`)
      }
      // 退職者が担当していた案件からは自動的に外れる
      remaining = remaining.map((employee) => employee)
    }
  }

  if ((nextWeek - 1) % 4 === 0) {
    const salaries = remaining.reduce((total, employee) => total + employee.salary, 0)
    const fixedCost = salaries + rentPerMonth(state.companyLevel) + projects.filter((project) => project.status === 'development').length * CLOUD_COST_PER_ACTIVE_PROJECT
    cash -= fixedCost
    totalExpense += fixedCost
    // 評判は月末に自然減衰する。維持しなければ天井に張り付かない。
    reputation = clamp(reputation - REPUTATION_MONTHLY_DECAY, 0, 100)
    logs = addLog({ ...state, logs }, `月末処理: 給与・固定費 ${formatYen(fixedCost)}。採用市場が更新されました。`)
  }

  const gameOverReason = cash < 0
    ? '月末の支払いができず倒産しました。'
    : remaining.length === 0
      ? '社員が全員退職し、事業を継続できなくなりました。'
      : nextWeek > 144 ? '3年間の経営を完走しました。' : null
  const candidates = (nextWeek - 1) % 4 === 0 ? createCandidates(state.companyLevel, state.marketBatch + nextWeek, reputation) : state.candidates
  const activeProjects = projects.filter(isProjectActive)
  const companyDebt = activeProjects.length === 0
    ? Math.max(0, state.technicalDebt - 2)
    : clamp(state.technicalDebt * 0.8 + activeProjects.reduce((total, project) => total + project.technicalDebt, 0) / activeProjects.length * 0.2, 0, 100)
  return { ...state, week: nextWeek, cash, totalRevenue, totalExpense, reputation, technicalDebt: companyDebt, employees: remaining, projects, candidates, cashHistory: [...state.cashHistory, cash], logs, gameOverReason }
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
