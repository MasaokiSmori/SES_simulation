import { projectTemplates } from './data/projects'
import { createRng, roller, type Rng } from './services/rngService'
import { findEvent, gameEvents, type EventEffect, type GameEventDefinition } from './data/events'
import { ENDINGS, findEnding, type EndingId, type EndingSummary } from './data/endings'

export { ENDINGS, findEnding } from './data/endings'
export type { EndingId, EndingDefinition, EndingSummary } from './data/endings'

export { gameEvents, findEvent, EVENT_EFFECT_TYPES } from './data/events'
export type { EventEffect, EventEffectType, EventChoice, EventConditions, GameEventDefinition } from './data/events'

export { createRng, createSeed, nextRandom, roller } from './services/rngService'
export type { Rng } from './services/rngService'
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
  /**
   * 休暇が向かう水準。研修より低く、待機より高い。
   * 研修と同じ 80 ＋ 一度きり +8 にすると、1週で終わる休暇では毎週ボーナスが入り、
   * 「デスマーチで酷使 → 毎週休暇で全快」が成立してしまう（実測：残業118週でも満足88、
   * ブラック企業エンディングに到達しなくなった）。休暇は体力を戻すだけで、
   * 働かせ方が満足度を決めるという原則は動かさない。
   */
  vacationTarget: 60,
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

/**
 * PM の効果。単なる進捗の微増ではなく、大型案件の前提条件として機能させる。
 * 補正だけだと「PMを雇うよりエンジニアを増やすほうが3倍効く」ため、
 * 常にエンジニア優先が最適解になっていた（計測で確認）。
 */
export const PM_EFFECTS = {
  /** 進捗補正は 1 + レベル×progressPerLevel（上限 maxProgressBonus） */
  progressPerLevel: 0.06,
  maxProgressBonus: 0.3,
  /** 案件負債の増加を軽減する割合 */
  debtReduction: 0.3,
  /** 担当チームの疲労増加を毎週この量×レベルだけ和らげる */
  fatigueReliefPerLevel: 0.6,
  /** 納期超過時の追加費用・品質低下・顧客満足低下を軽減する割合 */
  delayMitigation: 0.4,
  /** これ以上の推奨人数を持つ案件は、PM不在だと統率が取れず効率が落ちる */
  requiredFromRecommendedPeople: 4,
  /** PM不在時にかかる効率係数 */
  missingPmPenalty: 0.75,
} as const

/** その案件がPMを必要とする規模か。 */
export const requiresProjectManager = (project: Pick<Project, 'recommendedPeople'>) =>
  project.recommendedPeople >= PM_EFFECTS.requiredFromRecommendedPeople

/** PM配置による進捗補正。 */
export const pmProgressModifier = (pmLevel: number) =>
  1 + Math.min(pmLevel * PM_EFFECTS.progressPerLevel, PM_EFFECTS.maxProgressBonus)

/** PM不在による効率低下。大型案件でのみ効く。 */
export const missingPmModifier = (project: Pick<Project, 'recommendedPeople'>, pmLevel: number) =>
  requiresProjectManager(project) && pmLevel === 0 ? PM_EFFECTS.missingPmPenalty : 1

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
/** この値を超えた分だけ、疲労が進捗へペナルティとして効く。 */
export const FATIGUE_PENALTY_FROM = 70

/**
 * 疲労は整数で持つ。PM の軽減（レベル×0.6）などで小数になり、
 * 画面に 86.40000000000002 と出ていた。
 *
 * 満足度（目標値との差×0.08）やスキル（週0.8）は、同じことをすると
 * 変化量が1を下回って進まなくなる／加速するため、状態は小数のまま表示側で丸める。
 * 疲労は週の増減が必ず1以上あるので、状態ごと整数にしても進行が止まらない。
 */
export const clampFatigue = (value: number): number => clamp(Math.round(value), 0, 100)

export const fatigueModifier = (fatigue: number): number =>
  fatigue <= FATIGUE_PENALTY_FROM ? 1 : 1 - (fatigue - FATIGUE_PENALTY_FROM) / 100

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

/**
 * 技術スキル。案件の `requiredSkills` と突き合わせて適合度を出す。
 * security / data は高単価帯（金融・公共・基幹連携・データ基盤）の専門性を表し、
 * 汎用エンジニアのまま上位帯へ進めないようにする役割を持つ。
 */
export type Skills = Record<'web' | 'mobile' | 'infrastructure' | 'security' | 'data', number>

export const SKILL_KEYS: (keyof Skills)[] = ['web', 'mobile', 'infrastructure', 'security', 'data']

/** 専門職として名乗る領域。キャリアアップで1つだけ選ぶ。 */
export type Specialty = keyof Skills

/**
 * キャリアアップ（専門職化）。プレイヤーが手動で選ぶ不可逆な決定。
 *
 * 到達したエンジニアを専門職に固定すると、その領域のスキル上限が解放され、
 * 専門を要求する案件では顧客へ上乗せ請求できる。代わりに給与が恒久的に上がる。
 */
export const CAREER = {
  requiredSkill: 95,
  requiredLevel: 4,
  /** 昇格時にその領域へ加算される値 */
  skillBonus: 15,
  /** 専門領域だけ通常の100を超えられる */
  specialtySkillCap: 115,
  /** 昇給率 */
  salaryRaise: 0.2,
  /** 昇格時に支払う一時費用（月給の何か月分か） */
  promotionCostMonths: 3,
  /**
   * 専門を要求する案件に専門職が参画していれば上乗せされる検収報酬。
   * 人数では積み上がらない。頭数を並べるほど得になると、専門職を量産するのが常に最適になる。
   */
  rewardPremium: 0.15,
} as const

/** 昇格に必要な一時費用。給与に比例させ、上位人材ほど高くつくようにする。 */
export const promotionCost = (employee: Pick<Employee, 'salary'>) =>
  employee.salary * CAREER.promotionCostMonths

/**
 * 現在の会社レベルで抱えられる専門職の上限。
 *
 * 最大レベルでは撤廃する（Infinity）。実力があるのに会社都合で名乗れないのは不自然で、
 * かつ上乗せ報酬は「1案件につき定額15%」で人数では積み上がらないため、
 * カバーに必要な人数を超えて昇格させると給与だけが増える。
 * 頭数の制限を外しても、昇給という経済的な制約がそのまま歯止めになる。
 */
export const specialistCapacity = (companyLevel: number) =>
  companyLevel >= MAX_COMPANY_LEVEL ? Number.POSITIVE_INFINITY : companyLevelDefinition(companyLevel).specialistCapacity

/** すでに専門職になっている社員数。 */
export const specialistCount = (state: Pick<GameState, 'employees'>) =>
  state.employees.filter((employee) => employee.specialty !== null).length

export const SKILL_TITLES: Record<Specialty, string> = {
  web: 'Web', mobile: 'モバイル', infrastructure: 'インフラ', security: 'セキュリティ', data: 'データ',
}

export const SPECIALTY_TITLES: Record<Specialty, string> = {
  web: 'Webエンジニア',
  mobile: 'モバイルエンジニア',
  infrastructure: 'インフラエンジニア',
  security: 'セキュリティエンジニア',
  data: 'データエンジニア',
}

/** そのスキルの上限。専門領域だけ解放される。 */
export const skillCeiling = (employee: Pick<Employee, 'specialty'>, skill: keyof Skills) =>
  employee.specialty === skill ? CAREER.specialtySkillCap : 100

/** キャリアアップできる領域。条件を満たし、まだ専門職になっていないエンジニアだけ。 */
export const availableSpecialties = (employee: Employee): Specialty[] => {
  if (employee.role !== 'engineer' || employee.specialty !== null) return []
  if (employee.level < CAREER.requiredLevel) return []
  return SKILL_KEYS.filter((skill) => employee.skills[skill] >= CAREER.requiredSkill)
}

/**
 * 案件へ参画している専門職による検収報酬の上乗せ率。
 * その案件が要求している領域の専門職だけが対象になる。
 */
export const specialistPremium = (assigned: Employee[], project: Pick<Project, 'requiredSkills'>): number =>
  assigned.some((employee) => employee.specialty !== null && project.requiredSkills[employee.specialty] > 0)
    ? CAREER.rewardPremium
    : 0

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
  /** 案件ではなく社内改善に就いているか */
  internalWork: 'refactoring' | null
  /** キャリアアップで固定した専門領域。null は未昇格。 */
  specialty: Specialty | null
}

export type Candidate = Omit<Employee, 'assignedProjectId' | 'training' | 'idleWeeks' | 'specialty' | 'internalWork'> & {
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

export type TrainingProgram = 'web' | 'mobile' | 'infrastructure' | 'security' | 'data' | 'negotiation' | 'management' | 'leadership' | 'vacation'

export type TrainingProgramDefinition = {
  /** 受講できる職種。スキルが成果に効かない職種へ無駄な投資をさせないための制限。 */
  roles: readonly Role[]
  cost: number
  weeks: number
  skill: keyof Skills | null
  skillGain: number
  experienceGain: number
  /** 修了時に一度だけ差し引く疲労。期間中の週次回復とは別枠で、休暇だけが持つ。 */
  fatigueRelief: number
}

/**
 * 研修プログラム。職種ごとに「成果へ効くステータス」が違うため、受講先も分ける。
 * - エンジニア: スキルが進捗と品質の両方に効くのでスキル研修
 * - 営業 / PM: スキルは成果に使われずレベルだけが効くので、経験値を伸ばす研修
 */
export const TRAINING_PROGRAMS: Record<TrainingProgram, TrainingProgramDefinition> = {
  web: { roles: ['engineer'], cost: 300_000, weeks: 2, skill: 'web', skillGain: 12, experienceGain: 20, fatigueRelief: 0 },
  mobile: { roles: ['engineer'], cost: 300_000, weeks: 2, skill: 'mobile', skillGain: 12, experienceGain: 20, fatigueRelief: 0 },
  infrastructure: { roles: ['engineer'], cost: 300_000, weeks: 2, skill: 'infrastructure', skillGain: 12, experienceGain: 20, fatigueRelief: 0 },
  // 専門研修は汎用スキルより高価。高単価帯へ進むための投資として位置づける
  security: { roles: ['engineer'], cost: 480_000, weeks: 3, skill: 'security', skillGain: 14, experienceGain: 30, fatigueRelief: 0 },
  data: { roles: ['engineer'], cost: 480_000, weeks: 3, skill: 'data', skillGain: 14, experienceGain: 30, fatigueRelief: 0 },
  negotiation: { roles: ['sales'], cost: 400_000, weeks: 2, skill: null, skillGain: 0, experienceGain: 60, fatigueRelief: 0 },
  management: { roles: ['pm'], cost: 400_000, weeks: 2, skill: null, skillGain: 0, experienceGain: 60, fatigueRelief: 0 },
  leadership: { roles: ['engineer', 'sales', 'pm'], cost: 800_000, weeks: 3, skill: null, skillGain: 0, experienceGain: 120, fatigueRelief: 0 },
  /*
   * 休暇。待機させておくだけでも毎週 WEEKLY_FATIGUE_RECOVERY は回復するが、
   * 疲労90の社員を戻すには4週かかり、その間ずっと人が欠ける。
   * 「金を払って1週で戻す」という選択肢をここで作る。合計 8 + 25 = 33 回復。
   */
  vacation: { roles: ['engineer', 'sales', 'pm'], cost: 200_000, weeks: 1, skill: null, skillGain: 0, experienceGain: 0, fatigueRelief: 25 },
}

/**
 * 稼働していない社員が1週で回復する疲労。
 * 待機中・研修中・休暇中に共通で効く。UI の説明にも同じ値を使う。
 */
export const WEEKLY_FATIGUE_RECOVERY = 8

/**
 * 全社の技術的負債。
 *
 * これまでは社員満足度にしか効かず、しかも進行中案件の平均へ勝手に収束するため、
 * プレイヤーが「返す」判断をする場面が存在しなかった。
 * 流入を案件数に比例させることで、規模が大きいほど重くなる制約にする。
 * 後半にだけ効く歯止めがこのゲームには無く、受注し続けるのが常に最適だった。
 */
export const COMPANY_DEBT = {
  /** 進行中案件それぞれの負債から、毎週持ち込まれる割合。件数に比例して効く */
  inflowRate: 0.18,
  /** 進行中案件が無い週の自然減 */
  idleDecay: 2,
  /** これを超えると全案件の進捗と品質が落ち始める */
  penaltyThreshold: 30,
  /** 超過1あたりの進捗低下 */
  progressPenaltyPerPoint: 0.007,
  /** 超過1あたりの品質目標低下 */
  qualityPenaltyPerPoint: 0.15,
  /** 社内改善に就いた社員が1週で減らす量（レベル比例） */
  reductionPerLevel: 0.9,
} as const

/** 全社の負債が全案件の進捗へ与える倍率。閾値までは無害。 */
export const companyDebtProgressModifier = (companyDebt: number): number =>
  Math.max(0.5, 1 - Math.max(0, companyDebt - COMPANY_DEBT.penaltyThreshold) * COMPANY_DEBT.progressPenaltyPerPoint)

/** 全社の負債が品質目標を押し下げる量。 */
export const companyDebtQualityPenalty = (companyDebt: number): number =>
  Math.max(0, companyDebt - COMPANY_DEBT.penaltyThreshold) * COMPANY_DEBT.qualityPenaltyPerPoint

/** 社内改善に就いている社員が、1週で減らせる負債。 */
export const refactoringPower = (employees: Employee[]): number =>
  employees
    .filter((employee) => employee.internalWork === 'refactoring')
    .reduce((total, employee) => total + employee.level * COMPANY_DEBT.reductionPerLevel, 0)

/** その週に持ち込まれる負債。進行中案件の数と負債に比例する。 */
export const companyDebtInflow = (projects: Project[]): number =>
  projects.filter(isProjectActive).reduce((total, project) => total + project.technicalDebt * COMPANY_DEBT.inflowRate, 0)

/** その社員が受講できる研修。 */
export const availableTrainingPrograms = (role: Role): TrainingProgram[] =>
  (Object.keys(TRAINING_PROGRAMS) as TrainingProgram[]).filter((program) => TRAINING_PROGRAMS[program].roles.includes(role))

/** 社内改善に1週就いて得る経験値。案件で稼働するより少し低い。 */
export const EXPERIENCE_PER_REFACTORING_WEEK = 6

/** 営業活動1回で営業が得る経験値。案件で稼働するエンジニアと同水準にしてある。 */
export const EXPERIENCE_PER_SALES_ACTIVITY = 8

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

/**
 * 終了時のリザルト（production.md 9章）。決着した状態から算出する。
 */
export const endingSummary = (state: GameState): EndingSummary => {
  const totalProfit = state.totalRevenue - state.totalExpense
  const employees = state.employees.length
  return {
    weeks: Math.min(state.week - 1, 144),
    cash: state.cash,
    totalRevenue: state.totalRevenue,
    totalProfit,
    profitRate: state.totalRevenue > 0 ? totalProfit / state.totalRevenue : 0,
    peakEmployees: state.results.peakEmployees,
    employees,
    delivered: state.results.delivered,
    failed: state.results.failed,
    overdueWeeks: state.results.overdueWeeks,
    resignations: state.results.resignations,
    overtimeWeeks: state.results.overtimeWeeks,
    averageSatisfaction: employees === 0
      ? 0
      : Math.round(state.employees.reduce((total, employee) => total + employee.satisfaction, 0) / employees),
    reputation: state.reputation,
    technicalDebt: Math.round(state.technicalDebt),
    companyLevel: state.companyLevel,
    specialists: state.employees.filter((employee) => employee.specialty !== null).length,
    marketCap: state.ipo === null ? 0 : Math.round(state.ipo.sharePrice * state.ipo.shares),
    priceGrowth: state.ipo === null ? 0 : state.ipo.sharePrice / state.ipo.offerPrice,
    score: 0,
  }
}

/**
 * 総合スコア。利益だけでなく、人と信頼をどれだけ守れたかを含める。
 * 「稼いだが人が去った」経営が最高評価にならないようにする。
 */
export const endingScore = (summary: EndingSummary): number => Math.max(0, Math.round(
  summary.totalProfit / 1_000_000 * 3
  + summary.delivered * 12
  + summary.reputation * 8
  + summary.averageSatisfaction * 6
  + summary.companyLevel * 120
  + summary.specialists * 40
  // 上場後は市場評価が成績の一部になる。時価総額そのものと、公開価格からの伸び
  + summary.marketCap / 10_000_000
  + (summary.priceGrowth > 0 ? (summary.priceGrowth - 1) * 400 : 0)
  - summary.failed * 90
  - summary.resignations * 60
  - summary.overdueWeeks * 6
  - summary.technicalDebt * 4,
))

/** 決着した状態からエンディングを決める。上から順に評価し、最初に一致したものを採る（spec 12）。 */
export const resolveEnding = (state: GameState): { id: EndingId; summary: EndingSummary } => {
  const base = endingSummary(state)
  const summary = { ...base, score: endingScore(base) }
  if (state.gameOutcome === 'bankrupt') return { id: 'bankrupt', summary }
  if (state.gameOutcome === 'collapsed') return { id: 'collapsed', summary }
  const matched = ENDINGS.find((ending) => ending.matches(summary))
  return { id: matched?.id ?? 'standard', summary }
}

/** SNSなどへ貼れる共有テキスト（production.md 9.1）。 */
export const shareText = (state: GameState): string => {
  const { id, summary } = resolveEnding(state)
  const ending = findEnding(id)
  return [
    `創業3年で売上 ${formatYen(summary.totalRevenue)}。`,
    `納品 ${summary.delivered}件 / 失敗 ${summary.failed}件 / 退職 ${summary.resignations}人。`,
    '',
    `会社タイプ：「${ending.label}」`,
    `総合スコア ${summary.score.toLocaleString()}`,
    '',
    '#DevCompany',
  ].join('\n')
}

/** 発生中のイベント。対象は抽選時に確定させ、選択肢を解決するまで保持する。 */
export type PendingEvent = {
  eventId: string
  targetProjectId: string | null
  targetEmployeeId: string | null
  /** 対象名を埋め込んだ本文。解決時まで表示に使う */
  text: string
}

/** 1週あたりのイベント発生率。 */
export const EVENT_CHANCE_PER_WEEK = 0.16
/** 直近この件数のイベントは再抽選の対象から外し、同じ話が続かないようにする。 */
export const EVENT_HISTORY_COOLDOWN = 4

/** ゲームの決着。見た目と文言を分けるため、理由文とは別に種別を持つ。 */
export type GameOutcome = 'completed' | 'bankrupt' | 'collapsed'

/**
 * 決着した案件の集計。決着済みの案件そのものは保持せず、ここへ畳み込む。
 * セーブの7割が決着済み案件で占められていたため、要約だけを残す。
 */
export type ProjectResults = {
  delivered: number
  failed: number
  /** 納品で得た検収売上の累計 */
  deliveredRevenue: number
  /** 失敗で支払った違約金の累計 */
  penaltiesPaid: number
  /** 納期を超過したまま週を越した回数。炎上の度合いを表す */
  overdueWeeks: number
  /** 自主退職した社員の数（解雇は含めない） */
  resignations: number
  /** 残業させた週の延べ数。ブラック度の指標 */
  overtimeWeeks: number
  /** 在籍が最も多かったときの人数 */
  peakEmployees: number
}

/** 現金推移として保持する週数。増減の方向が読めれば十分なので直近だけを残す。 */
export const CASH_HISTORY_WEEKS = 12

/** 解雇時に支払う退職金の月数。自然退職との非対称をなくすための費用。 */
export const SEVERANCE_MONTHS = 2
export const severancePay = (employee: Employee) => employee.salary * SEVERANCE_MONTHS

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
  loan: Loan
  receivables: Receivable[]
  /** 未上場なら null */
  ipo: Ipo | null
  marketBatch: number
  logs: string[]
  /** 乱数の状態。セーブに含めることで、ロード後も同じ系列が続く（spec 2.1 / 11） */
  rng: Rng
  /** 未決のイベント。これがある間は週送りできない（spec 6） */
  pendingEvent: PendingEvent | null
  /** 発生したイベントのID履歴。同じイベントの連続を避けるのに使う */
  eventHistory: string[]
  results: ProjectResults
  gameOverReason: string | null
  gameOutcome: GameOutcome | null
}

export const CLOUD_COST_PER_ACTIVE_PROJECT = 10_000

/** 現在の会社レベルにおけるオフィス上限人数。 */
export const officeCapacity = (companyLevel: number) => companyLevelDefinition(companyLevel).officeCapacity

/**
 * 年換算した利益。上場前は創業からの平均、上場後もそのまま使う。
 * 週次の増減で暴れないよう、単年ではなく通算から均す。
 */
export const annualizedProfit = (state: GameState): number => {
  const years = Math.max(1, state.week - 1) / 52
  return (state.totalRevenue - state.totalExpense) / years
}

/**
 * 理論時価総額。事業価値（利益 × 倍率 × 質）＋ 手元資金 − 借入残債。
 *
 * 現金を含めるのは会計上の妥当性だけでなく、モデルの一貫性のために必要だった。
 * 事業価値だけで評価すると、上場で株式数が30%増えても分子が増えないため、
 * 上場した瞬間に理論値割れが確定し、株価が下がり続ける（実測で 0.27倍まで落ちた）。
 * 調達した現金を価値に含めることで、発行と調達が釣り合う。
 * 借入を引くので、借金が多いほど時価総額は小さくなる。
 */
export const fairMarketCap = (state: GameState): number => {
  const employees = state.employees.length
  const satisfaction = employees === 0
    ? 0
    : state.employees.reduce((total, employee) => total + employee.satisfaction, 0) / employees
  const quality = (state.reputation / 60)
    * (satisfaction / 70)
    * (1 - state.technicalDebt / 200)
    * (1 - Math.min(0.5, state.results.failed * 0.03))
  const business = Math.max(0, annualizedProfit(state) * IPO.earningsMultiple * quality)
  return Math.max(0, business + state.cash - state.loan.principal)
}

/** 現在の時価総額（上場していなければ理論値）。 */
export const marketCap = (state: GameState): number =>
  state.ipo === null ? fairMarketCap(state) : state.ipo.sharePrice * state.ipo.shares

/** 上場の可否。満たしていない条件を並べて返す。 */
export const ipoStatus = (state: GameState): { blockers: string[]; raise: number } => {
  const blockers: string[] = []
  if (state.ipo !== null) return { blockers: ['すでに上場しています'], raise: 0 }
  if (state.companyLevel < IPO.requiredCompanyLevel) {
    blockers.push(`会社レベル ${state.companyLevel}/${IPO.requiredCompanyLevel}`)
  }
  if (state.reputation < IPO.requiredReputation) {
    blockers.push(`評判 ${state.reputation}/${IPO.requiredReputation}`)
  }
  if (state.totalRevenue < IPO.requiredTotalRevenue) {
    blockers.push(`累計売上 ${formatYen(state.totalRevenue)}/${formatYen(IPO.requiredTotalRevenue)}`)
  }
  // 失敗の「数」ではなく「率」で見る。規模が大きいほど分母も増えるため
  const delivered = state.results.delivered
  if (state.results.failed > Math.max(1, Math.floor(delivered * IPO.maxFailureRate))) {
    blockers.push(`失敗案件 ${state.results.failed}件（納品 ${delivered}件に対し多すぎます）`)
  }
  // 借入は残っていてよい。ただし返済負担が重すぎる会社は上場させない
  const debtCeiling = monthlyFixedCost(state) * IPO.maxDebtMonths
  if (state.loan.principal > debtCeiling) {
    blockers.push(`借入残債 ${formatYen(state.loan.principal)}（上限 ${formatYen(debtCeiling)}）`)
  }
  if (fairMarketCap(state) <= 0) blockers.push('黒字化していません')
  return { blockers, raise: Math.round(fairMarketCap(state) * IPO.raiseRatio) }
}

/** 現在の会社レベルにおける月額家賃。引っ越すほど恒久的に重くなる。 */
export const rentPerMonth = (companyLevel: number) => companyLevelDefinition(companyLevel).rentPerMonth

/**
 * 次の月末に出ていく固定費。給与＋家賃＋進行中案件のクラウド費。
 * 月末処理・UIの表示・借入上限の3箇所で同じ数字を使う必要があるため、ここに集約する。
 */
export const monthlyFixedCost = (state: GameState): number =>
  state.employees.reduce((total, employee) => total + employee.salary, 0)
  + rentPerMonth(state.companyLevel)
  + state.projects.filter((project) => project.status === 'development').length * CLOUD_COST_PER_ACTIVE_PROJECT

/**
 * 銀行融資。資金繰りが唯一の即死要因であるため、立て直しの手段を用意する。
 * ただし「借りれば助かる」を成立させない：
 * - 実績のない会社（レベル1）には貸さない
 * - 上限は月次固定費の1.5倍で、1か月分の穴しか埋められない
 * - 月末の返済は固定費と同じ扱いで、払えなければ従来どおり倒産する
 * - 残債があるうちは引っ越しも昇格もできない（成長を止める）
 */
export const LOAN = {
  requiredCompanyLevel: 2,
  limitMultiplier: 1.5,
  /** 月末に残高へ課す利息。 */
  monthlyInterestRate: 0.03,
  /** 月末に返す元本の割合。残高がこれ未満なら全額返す。 */
  monthlyPrincipalRate: 1 / 12,
} as const

/**
 * 入金予定（売掛金）。イベントで先送りされた入金を、期日にまとめて受け取る。
 * 「支払いを待ってほしい」を永久の損失にしないための仕組み。
 */
export type Receivable = {
  /** 入金される週。この週の週送りで cash へ入る */
  dueWeek: number
  amount: number
  /** ログとUIに出す由来 */
  label: string
}

/** 入金の先送り期間。ゲーム内の「1か月」に合わせる。 */
export const DEFERRED_CASH_WEEKS = 4

/**
 * 上場（IPO）。Lv5 の先にある最終目標。
 *
 * 株価は「理論株価（ファンダメンタルズ）」と「実際の株価」を分けて持つ。
 * 実際の株価は毎週たしかに揺れるが、上がる確率が理論値との乖離と直近の業績で
 * 条件付けられているため、経営が良ければ長期的には理論値へ寄っていく。
 * 乱数は既存の決定論的PRNGを使うので、同じシードなら同じ値動きになる。
 */
export type Ipo = {
  /** 上場した週 */
  listedWeek: number
  /** 発行済株式数。上場時の新株発行で増える */
  shares: number
  sharePrice: number
  /** 上場時に調達した額 */
  raised: number
  /** 上場時の株価。値上がり率の基準にする */
  offerPrice: number
  /** 到達した最高株価 */
  peakPrice: number
}

/** 上場の条件と、株価の決まり方。 */
export const IPO = {
  requiredCompanyLevel: 5,
  requiredReputation: 70,
  requiredTotalRevenue: 2_000_000_000,
  /** 納品数に対して許容される失敗案件の割合 */
  maxFailureRate: 0.1,
  /** 借入は残っていてよいが、月次固定費のこの倍数まで */
  maxDebtMonths: 3,
  /** 上場時に発行する株式数 */
  shares: 1_000_000,
  /** 新株発行で市場から調達する割合（＝希薄化率） */
  raiseRatio: 0.3,
  /** 理論時価総額 ＝ 年換算利益 × これ */
  earningsMultiple: 12,
  /** 1週あたりの値動き幅 */
  weeklyVolatility: 0.035,
  /** 理論値との乖離が上昇確率へ効く強さ */
  reversionStrength: 0.9,
  /** 上場を維持できなくなる下限（上場価格に対する比率）。下回ると上場廃止 */
  delistingRatio: 0.25,
} as const

export type Loan = {
  /** 現在の借入残高 */
  principal: number
  /** 累計借入額（決算表示用） */
  totalBorrowed: number
  /** 累計支払利息（決算表示用。totalExpense にも含まれる） */
  totalInterest: number
}

export const NO_LOAN: Loan = { principal: 0, totalBorrowed: 0, totalInterest: 0 }

/** 会社が背負える上限。レベル1では借りられない。 */
export const loanLimit = (state: GameState): number =>
  state.companyLevel < LOAN.requiredCompanyLevel
    ? 0
    : Math.round(monthlyFixedCost(state) * LOAN.limitMultiplier)

/** いま追加で借りられる額。 */
export const borrowableAmount = (state: GameState): number =>
  Math.max(0, loanLimit(state) - state.loan.principal)

/** 次の月末に出ていく返済額（利息＋元本）。残高が無ければ0。 */
export const monthlyLoanPayment = (loan: Loan): { interest: number; principal: number; total: number } => {
  if (loan.principal <= 0) return { interest: 0, principal: 0, total: 0 }
  const interest = Math.round(loan.principal * LOAN.monthlyInterestRate)
  const principal = Math.min(loan.principal, Math.max(1, Math.round(loan.principal * LOAN.monthlyPrincipalRate)))
  return { interest, principal, total: interest + principal }
}

/** 借り入れる。上限とレベル条件を満たさない要求は無視する。 */
export const borrowMoney = (state: GameState, amount: number): GameState => {
  if (isGameOver(state)) return state
  const requested = Math.floor(amount)
  if (!Number.isFinite(requested) || requested <= 0) return state
  if (requested > borrowableAmount(state)) return state

  return {
    ...state,
    cash: state.cash + requested,
    loan: {
      principal: state.loan.principal + requested,
      totalBorrowed: state.loan.totalBorrowed + requested,
      totalInterest: state.loan.totalInterest,
    },
    logs: addLog(state, `銀行から ${formatYen(requested)} を借り入れました（残債 ${formatYen(state.loan.principal + requested)}・月利 ${(LOAN.monthlyInterestRate * 100).toFixed(0)}%）。`),
  }
}

/** 任意の額をいつでも繰上返済する。手元資金と残債を超える分は切り詰める。 */
export const repayLoan = (state: GameState, amount: number): GameState => {
  if (isGameOver(state)) return state
  const requested = Math.floor(amount)
  if (!Number.isFinite(requested) || requested <= 0) return state
  const paid = Math.min(requested, state.loan.principal, Math.max(0, state.cash))
  if (paid <= 0) return state

  const principal = state.loan.principal - paid
  return {
    ...state,
    cash: state.cash - paid,
    loan: { ...state.loan, principal },
    logs: addLog(state, principal === 0
      ? `${formatYen(paid)} を返済し、借入を完済しました。`
      : `${formatYen(paid)} を繰上返済しました（残債 ${formatYen(principal)}）。`),
  }
}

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

const createSalesOffers = (state: GameState, salesPeople: Employee[]): { offers: Project[]; rng: Rng } => {
  const totalLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const reputation = reputationEffect(state.reputation)
  const negotiationBonus = salesPeople
    .filter((employee) => employee.traits.includes('交渉上手'))
    .reduce((total, employee) => total + employee.level * 0.015, 0)
  const offerCount = Math.min(6, 2 + salesPeople.length + Math.floor(totalLevel / 4) + reputation.offerCountBonus)
  const rewardMultiplier = (1 + totalLevel * 0.025 + negotiationBonus) * reputation.rewardMultiplier
  const upfrontMultiplier = (1 + totalLevel * 0.015 + negotiationBonus * 0.5) * reputation.upfrontMultiplier
  const catalogue = availableTemplates(state.companyLevel, state.reputation)

  // 帯の中からシャッフルして選ぶ。足りない分は重複を許して補い、その場合は紹介案件として出す
  const roll = roller(state.rng)
  const shuffled = roll.shuffle(catalogue)
  const offers = Array.from({ length: offerCount }, (_, index) => {
    const fromShuffle = index < shuffled.length
    const template = fromShuffle ? shuffled[index] : roll.pick(catalogue)
    const offer = createOffer(template, state.marketBatch * 10 + index + 1)
    // 同じ案件でも条件は毎回ぶれる
    const variation = roll.between(0.9, 1.12)
    return {
      ...offer,
      name: fromShuffle ? offer.name : `${offer.name}（紹介案件）`,
      reward: Math.round(offer.reward * rewardMultiplier * variation),
      upfrontPayment: Math.round(offer.upfrontPayment * upfrontMultiplier * variation),
    }
  })
  return { offers, rng: roll.state() }
}

/**
 * 決定性を保ったまま候補者に散らばりを与えるための擬似乱数。
 * spec 2.1 が求める `RngService` が入るまでの暫定実装で、同じ seed からは常に同じ値を返す。
 */
const CANDIDATE_FAMILY_NAMES = ['小林', '渡辺', '山本', '中村', '斎藤', '藤井', '岡田', '長谷川', '村上', '大野', '三浦', '福田']
const CANDIDATE_GIVEN_NAMES = ['陽介', '彩', '直人', '智子', '拓海', '美穂', '涼', '悠真', '結衣', '健太', '真司', '香織']
const CANDIDATE_TRAITS = ['新技術好き', 'メンター', '交渉上手', '高速実装', '完璧主義', '火消し屋', 'レガシー職人', 'ムードメーカー']

/**
 * 会社レベルに応じた採用候補を生成する。
 * レベルが上がるほど候補のレベル・スキルが高くなるが、要求給与と一時金も上がる。
 */
/**
 * 月末に入れ替わる採用候補の人数。
 *
 * 会社レベルを上げるには人数の条件を満たす必要があり、必要数は
 * 12 → 21 → 35 → 56人 と増えていく（Lv4→Lv5 だけで +21人）。
 * 候補が3人固定のままだと、上位レベルでは毎月全員を採り続けても
 * 何か月もかかり、成長そのものが待ち時間になっていた。
 * 候補の「質」は評判が決めるので、ここでは「量」だけをレベルに連動させる。
 */
export const candidateCount = (companyLevel: number): number => 1 + companyLevel * 2

const createCandidates = (companyLevel: number, batch: number, reputation: number, rng: Rng): { candidates: Candidate[]; rng: Rng } => {
  const roll = roller(rng)
  const candidates = Array.from({ length: candidateCount(companyLevel) }, (_, index) => {
    const roleRoll = roll.next()
    const role: Role = roleRoll < 0.6 ? 'engineer' : roleRoll < 0.8 ? 'sales' : 'pm'
    const level = Math.round(clamp(1 + companyLevel * 0.55 + roll.next() * 1.7, 1, MAX_LEVEL))
    const focus = roll.next()
    const base = 24 + companyLevel * 8 + level * 6 + reputationEffect(reputation).candidateSkillBonus
    const spread = (weight: number) => Math.round(clamp(base * weight + roll.next() * 14, 0, 96))
    // 重心をずらして Web寄り・インフラ寄り・モバイル寄り・専門寄りの人材を作り分ける
    const skills: Skills = role === 'sales'
      ? { web: 0, mobile: 0, infrastructure: 0, security: 0, data: 0 }
      : {
        web: spread(focus < 0.35 ? 1.35 : focus < 0.6 ? 0.55 : focus < 0.8 ? 0.8 : 0.6),
        mobile: spread(focus < 0.35 ? 0.45 : focus < 0.6 ? 0.4 : focus < 0.8 ? 1.3 : 0.35),
        infrastructure: spread(focus < 0.35 ? 0.5 : focus < 0.6 ? 1.35 : focus < 0.8 ? 0.45 : 0.7),
        security: spread(focus < 0.8 ? 0.4 : 1.25),
        data: spread(focus < 0.8 ? 0.35 : 1.15),
      }
    const salary = Math.round((250_000 + level * 72_000 + companyLevel * 18_000 + roll.next() * 60_000) / 10_000) * 10_000

    return {
      id: `candidate-${batch}-${index}`,
      name: `${roll.pick(CANDIDATE_FAMILY_NAMES)} ${roll.pick(CANDIDATE_GIVEN_NAMES)}`,
      role,
      level,
      experience: 0,
      salary,
      fatigue: 0,
      satisfaction: 70,
      skills,
      traits: [roll.pick(CANDIDATE_TRAITS)],
      joiningBonus: Math.round(salary * 0.5 / 10_000) * 10_000,
      hiringFee: Math.round(salary * 0.35 / 10_000) * 10_000,
    }
  })
  return { candidates, rng: roll.state() }
}

/**
 * 新規ゲームの状態。`seed` を渡すと同じ盤面を再現できる（テストと再現報告のため）。
 * 実際のプレイでは `createSeed()` を渡し、周回ごとに違う展開になるようにする。
 */
export const DEFAULT_SEED = 1

export const createInitialState = (seed: number = DEFAULT_SEED): GameState => {
  const startingRng = createRng(seed)
  // 初期案件もシードから選ぶ。ここを固定にすると、周回の入り口が毎回同じになる
  const openingRoll = roller(startingRng)
  const openingOffers = openingRoll.shuffle(availableTemplates(1, 20))
    .slice(0, 5)
    .map((template, index) => {
      const offer = createOffer(template, index)
      const variation = openingRoll.between(0.92, 1.1)
      return {
        ...offer,
        reward: Math.round(offer.reward * variation),
        upfrontPayment: Math.round(offer.upfrontPayment * variation),
      }
    })
  const initial = createCandidates(1, 1, 20, openingRoll.state())
  return {
  week: 1,
  cash: 20_000_000,
  totalRevenue: 0,
  totalExpense: 0,
  reputation: 20,
  technicalDebt: 0,
  companyLevel: 1,
  employees: [
    { id: 'emp-001', name: '佐藤 拓也', role: 'engineer', level: 3, salary: 420_000, fatigue: 0, satisfaction: 70, skills: { web: 70, mobile: 30, infrastructure: 45, security: 25, data: 20 }, traits: ['高速実装'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-002', name: '田中 美咲', role: 'engineer', level: 2, salary: 360_000, fatigue: 0, satisfaction: 70, skills: { web: 55, mobile: 45, infrastructure: 25, security: 20, data: 15 }, traits: ['完璧主義'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-003', name: '鈴木 健', role: 'engineer', level: 2, salary: 350_000, fatigue: 0, satisfaction: 70, skills: { web: 35, mobile: 20, infrastructure: 65, security: 40, data: 25 }, traits: ['火消し屋'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-004', name: '高橋 玲奈', role: 'sales', level: 2, salary: 340_000, fatigue: 0, satisfaction: 70, skills: { web: 0, mobile: 0, infrastructure: 0, security: 0, data: 0 }, traits: ['ムードメーカー'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-005', name: '山田 翔', role: 'engineer', level: 3, salary: 440_000, fatigue: 0, satisfaction: 72, skills: { web: 78, mobile: 35, infrastructure: 30, security: 30, data: 35 }, traits: ['メンター'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-006', name: '中島 海', role: 'engineer', level: 2, salary: 370_000, fatigue: 0, satisfaction: 69, skills: { web: 30, mobile: 20, infrastructure: 72, security: 45, data: 20 }, traits: ['レガシー職人'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-007', name: '伊藤 真央', role: 'engineer', level: 2, salary: 360_000, fatigue: 0, satisfaction: 74, skills: { web: 42, mobile: 68, infrastructure: 25, security: 20, data: 30 }, traits: ['新技術好き'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-008', name: '加藤 恒一', role: 'sales', level: 3, salary: 410_000, fatigue: 0, satisfaction: 71, skills: { web: 0, mobile: 0, infrastructure: 0, security: 0, data: 0 }, traits: ['交渉上手'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-009', name: '森田 恒一', role: 'pm', level: 3, salary: 490_000, fatigue: 0, satisfaction: 70, skills: { web: 45, mobile: 25, infrastructure: 40, security: 30, data: 25 }, traits: ['火消し屋'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
    { id: 'emp-010', name: '吉田 紗季', role: 'pm', level: 2, salary: 430_000, fatigue: 0, satisfaction: 73, skills: { web: 50, mobile: 35, infrastructure: 30, security: 25, data: 30 }, traits: ['完璧主義'], experience: 0, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null },
  ],
  offers: openingOffers,
  projects: [],
  candidates: initial.candidates,
  rng: initial.rng,
  cashHistory: [20_000_000],
  results: { delivered: 0, failed: 0, deliveredRevenue: 0, penaltiesPaid: 0, overdueWeeks: 0, resignations: 0, overtimeWeeks: 0, peakEmployees: 10 },
  lastSalesWeek: 0,
  loan: NO_LOAN,
  receivables: [],
  ipo: null,
  marketBatch: 1,
  logs: ['創業しました。案件を選び、エンジニアを配置してください。'],
  gameOverReason: null,
  gameOutcome: null,
  pendingEvent: null,
  eventHistory: [],
  }
}

/**
 * 決着後は盤面を触れなくする。倒産や完走のあとに受注・採用・研修ができてしまうと、
 * リザルトが指している数字と実際の状態がずれていく。
 */
export const isGameOver = (state: GameState): boolean => state.gameOverReason !== null

const addLog = (state: GameState, message: string) => [message, ...state.logs].slice(0, 12)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** 受注済みで、まだ決着していない案件。人員配置と週次解決の対象になる。 */
export const isProjectActive = (project: Project): boolean =>
  project.status === 'accepted' || project.status === 'development' || project.status === 'at_risk'

/** 納品・失敗で決着済みの案件。新規配置も週次解決も行わない。 */
export const isProjectClosed = (project: Project): boolean =>
  project.status === 'completed' || project.status === 'failed'

export const acceptProject = (state: GameState, projectId: string): GameState => {
  if (isGameOver(state)) return state

  const offer = state.offers.find((project) => project.id === projectId)
  if (!offer) return state

  const project: Project = { ...offer, id: `project-${offer.id}`, status: 'accepted' }
  return {
    ...state,
    cash: state.cash + project.upfrontPayment,
    totalRevenue: state.totalRevenue + project.upfrontPayment,
    offers: state.offers.filter((candidate) => candidate.id !== projectId),
    projects: [...state.projects, project],
    logs: addLog(state, `「${project.name}」を受注。着手金 ${formatYen(project.upfrontPayment)} を受領。`),
  }
}

/**
 * 案件へ配置できる状態か。
 * 営業は案件ではなく営業活動で働くため対象外。研修中・配置済みも対象外。
 *
 * 同じ条件を `assignEmployee` の拒否判定・配置ドロワーの候補・社員欄の待機表示で使う。
 * 3箇所に書き分けると、強調表示だけが実態からずれる。
 */
export const isAvailableForAssignment = (employee: Employee): boolean =>
  !employee.assignedProjectId && !employee.training && !employee.internalWork && employee.role !== 'sales'

/**
 * 営業が稼働扱いか。営業は案件へ配置できないため、営業活動そのものを仕事とみなす。
 * 最後の営業活動から `idleWeeksBeforePenalty` 週を過ぎると「干されている」判定に入り、
 * 満足度が落ちて離職へ向かう。社員欄の状態表示もこの判定を使う。
 */
export const isSalesActive = (state: GameState): boolean =>
  state.week - state.lastSalesWeek <= SATISFACTION_EFFECTS.idleWeeksBeforePenalty

/**
 * 上場する。新株を発行して市場から資金を調達する。
 * 引っ越しと同じく不可逆で、以後は株価が毎週動き、決算にも反映される。
 */
export const goPublic = (state: GameState): GameState => {
  if (isGameOver(state)) return state
  const { blockers, raise } = ipoStatus(state)
  if (blockers.length > 0) return state

  // 上場時の株価は理論時価総額を発行済株式数で割ったもの
  const offerPrice = Math.max(1, Math.round(fairMarketCap(state) / IPO.shares))
  return {
    ...state,
    cash: state.cash + raise,
    ipo: {
      listedWeek: state.week,
      shares: Math.round(IPO.shares * (1 + IPO.raiseRatio)),
      sharePrice: offerPrice,
      offerPrice,
      raised: raise,
      peakPrice: offerPrice,
    },
    logs: addLog(state, `株式を公開しました。公開価格 ${formatYen(offerPrice)}・時価総額 ${formatYen(fairMarketCap(state))}、`
      + `新株発行により ${formatYen(raise)} を調達しました。`),
  }
}

/**
 * 上場後の週次の株価。
 *
 * 値動きそのものは確率的だが、上がる確率は「理論株価との乖離」と
 * 「その週の業績シグナル」で条件付ける。だから割安なら戻りやすく、
 * 炎上や離職が続けば下がりやすい。単なるランダムウォークにはしない。
 */
export const nextSharePrice = (
  state: GameState,
  ipo: Ipo,
  signal: { failedThisWeek: number; resignedThisWeek: number; overdueThisWeek: number },
  rng: Rng,
): { sharePrice: number; rng: Rng } => {
  const roll = roller(rng)
  const fairPrice = Math.max(1, fairMarketCap(state) / ipo.shares)
  // 理論値より安ければ上がりやすく、高ければ下がりやすい
  const gap = clamp((fairPrice - ipo.sharePrice) / ipo.sharePrice, -1, 1)
  const shock = signal.failedThisWeek * 0.18 + signal.resignedThisWeek * 0.06 + signal.overdueThisWeek * 0.03
  const upChance = clamp(0.5 + gap * IPO.reversionStrength - shock, 0.1, 0.9)

  const magnitude = IPO.weeklyVolatility * (0.4 + roll.next())
  const moved = roll.chance(upChance)
    ? ipo.sharePrice * (1 + magnitude)
    : ipo.sharePrice * (1 - magnitude)
  return { sharePrice: Math.max(1, Math.round(moved)), rng: roll.state() }
}

/**
 * 社内改善（リファクタリング）へ回す。案件には参画しないが、全社の技術的負債を毎週減らす。
 * 稼ぐ人と直す人の配分が、規模が大きいほど重い判断になる。
 */
export const assignRefactoring = (state: GameState, employeeId: string): GameState => {
  if (isGameOver(state)) return state
  const employee = state.employees.find((person) => person.id === employeeId)
  // 負債を直せるのは実装する人。営業は対象外
  if (!employee || employee.role === 'sales') return state
  if (employee.assignedProjectId || employee.training || employee.internalWork) return state

  return {
    ...state,
    employees: state.employees.map((person) => person.id === employeeId
      ? { ...person, internalWork: 'refactoring' as const, idleWeeks: 0 }
      : person),
    logs: addLog(state, `${employee.name} を社内改善へ回しました（全社の技術的負債を毎週 -${(employee.level * COMPANY_DEBT.reductionPerLevel).toFixed(1)}）。`),
  }
}

/** 社内改善から外して待機へ戻す。 */
export const leaveRefactoring = (state: GameState, employeeId: string): GameState => {
  if (isGameOver(state)) return state
  const employee = state.employees.find((person) => person.id === employeeId)
  if (!employee || employee.internalWork === null) return state

  return {
    ...state,
    employees: state.employees.map((person) => person.id === employeeId
      ? { ...person, internalWork: null, idleWeeks: 0 }
      : person),
    logs: addLog(state, `${employee.name} を社内改善から外しました。`),
  }
}

export const assignEmployee = (state: GameState, projectId: string, employeeId: string): GameState => {
  if (isGameOver(state)) return state

  const project = state.projects.find((candidate) => candidate.id === projectId)
  const employee = state.employees.find((candidate) => candidate.id === employeeId)
  // spec 4.3: 完了・失敗した案件には新規配置できない。研修中の社員も配置対象にしない
  if (!project || !employee || isProjectClosed(project) || !isAvailableForAssignment(employee)) return state

  return {
    ...state,
    employees: state.employees.map((candidate) => candidate.id === employeeId ? { ...candidate, assignedProjectId: projectId } : candidate),
    logs: addLog(state, `${employee.name} を「${project.name}」へ配置。`),
  }
}

const updateProject = (state: GameState, projectId: string, patch: Partial<Project>): GameState => {
  if (isGameOver(state)) return state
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
  if (isGameOver(state)) return state

  if (state.lastSalesWeek === state.week) return state
  const salesPeople = state.employees.filter((employee) => employee.role === 'sales')
  if (salesPeople.length === 0) return state

  const salesLevel = salesPeople.reduce((total, employee) => total + employee.level, 0)
  const generated = createSalesOffers(state, salesPeople)
  const salesMoodRelief = salesPeople.some((employee) => employee.traits.includes('ムードメーカー')) ? 2 : 0
  const salesFatigue = Math.max(1, 10 - salesPeople.length * 2 - salesMoodRelief)
  return {
    ...state,
    offers: generated.offers,
    rng: generated.rng,
    // 営業は案件へ配置できないため、営業活動そのものを成長機会にする
    employees: state.employees.map((employee) => employee.role === 'sales'
      ? applyExperience({ ...employee, fatigue: clampFatigue(employee.fatigue + salesFatigue) }, EXPERIENCE_PER_SALES_ACTIVITY)
      : employee),
    lastSalesWeek: state.week,
    marketBatch: state.marketBatch + 1,
    logs: addLog(state, `営業活動を実施（営業${salesPeople.length}人・営業力Lv.${salesLevel}・評判${state.reputation}）。${generated.offers.length}件の案件候補を獲得し、条件交渉に成功しました。`),
  }
}

export const hireCandidate = (state: GameState, candidateId: string): GameState => {
  if (isGameOver(state)) return state

  const candidate = state.candidates.find((person) => person.id === candidateId)
  const hiringCost = candidate ? candidate.joiningBonus + candidate.hiringFee : 0
  if (!candidate || state.employees.length >= officeCapacity(state.companyLevel) || state.cash < hiringCost) return state

  const employee: Employee = { ...candidate, assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null }
  return {
    ...state,
    cash: state.cash - hiringCost,
    totalExpense: state.totalExpense + hiringCost,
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
  // 借金を抱えたまま規模を広げさせない。家賃が上がって返済がさらに苦しくなる
  if (state.loan.principal > 0) {
    blockers.push(`借入残債 ${formatYen(state.loan.principal)} の完済`)
  }
  return { next, blockers }
}

/**
 * オフィス引っ越しで会社レベルを1つ上げる。
 * 一時費用を支払い、オフィス上限と受注できる案件帯が広がる代わりに、家賃が恒久的に上がる。
 */
export const moveOffice = (state: GameState): GameState => {
  if (isGameOver(state)) return state

  const { next, blockers } = officeMoveStatus(state)
  if (!next || blockers.length > 0) return state

  return {
    ...state,
    cash: state.cash - next.movingCost,
    totalExpense: state.totalExpense + next.movingCost,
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
/**
 * その研修を受けて意味があるか。
 * スキルが上限に達している／レベルが上限で経験値が捨てられる場合は、費用が無駄になるので受講させない。
 */
export const trainingImprovesEmployee = (employee: Employee, program: TrainingProgram): boolean => {
  const definition = TRAINING_PROGRAMS[program]
  if (!definition.roles.includes(employee.role)) return false
  // 休暇は疲れていなければ意味がない（スキル上限・レベル上限と同じ扱い）
  if (definition.fatigueRelief > 0) return employee.fatigue > 0
  if (definition.skill) return employee.skills[definition.skill] < skillCeiling(employee, definition.skill)
  return employee.level < MAX_LEVEL
}

/**
 * キャリアアップして専門職になる。プレイヤーが明示的に選ぶ不可逆な決定で、
 * 一度決めた専門は変更できない。給与が恒久的に上がる代わりに、
 * 専門領域のスキル上限が解放され、その領域を要求する案件で上乗せ請求ができる。
 */
export const promoteEmployee = (state: GameState, employeeId: string, specialty: Specialty): GameState => {
  if (isGameOver(state)) return state

  const employee = state.employees.find((person) => person.id === employeeId)
  if (!employee || !availableSpecialties(employee).includes(specialty)) return state
  if (specialistCount(state) >= specialistCapacity(state.companyLevel)) return state
  // 昇格は給与を恒久的に上げる。返済中に固定費を増やさせない
  if (state.loan.principal > 0) return state

  const cost = promotionCost(employee)
  if (state.cash < cost) return state

  const raisedSalary = Math.round(employee.salary * (1 + CAREER.salaryRaise) / 10_000) * 10_000
  return {
    ...state,
    cash: state.cash - cost,
    totalExpense: state.totalExpense + cost,
    employees: state.employees.map((person) => person.id === employeeId
      ? {
        ...person,
        specialty,
        skills: { ...person.skills, [specialty]: clamp(person.skills[specialty] + CAREER.skillBonus, 0, CAREER.specialtySkillCap) },
        salary: raisedSalary,
      }
      : person),
    logs: addLog(
      state,
      `${employee.name} が${SPECIALTY_TITLES[specialty]}へキャリアアップしました。`
      + `${SKILL_TITLES[specialty]} +${CAREER.skillBonus}、一時費用 ${formatYen(cost)}、`
      + `月給 ${formatYen(employee.salary)} → ${formatYen(raisedSalary)}。`,
    ),
  }
}

/** その条件を今の状態が満たしているか。すべて AND で評価する（spec 7.1）。 */
const matchesConditions = (event: GameEventDefinition, state: GameState): boolean => {
  const c = event.conditions
  if (c.minWeek !== undefined && state.week < c.minWeek) return false
  if (c.maxWeek !== undefined && state.week > c.maxWeek) return false
  if (c.minCompanyLevel !== undefined && state.companyLevel < c.minCompanyLevel) return false
  if (c.minReputation !== undefined && state.reputation < c.minReputation) return false
  if (c.minCompanyDebt !== undefined && state.technicalDebt < c.minCompanyDebt) return false
  if (c.requiresActiveProject && eventProjectPool(event, state).length === 0) return false
  if ((c.requiresEmployee || c.requiresEmployeeFatigueOver !== undefined) && eventEmployeePool(event, state).length === 0) return false
  if (c.maxAverageSatisfaction !== undefined) {
    if (state.employees.length === 0) return false
    const average = state.employees.reduce((total, employee) => total + employee.satisfaction, 0) / state.employees.length
    if (average > c.maxAverageSatisfaction) return false
  }
  return true
}

const eventProjectPool = (event: GameEventDefinition, state: GameState): Project[] =>
  state.projects.filter((project) => isProjectActive(project)
    && (event.conditions.minProjectDebt === undefined || project.technicalDebt >= event.conditions.minProjectDebt))

const eventEmployeePool = (event: GameEventDefinition, state: GameState): Employee[] =>
  state.employees.filter((employee) => employee.training === null
    && (event.conditions.requiresEmployeeFatigueOver === undefined
      || employee.fatigue > event.conditions.requiresEmployeeFatigueOver))

/**
 * 今週イベントが起きるかを抽選する。起きる場合は対象を確定させた `PendingEvent` を返す。
 * 直近に出たイベントは候補から外し、同じ話が続かないようにする。
 */
export const rollEvent = (state: GameState, rng: Rng): { pending: PendingEvent | null; rng: Rng } => {
  const roll = roller(rng)
  if (!roll.chance(EVENT_CHANCE_PER_WEEK)) return { pending: null, rng: roll.state() }

  const recent = new Set(state.eventHistory.slice(-EVENT_HISTORY_COOLDOWN))
  const candidates = gameEvents.filter((event) => !recent.has(event.id) && matchesConditions(event, state))
  if (candidates.length === 0) return { pending: null, rng: roll.state() }

  const totalWeight = candidates.reduce((total, event) => total + event.weight, 0)
  let ticket = roll.next() * totalWeight
  const chosen = candidates.find((event) => (ticket -= event.weight) < 0) ?? candidates[0]

  const projects = eventProjectPool(chosen, state)
  const employees = eventEmployeePool(chosen, state)
  const targetProject = projects.length > 0 ? roll.pick(projects) : null
  const targetEmployee = employees.length > 0 ? roll.pick(employees) : null

  return {
    pending: {
      eventId: chosen.id,
      targetProjectId: targetProject?.id ?? null,
      targetEmployeeId: targetEmployee?.id ?? null,
      text: chosen.text
        .replace('{project}', targetProject?.name ?? '進行中の案件')
        .replace('{employee}', targetEmployee?.name ?? '社員'),
    },
    rng: roll.state(),
  }
}

/** ホワイトリスト化された効果を1つ適用する。データ側から触れるのはここに並ぶ範囲だけ。 */
const applyEventEffect = (state: GameState, pending: PendingEvent, effect: EventEffect): GameState => {
  const value = effect.value
  const onProject = (update: (project: Project) => Project): GameState => ({
    ...state,
    projects: state.projects.map((project) => project.id === pending.targetProjectId ? update(project) : project),
  })
  const onEmployee = (update: (employee: Employee) => Employee): GameState => ({
    ...state,
    employees: state.employees.map((employee) => employee.id === pending.targetEmployeeId ? update(employee) : employee),
  })
  const onTeam = (update: (employee: Employee) => Employee): GameState => ({
    ...state,
    employees: state.employees.map((employee) => employee.assignedProjectId === pending.targetProjectId ? update(employee) : employee),
  })
  const onEveryone = (update: (employee: Employee) => Employee): GameState => ({
    ...state,
    employees: state.employees.map(update),
  })

  switch (effect.type) {
    case 'cash':
      return { ...state, cash: state.cash + value, totalExpense: value < 0 ? state.totalExpense - value : state.totalExpense }
    case 'deferredCash':
      // 今は出ていくが、期日に同額が戻る。支出としては計上しない（損失ではなく遅延のため）
      return {
        ...state,
        cash: state.cash - value,
        receivables: [
          ...state.receivables,
          { dueWeek: state.week + DEFERRED_CASH_WEEKS, amount: value, label: findEvent(pending.eventId)?.title ?? '入金予定' },
        ],
      }
    case 'reputation':
      return { ...state, reputation: clamp(state.reputation + value, 0, 100) }
    case 'companyDebt':
      return { ...state, technicalDebt: clamp(state.technicalDebt + value, 0, 100) }
    case 'projectProgress':
      return onProject((project) => ({ ...project, progress: clamp(project.progress + value, 0, project.requiredWork) }))
    case 'projectQuality':
      return onProject((project) => ({ ...project, quality: clamp(project.quality + value, 0, 100) }))
    case 'projectDebt':
      return onProject((project) => ({ ...project, technicalDebt: clamp(project.technicalDebt + value, 0, 100) }))
    case 'clientSatisfaction':
      return onProject((project) => ({ ...project, clientSatisfaction: clamp(project.clientSatisfaction + value, 0, 100) }))
    case 'projectDeadline':
      return onProject((project) => ({ ...project, remainingWeeks: project.remainingWeeks + value }))
    case 'teamFatigue':
      return onTeam((employee) => ({ ...employee, fatigue: clampFatigue(employee.fatigue + value) }))
    case 'teamSatisfaction':
      return onTeam((employee) => ({ ...employee, satisfaction: clamp(employee.satisfaction + value, 0, 100) }))
    case 'employeeFatigue':
      return onEmployee((employee) => ({ ...employee, fatigue: clampFatigue(employee.fatigue + value) }))
    case 'employeeSatisfaction':
      return onEmployee((employee) => ({ ...employee, satisfaction: clamp(employee.satisfaction + value, 0, 100) }))
    case 'employeeSalary':
      return onEmployee((employee) => ({ ...employee, salary: Math.max(0, employee.salary + value) }))
    case 'employeeExperience':
      return onEmployee((employee) => applyExperience(employee, value))
    case 'allFatigue':
      return onEveryone((employee) => ({ ...employee, fatigue: clampFatigue(employee.fatigue + value) }))
    case 'allSatisfaction':
      return onEveryone((employee) => ({ ...employee, satisfaction: clamp(employee.satisfaction + value, 0, 100) }))
    case 'allSalary':
      return onEveryone((employee) => ({ ...employee, salary: Math.max(0, employee.salary + value) }))
    case 'allExperience':
      return onEveryone((employee) => applyExperience(employee, value))
  }
}

/**
 * 発生中のイベントに回答する。効果を即時に反映し、週送りを再開できる状態に戻す。
 * spec 6 のとおり、未処理のイベントがある間は週送りできない。
 */
export const resolveEvent = (state: GameState, choiceIndex: number): GameState => {
  if (isGameOver(state)) return state

  const pending = state.pendingEvent
  if (!pending) return state
  const event = findEvent(pending.eventId)
  const choice = event?.choices[choiceIndex]
  if (!event || !choice) return state

  const applied = choice.effects.reduce(
    (current, effect) => applyEventEffect(current, pending, effect),
    state,
  )

  return {
    ...applied,
    pendingEvent: null,
    eventHistory: [...state.eventHistory, pending.eventId].slice(-20),
    logs: addLog(applied, `【${event.title}】${choice.label}を選びました。`),
  }
}

/**
 * 案件への配置を解除して待機に戻す。
 * 研修は待機中の社員しか受けられないため、これが無いと稼働中の社員を育てる手段が無くなる。
 * 誤配置のやり直しにも使う。
 */
export const unassignEmployee = (state: GameState, employeeId: string): GameState => {
  if (isGameOver(state)) return state

  const employee = state.employees.find((person) => person.id === employeeId)
  if (!employee || employee.assignedProjectId === null) return state

  const project = state.projects.find((candidate) => candidate.id === employee.assignedProjectId)
  return {
    ...state,
    employees: state.employees.map((person) => person.id === employeeId
      ? { ...person, assignedProjectId: null, idleWeeks: 0 }
      : person),
    logs: addLog(state, `${employee.name} を${project ? `「${project.name}」から` : ''}外し、待機に戻しました。`),
  }
}

/**
 * 社員を研修へ出す。回数の制限はなく、効果が残っている限り何度でも受けられる。
 * 受講できるのは待機中の社員だけで、稼働中の場合は先に配置解除が要る。
 */
export const startTraining = (state: GameState, employeeId: string, program: TrainingProgram): GameState => {
  if (isGameOver(state)) return state

  const employee = state.employees.find((person) => person.id === employeeId)
  const definition = TRAINING_PROGRAMS[program]
  if (!employee || employee.assignedProjectId || employee.training || employee.internalWork) return state
  if (!trainingImprovesEmployee(employee, program)) return state
  if (state.cash < definition.cost) return state

  return {
    ...state,
    cash: state.cash - definition.cost,
    totalExpense: state.totalExpense + definition.cost,
    employees: state.employees.map((person) => person.id === employeeId
      ? { ...person, training: { program, remainingWeeks: definition.weeks } }
      : person),
    logs: addLog(state, definition.fatigueRelief > 0
      ? `${employee.name} に休暇を付与しました（${definition.weeks}週・${formatYen(definition.cost)}）。期間中は案件に配置できません。`
      : `${employee.name} を研修へ送りました（${definition.weeks}週・${formatYen(definition.cost)}）。期間中は案件に配置できません。`),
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
  const entries = SKILL_KEYS.map((skill) => [skill, project.requiredSkills[skill]] as const)
  const grown = { ...employee.skills }
  for (const [skill, required] of entries) {
    if (required <= 0) continue
    const ceiling = Math.min(skillCeiling(employee, skill), required + ON_THE_JOB_SKILL_CAP_OVER_REQUIREMENT)
    const gain = ON_THE_JOB_SKILL_GAIN * (employee.traits.includes('新技術好き') ? 1.5 : 1)
    if (grown[skill] < ceiling) grown[skill] = Math.min(ceiling, grown[skill] + gain)
  }
  return grown
}

/**
 * 社員を解雇する。給与 `SEVERANCE_MONTHS` か月分の退職金が即時に発生する。
 * 無償で切れると「業績が傾いたら即解雇」が常に最適解になり、
 * 自然退職では評判が下がるのに自主的な解雇だけ無傷という非対称も残ってしまう。
 */
export const dismissEmployee = (state: GameState, employeeId: string): GameState => {
  if (isGameOver(state)) return state

  const employee = state.employees.find((person) => person.id === employeeId)
  if (!employee) return state

  const severance = severancePay(employee)
  if (state.cash < severance) return state

  const assignmentNote = employee.assignedProjectId ? ' 担当案件は人員不足になりました。' : ''
  return {
    ...state,
    cash: state.cash - severance,
    totalExpense: state.totalExpense + severance,
    employees: state.employees.filter((person) => person.id !== employeeId),
    logs: addLog(state, `${employee.name} を解雇しました。退職金 ${formatYen(severance)} を支払い、月額 ${formatYen(employee.salary)} の固定費が減少。${assignmentNote}`),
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
  const entries = SKILL_KEYS.map((skill) => [skill, project.requiredSkills[skill]] as const)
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
  if (isGameOver(state)) return state
  // spec 6: 未処理のイベントがある間は週送りできない
  if (state.pendingEvent) return state

  let cash = state.cash
  let totalRevenue = state.totalRevenue
  let totalExpense = state.totalExpense
  let reputation = state.reputation
  let logs = state.logs
  let loan = state.loan
  let receivables = state.receivables
  // 疲労・経験値・スキル成長は案件ごとの方針と要求スキルで決まるため、社員IDごとに集める
  const fatigueByEmployeeId = new Map<string, number>()
  const experienceByEmployeeId = new Map<string, number>()
  const workedProjectByEmployeeId = new Map<string, Project>()
  const releasedProjectIds = new Set<string>()
  // 決着済み案件はこの週の終わりに状態から取り除くため、実際の検収額を別に保持する。
  const deliveryRevenueByProjectId = new Map<string, number>()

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
      const delayed = applyDelayPenalty(updated, pmLevel)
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
    // PM とムードメーカーは疲労の「増加」だけを和らげる。休息による回復は加速させない
    const rawFatigue = effect.fatigue - moodRelief
    const managedFatigue = rawFatigue > 0
      ? Math.max(0, rawFatigue - pmLevel * PM_EFFECTS.fatigueReliefPerLevel)
      : rawFatigue
    for (const employee of assigned) {
      fatigueByEmployeeId.set(employee.id, managedFatigue)
      experienceByEmployeeId.set(employee.id, EXPERIENCE_PER_WEEK[project.policy] * (employee.traits.includes('メンター') ? 1.25 : 1))
      workedProjectByEmployeeId.set(employee.id, project)
    }

    const baseProgress = engineers.reduce((total, employee) => {
      const traitModifier = (employee.traits.includes('高速実装') ? 1.2 : 1)
        * (employee.traits.includes('完璧主義') ? 0.9 : 1)
      return total + employee.level * 5 * skillFit(employee, project) * fatigueModifier(employee.fatigue) * traitModifier
    }, 0)
    const team = teamModifier(engineers.length, project.recommendedPeople)
    const pmModifier = pmProgressModifier(pmLevel) * missingPmModifier(project, pmLevel)
    // 全社の技術的負債は、個々の案件の外側から全案件の足を引っ張る
    const debtDrag = companyDebtProgressModifier(state.technicalDebt)
    const progressGain = baseProgress * team * pmModifier * effect.progressModifier * emergencyProgressModifier * debtDrag
    const qualityTarget = clamp(
      effect.qualityTarget + teamQualityBonus(engineers, project) - companyDebtQualityPenalty(state.technicalDebt),
      0, 100,
    )

    const updated = {
      ...project,
      status: 'development' as ProjectStatus,
      progress: Math.min(project.requiredWork, project.progress + progressGain),
      remainingWeeks,
      quality: clamp(project.quality + (qualityTarget - project.quality) * QUALITY_CONVERGENCE_RATE, 0, 100),
      // PM は案件負債の増加を30%軽減する（spec 5.3）。負債が減る方針では軽減しない。
      technicalDebt: clamp(project.technicalDebt + (debtDelta > 0 && pmLevel > 0 ? debtDelta * (1 - PM_EFFECTS.debtReduction) : debtDelta), 0, 100),
    }

    if (updated.progress < updated.requiredWork) {
      logs = addLog({ ...state, logs }, `「${updated.name}」: 進捗 +${Math.round(progressGain)}（${projectProgress(updated)}%）`)
      const delayed = applyDelayPenalty(updated, pmLevel)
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
    // 専門職が参画していると、その領域を要求する案件では顧客へ上乗せ請求できる
    const premium = specialistPremium(assigned, updated)
    const payout = Math.round(remainingContractValue * payoutRate * (1 + premium))
    deliveryRevenueByProjectId.set(project.id, payout)
    cash += payout
    totalRevenue += payout
    reputation = clamp(reputation + (deliveryScore >= 0 ? updated.reputationReward : -updated.reputationReward), 0, 100)
    logs = addLog({ ...state, logs }, `「${updated.name}」を納品。検収売上 ${formatYen(payout)}${premium > 0 ? `（専門職の参画で +${Math.round(premium * 100)}%）` : ''}。`)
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
        fatigue: clampFatigue(employee.fatigue + workedFatigue),
      }, target, outcome, 0)
    }

    if (employee.training) {
      const remainingWeeks = employee.training.remainingWeeks - 1
      const restedFatigue = clampFatigue(employee.fatigue - WEEKLY_FATIGUE_RECOVERY)
      if (remainingWeeks > 0) {
        // 研修中は「干されている」扱いにしない
        return withSatisfaction({ ...employee, fatigue: restedFatigue, training: { ...employee.training, remainingWeeks } }, SATISFACTION_EFFECTS.trainingTarget, 0, 0)
      }
      // 研修終了。効果をまとめて反映する
      const definition = TRAINING_PROGRAMS[employee.training.program]
      const completed = applyExperience(employee, definition.experienceGain)
      const skills = definition.skill
        ? { ...employee.skills, [definition.skill]: clamp(employee.skills[definition.skill] + definition.skillGain, 0, skillCeiling(employee, definition.skill)) }
        : employee.skills
      const isVacation = definition.fatigueRelief > 0
      logs = addLog({ ...state, logs }, isVacation
        ? `${employee.name} が休暇から戻りました。`
        : `${employee.name} の研修が完了しました。`)
      return withSatisfaction({
        ...completed,
        skills,
        fatigue: clampFatigue(restedFatigue - definition.fatigueRelief),
        training: null,
      },
      isVacation ? SATISFACTION_EFFECTS.vacationTarget : SATISFACTION_EFFECTS.trainingTarget,
      // 一度きりの加点は「会社が育ててくれた」への反応。休暇では出さない
      isVacation ? 0 : SATISFACTION_EFFECTS.trainingCompleted,
      0)
    }

    // 社内改善は「仕事」。干されている判定にせず、疲労も稼働並みに扱う
    if (employee.internalWork === 'refactoring') {
      return withSatisfaction({
        ...applyExperience(employee, EXPERIENCE_PER_REFACTORING_WEEK),
        fatigue: clampFatigue(employee.fatigue - 3),
      }, SATISFACTION_EFFECTS.targets.none, 0, 0)
    }

    // 営業は案件へ配置できないため、営業活動そのものを稼働とみなす。
    // そうしないと役割上の理由だけで「干されている」判定になり、必ず離職してしまう。
    const salesRecentlyWorked = employee.role === 'sales' && isSalesActive(state)
    const idleWeeks = salesRecentlyWorked ? 0 : employee.idleWeeks + 1

    // 営業活動をした週の営業は疲労を回復させない
    if (employee.role === 'sales' && state.lastSalesWeek === state.week) return withSatisfaction(employee, SATISFACTION_EFFECTS.targets.none, 0, 0)
    return withSatisfaction({
      ...employee,
      assignedProjectId: released ? null : employee.assignedProjectId,
      fatigue: clampFatigue(employee.fatigue - WEEKLY_FATIGUE_RECOVERY),
    }, salesRecentlyWorked ? SATISFACTION_EFFECTS.targets.none : SATISFACTION_EFFECTS.idleTarget, 0, idleWeeks)
  })

  const nextWeek = state.week + 1

  // 退職判定（spec 5.5）。序盤の理不尽な離職を避けるため FIRST_QUIT_WEEK 以降に限る。
  const roll = roller(state.rng)
  let remaining = employees
  let resignedThisWeek = 0
  if (nextWeek > FIRST_QUIT_WEEK) {
    const leaving = employees.filter((employee) => {
      const chance = quitChance(employee, reputation)
      return chance > 0 && roll.chance(chance)
    })
    if (leaving.length > 0) {
      const leavingIds = new Set(leaving.map((employee) => employee.id))
      remaining = employees.filter((employee) => !leavingIds.has(employee.id))
      resignedThisWeek = leaving.length
      reputation = clamp(reputation - leaving.length * REPUTATION_LOSS_PER_QUIT, 0, 100)
      for (const employee of leaving) {
        logs = addLog({ ...state, logs }, `${employee.name}（Lv.${employee.level}）が退職しました。満足度 ${Math.round(employee.satisfaction)}・疲労 ${employee.fatigue}。`)
      }
      // 退職者が担当していた案件からは自動的に外れる
      remaining = remaining.map((employee) => employee)
    }
  }

  // 期日の来た入金を先に受け取る。月末の支払いより前に入るので、返済の原資にできる
  const due = receivables.filter((receivable) => receivable.dueWeek <= nextWeek)
  if (due.length > 0) {
    const received = due.reduce((total, receivable) => total + receivable.amount, 0)
    cash += received
    receivables = receivables.filter((receivable) => receivable.dueWeek > nextWeek)
    for (const receivable of due) {
      logs = addLog({ ...state, logs }, `遅れていた入金 ${formatYen(receivable.amount)} を受け取りました（${receivable.label}）。`)
    }
  }

  if ((nextWeek - 1) % 4 === 0) {
    const fixedCost = monthlyFixedCost({ ...state, employees: remaining, projects })
    cash -= fixedCost
    totalExpense += fixedCost
    // 借入の返済は固定費と同じ扱い。払えなければ従来どおり月末に倒産する
    const payment = monthlyLoanPayment(loan)
    if (payment.total > 0) {
      cash -= payment.total
      totalExpense += payment.total
      loan = {
        principal: loan.principal - payment.principal,
        totalBorrowed: loan.totalBorrowed,
        totalInterest: loan.totalInterest + payment.interest,
      }
      logs = addLog({ ...state, logs }, loan.principal === 0
        ? `返済 ${formatYen(payment.total)}（利息 ${formatYen(payment.interest)}）。借入を完済しました。`
        : `返済 ${formatYen(payment.total)}（利息 ${formatYen(payment.interest)}・残債 ${formatYen(loan.principal)}）。`)
    }
    // 評判は月末に自然減衰する。維持しなければ天井に張り付かない。
    reputation = clamp(reputation - REPUTATION_MONTHLY_DECAY, 0, 100)
    logs = addLog({ ...state, logs }, `月末処理: 給与・固定費 ${formatYen(fixedCost)}。採用市場が更新されました。`)
  }

  // 決着した案件は集計へ畳み込み、状態からは取り除く（セーブの肥大を避ける）
  const settled = projects.filter(isProjectClosed)
  // 炎上・残業・退職・最大人数はエンディング判定に使うため、週ごとに積み上げる
  const overdueThisWeek = projects.filter((project) => isProjectActive(project) && project.remainingWeeks <= 0).length
  const overtimeThisWeek = state.projects.filter((project) =>
    isProjectActive(project) && project.overtime !== 'none'
    && state.employees.some((employee) => employee.assignedProjectId === project.id)).length
  const results: ProjectResults = settled.reduce((total, project) => ({
    delivered: total.delivered + (project.status === 'completed' ? 1 : 0),
    failed: total.failed + (project.status === 'failed' ? 1 : 0),
    deliveredRevenue: total.deliveredRevenue + (project.status === 'completed'
      ? deliveryRevenueByProjectId.get(project.id) ?? 0
      : 0),
    penaltiesPaid: total.penaltiesPaid + (project.status === 'failed' ? project.penalty : 0),
    overdueWeeks: total.overdueWeeks,
    resignations: total.resignations,
    overtimeWeeks: total.overtimeWeeks,
    peakEmployees: total.peakEmployees,
  }), {
    ...state.results,
    overdueWeeks: state.results.overdueWeeks + overdueThisWeek,
    overtimeWeeks: state.results.overtimeWeeks + overtimeThisWeek,
    resignations: state.results.resignations + resignedThisWeek,
    peakEmployees: Math.max(state.results.peakEmployees, remaining.length),
  })
  const openProjects = projects.filter((project) => !isProjectClosed(project))

  const gameOverReason = cash < 0
    ? '月末の支払いができず倒産しました。'
    : remaining.length === 0
      ? '社員が全員退職し、事業を継続できなくなりました。'
      : nextWeek > 144 ? '3年間の経営を完走しました。' : null
  const gameOutcome: GameOutcome | null = gameOverReason === null
    ? null
    : cash < 0 ? 'bankrupt' : remaining.length === 0 ? 'collapsed' : 'completed'
  const refreshed = (nextWeek - 1) % 4 === 0
    ? createCandidates(state.companyLevel, state.marketBatch + nextWeek, reputation, roll.state())
    : { candidates: state.candidates, rng: roll.state() }
  const activeProjects = projects.filter(isProjectActive)
  /*
   * 旧実装は進行中案件の「平均」負債へ指数移動平均で収束していたため、
   * 案件を普通に回していれば勝手に下がり、返済という判断が存在しなかった。
   * 流入を件数の合計にすることで、抱える案件が多いほど負債が溜まる。
   * 減らすには社内改善へ人を回すしかない。
   */
  const debtInflow = companyDebtInflow(projects)
  const debtRepayment = refactoringPower(remaining)
  const companyDebt = activeProjects.length === 0 && debtInflow === 0
    ? Math.max(0, state.technicalDebt - COMPANY_DEBT.idleDecay - debtRepayment)
    : clamp(state.technicalDebt + debtInflow - debtRepayment, 0, 100)
  const settledThisWeek = settled.filter((project) => project.status === 'failed').length
  const priced: GameState = {
    ...state,
    week: nextWeek, cash, totalRevenue, totalExpense, reputation, loan, receivables,
    technicalDebt: companyDebt, employees: remaining, projects: openProjects, candidates: refreshed.candidates, rng: refreshed.rng, results,
    cashHistory: [...state.cashHistory, cash].slice(-CASH_HISTORY_WEEKS),
    logs, gameOverReason, gameOutcome,
  }

  // 株価はその週の結果が確定してから動かす。理論値との乖離と週の成績で上昇確率が決まる
  const advanced: GameState = priced.ipo === null ? priced : (() => {
    const listed = priced.ipo
    const next = nextSharePrice(priced, listed, {
      failedThisWeek: settledThisWeek,
      resignedThisWeek,
      overdueThisWeek,
    }, priced.rng)

    // 公開価格を大きく割り込むと上場廃止。上場は到達点ではなく、維持するもの
    if (next.sharePrice < listed.offerPrice * IPO.delistingRatio) {
      return {
        ...priced,
        rng: next.rng,
        ipo: null,
        reputation: clamp(priced.reputation - 15, 0, 100),
        logs: addLog({ ...priced, logs }, `株価が公開価格の${Math.round(IPO.delistingRatio * 100)}%を割り込み、上場廃止となりました。`),
      }
    }
    return {
      ...priced,
      rng: next.rng,
      ipo: { ...listed, sharePrice: next.sharePrice, peakPrice: Math.max(listed.peakPrice, next.sharePrice) },
    }
  })()

  // 決着した週にはイベントを出さない。次の週へ進めなくなるため
  if (gameOverReason !== null) return advanced

  const event = rollEvent(advanced, advanced.rng)
  return event.pending === null
    ? { ...advanced, rng: event.rng }
    : {
      ...advanced,
      rng: event.rng,
      pendingEvent: event.pending,
      logs: addLog(advanced, `【${findEvent(event.pending.eventId)?.title ?? 'できごと'}】が発生しました。対応を選んでください。`),
    }
}

/** 納期超過時の毎週の損害。PMが付いていると立て直しが利き、損害が軽くなる。 */
function applyDelayPenalty(project: Project, pmLevel: number): { project: Project; cost: number } {
  if (project.remainingWeeks > 0) return { project, cost: 0 }
  const mitigation = pmLevel > 0 ? 1 - PM_EFFECTS.delayMitigation : 1
  return {
    cost: Math.round(project.penalty * 0.15 * mitigation),
    project: {
      ...project,
      status: 'at_risk',
      clientSatisfaction: clamp(project.clientSatisfaction - 8 * mitigation, 0, 100),
      quality: clamp(project.quality - 4 * mitigation, 0, 100),
    },
  }
}

export const projectProgress = (project: Project) => Math.round((project.progress / project.requiredWork) * 100)
export const formatYen = (value: number) => `¥${new Intl.NumberFormat('ja-JP').format(value)}`
