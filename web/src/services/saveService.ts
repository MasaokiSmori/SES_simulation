import { CAREER, CASH_HISTORY_WEEKS, MAX_COMPANY_LEVEL, MAX_LEVEL, NO_LOAN, TRAINING_PROGRAMS as TRAINING_PROGRAM_DEFINITIONS, type GameState } from '../game'
import { createRng } from './rngService'
import { findEvent } from '../data/events'

/**
 * セーブ／ロード。spec 11 に対応する。
 *
 * - 保存先は LocalStorage（キー: `dev-company.save.slot.{n}`）。Electron 移行時は同じJSONをファイルへ書く
 * - `schemaVersion` を必須とし、バージョン不一致時は移行関数を順番に適用する
 * - 書き込みは `.tmp` を完成させ、読み戻して検証してから本キーへ置換する
 * - ロード時に JSON構文・スキーマ・値域・参照ID を検証し、破損セーブは削除せず理由を返す
 */

export const SAVE_SCHEMA_VERSION = 12
/** スロット0はオートセーブ専用。1以降が手動スロット。 */
export const AUTOSAVE_SLOT = 0
export const MANUAL_SLOTS = [1, 2, 3] as const

const storageKey = (slot: number) => `dev-company.save.slot.${slot}`
const tempKey = (slot: number) => `${storageKey(slot)}.tmp`

export type SaveGame = {
  schemaVersion: number
  createdAt: string
  savedAt: string
  /** 実プレイ時間ではなくゲーム内経過週。一覧の表示に使う。 */
  week: number
  state: GameState
}

export type SaveSummary = {
  slot: number
  savedAt: string
  week: number
  cash: number
  companyLevel: number
  employees: number
}

/** スロットの状態。破損している場合も一覧には残し、理由を伝える。 */
export type SlotStatus =
  | { slot: number; kind: 'empty' }
  | { slot: number; kind: 'ready'; summary: SaveSummary }
  | { slot: number; kind: 'broken'; reason: string }

export type LoadResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: string }

export type SaveResult =
  | { ok: true; summary: SaveSummary }
  | { ok: false; reason: string }

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    // プライベートモード等で localStorage へのアクセス自体が例外になることがある
    return null
  }
}

/**
 * スキーマ移行。`schemaVersion` が古いセーブへ、順番に適用していく。
 * 新しいバージョンを足すときは、ここに `1: (save) => ...` の形で追加する。
 */
const migrations: Record<number, (save: SaveGame) => SaveGame> = {
  // v11 → v12: 疲労を整数で持つようにした。旧セーブの小数を丸める
  11: (save) => ({
    ...save,
    state: {
      ...save.state,
      employees: save.state.employees.map((employee) => ({ ...employee, fatigue: Math.round(employee.fatigue) })),
    },
  }),
  // v10 → v11: 社内改善（リファクタリング）を追加した。旧セーブは全員が未従事
  10: (save) => ({
    ...save,
    state: {
      ...save.state,
      employees: save.state.employees.map((employee) => ({ ...employee, internalWork: employee.internalWork ?? null })),
    },
  }),
  // v9 → v10: 上場を追加した。旧セーブは未上場として読み込む
  9: (save) => ({
    ...save,
    state: { ...save.state, ipo: save.state.ipo ?? null },
  }),
  // v8 → v9: 入金の先送り（売掛金）を追加した。旧セーブは予定なしとして読み込む
  8: (save) => ({
    ...save,
    state: { ...save.state, receivables: save.state.receivables ?? [] },
  }),
  // v7 → v8: 銀行融資を追加した。旧セーブは無借金として読み込む
  7: (save) => ({
    ...save,
    state: { ...save.state, loan: save.state.loan ?? NO_LOAN },
  }),
  // v6 → v7: エンディング判定に使う統計を追加した。旧セーブは0から数え直す
  6: (save) => ({
    ...save,
    state: {
      ...save.state,
      results: {
        ...save.state.results,
        overdueWeeks: save.state.results.overdueWeeks ?? 0,
        resignations: save.state.results.resignations ?? 0,
        overtimeWeeks: save.state.results.overtimeWeeks ?? 0,
        peakEmployees: save.state.results.peakEmployees ?? save.state.employees.length,
      },
    },
  }),
  // v5 → v6: イベントを追加した。旧セーブは未発生の状態から再開する
  5: (save) => ({
    ...save,
    state: { ...save.state, pendingEvent: save.state.pendingEvent ?? null, eventHistory: save.state.eventHistory ?? [] },
  }),
  // v4 → v5: 乱数状態をセーブへ含めるようにした。旧セーブは週から復元した種で継続する
  4: (save) => ({
    ...save,
    state: { ...save.state, rng: save.state.rng ?? createRng(save.state.week * 7919 + 1) },
  }),
  // v3 → v4: キャリアアップ（専門職）を追加した
  3: (save) => ({
    ...save,
    state: {
      ...save.state,
      employees: save.state.employees.map((employee) => ({ ...employee, specialty: employee.specialty ?? null })),
    },
  }),
  // v2 → v3: 決着済み案件を保持せず集計へ畳み込むようにした。
  // 旧セーブは決着済み案件を持っているので、そこから要約を復元してから取り除く。
  2: (save) => {
    const projects = save.state.projects ?? []
    const settled = projects.filter((project) => project.status === 'completed' || project.status === 'failed')
    return {
      ...save,
      state: {
        ...save.state,
        projects: projects.filter((project) => project.status !== 'completed' && project.status !== 'failed'),
        results: {
          overdueWeeks: 0,
          resignations: 0,
          overtimeWeeks: 0,
          peakEmployees: save.state.employees.length,
          delivered: settled.filter((project) => project.status === 'completed').length,
          failed: settled.filter((project) => project.status === 'failed').length,
          deliveredRevenue: settled
            .filter((project) => project.status === 'completed')
            .reduce((total, project) => total + Math.max(0, project.reward - project.upfrontPayment), 0),
          penaltiesPaid: settled
            .filter((project) => project.status === 'failed')
            .reduce((total, project) => total + project.penalty, 0),
        },
        gameOutcome: save.state.gameOutcome ?? null,
        cashHistory: (save.state.cashHistory ?? []).slice(-CASH_HISTORY_WEEKS),
      },
    }
  },
  // v1 → v2: 満足度の「干され」判定に使う idleWeeks を追加した
  1: (save) => ({
    ...save,
    state: {
      ...save.state,
      employees: save.state.employees.map((employee) => ({ ...employee, idleWeeks: employee.idleWeeks ?? 0 })),
    },
  }),
}

const migrate = (save: SaveGame): SaveGame | { error: string } => {
  let current = save
  while (current.schemaVersion < SAVE_SCHEMA_VERSION) {
    const step = migrations[current.schemaVersion]
    if (!step) return { error: `スキーマ ${current.schemaVersion} から ${SAVE_SCHEMA_VERSION} へ移行できません` }
    current = { ...step(current), schemaVersion: current.schemaVersion + 1 }
  }
  if (current.schemaVersion > SAVE_SCHEMA_VERSION) {
    return { error: `このセーブは新しいバージョン（${current.schemaVersion}）で保存されています` }
  }
  return current
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isInteger = (value: unknown): value is number => isFiniteNumber(value) && Number.isInteger(value)
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isInRange = (value: unknown, min: number, max: number) => isFiniteNumber(value) && value >= min && value <= max

const ROLES = ['engineer', 'sales', 'pm'] as const
const PROJECT_STATUSES = ['offered', 'accepted', 'development', 'at_risk', 'completed', 'failed'] as const
const DEVELOPMENT_POLICIES = ['speed', 'balanced', 'quality'] as const
const OVERTIME_POLICIES = ['none', 'moderate', 'death_march'] as const
/*
 * 一覧を書き写すと、プログラムを追加したときにここだけ古いままになり、
 * 正しいセーブが「研修プログラムが不正です」で拒否される。定義から引く。
 */
const TRAINING_PROGRAMS = Object.keys(TRAINING_PROGRAM_DEFINITIONS)

const isOneOf = <T extends readonly string[]>(value: unknown, values: T): value is T[number] =>
  typeof value === 'string' && (values as readonly string[]).includes(value)

const SPECIALTIES = ['web', 'mobile', 'infrastructure', 'security', 'data'] as const

const validateSkills = (value: unknown, label: string, max = 100): string | null => {
  if (!isRecord(value)) return `${label} が壊れています`
  for (const skill of SPECIALTIES) {
    if (!isInRange(value[skill], 0, max)) return `${label}.${skill} が0〜${max}の数値ではありません`
  }
  return null
}

const validateTraining = (value: unknown, employeeName: string): string | null => {
  if (value === null) return null
  if (!isRecord(value)) return `${employeeName} の研修データが壊れています`
  if (!isOneOf(value.program, TRAINING_PROGRAMS)) return `${employeeName} の研修プログラムが不正です`
  if (!isInteger(value.remainingWeeks) || value.remainingWeeks < 1 || value.remainingWeeks > 3) {
    return `${employeeName} の研修残り週数が不正です`
  }
  return null
}

const validateEmployee = (value: unknown, label: string): string | null => {
  if (!isRecord(value)) return `${label} が壊れています`
  const name = isNonEmptyString(value.name) ? value.name : label
  if (!isNonEmptyString(value.id) || !isNonEmptyString(value.name)) return `${label} のIDまたは名前がありません`
  if (!isOneOf(value.role, ROLES)) return `${name} の職種が不正です`
  if (!isInteger(value.level) || value.level < 1 || value.level > MAX_LEVEL) return `${name} のレベルが不正です`
  if (!isFiniteNumber(value.experience) || value.experience < 0) return `${name} の経験値が不正です`
  if (!isFiniteNumber(value.salary) || value.salary < 0) return `${name} の給与が不正です`
  if (!isInRange(value.fatigue, 0, 100) || !isInRange(value.satisfaction, 0, 100)) return `${name} の疲労または満足度が不正です`
  if (!isInteger(value.idleWeeks) || value.idleWeeks < 0) return `${name} の待機週数が不正です`
  if (value.specialty !== null && !isOneOf(value.specialty, SPECIALTIES)) return `${name} の専門領域が不正です`
  // 専門領域だけ上限が解放されるため、値域はキャリアアップ後の上限で見る
  const skills = validateSkills(value.skills, `${name} のスキル`, CAREER.specialtySkillCap)
  if (skills) return skills
  if (!Array.isArray(value.traits) || value.traits.some((trait) => !isNonEmptyString(trait))) return `${name} の特性が不正です`
  if (value.assignedProjectId !== null && !isNonEmptyString(value.assignedProjectId)) return `${name} の配置先が不正です`
  if (value.internalWork !== null && value.internalWork !== 'refactoring') return `${name} の社内業務が不正です`
  // 案件・研修・社内改善は同時に持てない
  if (value.internalWork !== null && (value.assignedProjectId !== null || value.training !== null)) {
    return `${name} は社内改善と他の業務を兼務しています`
  }
  return validateTraining(value.training, name)
}

const validateRng = (value: unknown): string | null => {
  if (!isRecord(value) || !isInteger(value.seed) || value.seed < 0 || !isInteger(value.cursor) || value.cursor < 0) {
    return '乱数状態が不正です'
  }
  return null
}

/**
 * 借入。負の残債や、利息・累計が数値でないセーブを弾く。
 * 残債は上限を超えて保存されうる（引っ越しで固定費が下がった場合など）ため、上限では検証しない。
 */
const validateLoan = (value: unknown): string | null => {
  if (!isRecord(value)) return '借入情報が壊れています'
  for (const key of ['principal', 'totalBorrowed', 'totalInterest'] as const) {
    if (!isFiniteNumber(value[key]) || (value[key] as number) < 0) return `借入の ${key} が不正です`
  }
  const numeric = value as Record<string, number>
  if (numeric.principal > numeric.totalBorrowed) return '借入残債が累計借入額を超えています'
  return null
}

/**
 * 入金予定。期日・金額が壊れたセーブを弾く。
 * 期日が過去のものは週送りで即入金されるだけなので、下限は設けない。
 */
const validateReceivables = (value: unknown): string | null => {
  if (!Array.isArray(value)) return '入金予定が配列ではありません'
  for (const entry of value) {
    if (!isRecord(entry)) return '入金予定が壊れています'
    if (!isInteger(entry.dueWeek) || (entry.dueWeek as number) < 1) return '入金予定の期日が不正です'
    if (!isFiniteNumber(entry.amount) || (entry.amount as number) <= 0) return '入金予定の金額が不正です'
    if (!isNonEmptyString(entry.label)) return '入金予定の名称がありません'
  }
  return null
}

/** 上場情報。未上場は null。株価や株式数が壊れたセーブを弾く。 */
const validateIpo = (value: unknown): string | null => {
  if (value === null) return null
  if (!isRecord(value)) return '上場情報が壊れています'
  if (!isInteger(value.listedWeek) || (value.listedWeek as number) < 1) return '上場情報の上場週が不正です'
  for (const key of ['shares', 'sharePrice', 'offerPrice', 'peakPrice'] as const) {
    if (!isFiniteNumber(value[key]) || (value[key] as number) <= 0) return `上場情報の ${key} が不正です`
  }
  if (!isFiniteNumber(value.raised) || (value.raised as number) < 0) return '上場情報の調達額が不正です'
  const numeric = value as Record<string, number>
  if (numeric.peakPrice < numeric.sharePrice) return '上場情報の最高株価が現在の株価を下回っています'
  return null
}

const validateResults = (value: unknown): string | null => {
  if (!isRecord(value)) return '案件集計が壊れています'
  for (const key of ['delivered', 'failed', 'deliveredRevenue', 'penaltiesPaid', 'overdueWeeks', 'resignations', 'overtimeWeeks', 'peakEmployees'] as const) {
    if (!isFiniteNumber(value[key]) || value[key] < 0) return `案件集計の ${key} が不正です`
  }
  for (const key of ['delivered', 'failed', 'overdueWeeks', 'resignations', 'overtimeWeeks', 'peakEmployees'] as const) {
    if (!isInteger(value[key])) return `案件集計の ${key} が整数ではありません`
  }
  return null
}

const validateCandidate = (value: unknown): string | null => {
  // 採用候補は配置・研修・専門領域を持たない型なので、共通検証にかける前に補う
  const employee = validateEmployee({ ...(isRecord(value) ? value : {}), assignedProjectId: null, training: null, idleWeeks: 0, specialty: null, internalWork: null }, '採用候補')
  if (employee) return employee
  const candidate = value as Record<string, unknown>
  if (!isFiniteNumber(candidate.joiningBonus) || candidate.joiningBonus < 0 || !isFiniteNumber(candidate.hiringFee) || candidate.hiringFee < 0) {
    return `${String(candidate.name)} の採用費が不正です`
  }
  return null
}

const validateProject = (value: unknown, kind: '案件' | '案件候補'): string | null => {
  if (!isRecord(value)) return `${kind}データが壊れています`
  const numeric = value as Record<string, number>
  const label = isNonEmptyString(value.name) ? value.name : kind
  if (!isNonEmptyString(value.id) || !isNonEmptyString(value.name) || !isNonEmptyString(value.category)) return `${kind}のID・名前・分類がありません`
  for (const key of ['reward', 'upfrontPayment', 'requiredWork', 'progress', 'deadlineWeeks', 'remainingWeeks', 'recommendedPeople', 'qualityRequirement', 'quality', 'technicalDebt', 'clientSatisfaction', 'reputationReward', 'penalty'] as const) {
    if (!isFiniteNumber(value[key])) return `「${label}」の ${key} が数値ではありません`
  }
  if (numeric.reward <= 0 || numeric.upfrontPayment < 0 || numeric.upfrontPayment > numeric.reward || numeric.requiredWork <= 0 || numeric.progress < 0 || numeric.progress > numeric.requiredWork) return `「${label}」の契約金額または進捗が不正です`
  if (!isInteger(value.deadlineWeeks) || numeric.deadlineWeeks < 1 || !isInteger(value.remainingWeeks) || numeric.recommendedPeople < 1 || !isInteger(value.recommendedPeople)) return `「${label}」の期間または推奨人数が不正です`
  for (const key of ['qualityRequirement', 'quality', 'technicalDebt', 'clientSatisfaction', 'reputationReward'] as const) {
    if (!isInRange(value[key], 0, 100)) return `「${label}」の ${key} が0〜100ではありません`
  }
  if (numeric.penalty < 0 || !isOneOf(value.status, PROJECT_STATUSES) || !isOneOf(value.policy, DEVELOPMENT_POLICIES) || !isOneOf(value.overtime, OVERTIME_POLICIES)) return `「${label}」の状態または方針が不正です`
  const skills = validateSkills(value.requiredSkills, `「${label}」の必要スキル`)
  if (skills) return skills
  if (kind === '案件候補' && value.status !== 'offered') return `「${label}」の案件候補ステータスが不正です`
  if (kind === '案件' && value.status === 'offered') return `「${label}」は受注案件として不正なステータスです`
  return null
}

/** ロードした状態が実際に遊べる形かを検証する。壊れたセーブでゲームを開始させない。 */
const validateState = (value: unknown): string | null => {
  if (typeof value !== 'object' || value === null) return 'ゲーム状態が壊れています'
  const state = value as unknown as Record<string, unknown>

  const numbers = ['week', 'cash', 'totalRevenue', 'totalExpense', 'reputation', 'technicalDebt', 'companyLevel', 'lastSalesWeek', 'marketBatch'] as const
  for (const key of numbers) {
    if (!isFiniteNumber(state[key])) return `${String(key)} が数値ではありません`
  }
  if (!isInteger(state.week) || state.week < 1 || !isInteger(state.companyLevel) || state.companyLevel < 1 || state.companyLevel > MAX_COMPANY_LEVEL) return 'week または companyLevel が範囲外です'
  const companyNumbers = state as Record<string, number>
  if (companyNumbers.totalRevenue < 0 || companyNumbers.totalExpense < 0 || !isInRange(state.reputation, 0, 100) || !isInRange(state.technicalDebt, 0, 100) || !isInteger(state.lastSalesWeek) || companyNumbers.lastSalesWeek < 0 || companyNumbers.lastSalesWeek > companyNumbers.week || !isInteger(state.marketBatch) || companyNumbers.marketBatch < 1) return '会社ステータスが範囲外です'
  if (state.gameOverReason !== null && typeof state.gameOverReason !== 'string') return 'ゲーム終了理由が不正です'
  if (state.gameOutcome !== null && !isOneOf(state.gameOutcome, ['completed', 'bankrupt', 'collapsed'] as const)) return 'ゲーム終了種別が不正です'
  const rng = validateRng(state.rng)
  if (rng) return rng
  const results = validateResults(state.results)
  if (results) return results
  const loan = validateLoan(state.loan)
  if (loan) return loan
  const receivables = validateReceivables(state.receivables)
  if (receivables) return receivables
  const ipo = validateIpo(state.ipo)
  if (ipo) return ipo

  // イベントは未知のIDを読み込むと選択肢が引けなくなるため、存在するものだけを許す
  if (!Array.isArray(state.eventHistory) || state.eventHistory.some((id) => typeof id !== 'string')) {
    return 'イベント履歴が壊れています'
  }
  if (state.pendingEvent !== null) {
    const pending: unknown = state.pendingEvent
    if (!isRecord(pending) || !isNonEmptyString(pending.eventId) || findEvent(pending.eventId) === undefined) {
      return '発生中のイベントが不正です'
    }
    if (!isNonEmptyString(pending.text)) return '発生中のイベントの本文がありません'
  }

  const arrays = ['employees', 'offers', 'projects', 'candidates', 'cashHistory', 'logs'] as const
  for (const key of arrays) {
    if (!Array.isArray(state[key])) return `${String(key)} が配列ではありません`
  }

  const cashHistory = state.cashHistory as unknown[]
  /*
   * cashHistory は「各週末の現金」であり、週の途中で受注・研修・解雇・借入をすれば
   * 現在の cash とは当然ずれる。末尾との一致を要求していたため、
   * それらの操作の直後に手動保存すると必ず失敗していた（オートセーブは週送り直後なので通っていた）。
   */
  if (cashHistory.length === 0 || cashHistory.some((cash) => !isFiniteNumber(cash))) return '現金履歴が不正です'
  if ((state.logs as unknown[]).some((log) => typeof log !== 'string')) return '経営ログが不正です'

  const projectIds = new Set<string>()
  for (const project of state.projects as unknown[]) {
    const invalid = validateProject(project, '案件')
    if (invalid) return invalid
    const id = (project as Record<string, unknown>).id as string
    if (projectIds.has(id)) return `案件ID ${id} が重複しています`
    projectIds.add(id)
  }
  for (const offer of state.offers as unknown[]) {
    const invalid = validateProject(offer, '案件候補')
    if (invalid) return invalid
    const id = (offer as Record<string, unknown>).id as string
    if (projectIds.has(id)) return `案件ID ${id} が重複しています`
    projectIds.add(id)
  }

  const employeeIds = new Set<string>()
  for (const employee of state.employees as unknown[]) {
    const invalid = validateEmployee(employee, '社員')
    if (invalid) return invalid
    const person = employee as Record<string, unknown>
    if (employeeIds.has(person.id as string)) return `社員ID ${String(person.id)} が重複しています`
    employeeIds.add(person.id as string)
    if (person.assignedProjectId !== null && !projectIds.has(person.assignedProjectId as string)) return `${String(person.name)} が存在しない案件 ${String(person.assignedProjectId)} に配置されています`
    if (person.training !== null && person.assignedProjectId !== null) return `${String(person.name)} は研修と案件へ同時に配置されています`
  }
  const candidateIds = new Set<string>()
  for (const candidate of state.candidates as unknown[]) {
    const invalid = validateCandidate(candidate)
    if (invalid) return invalid
    const id = (candidate as Record<string, unknown>).id as string
    if (employeeIds.has(id) || candidateIds.has(id)) return `採用候補ID ${id} が重複しています`
    candidateIds.add(id)
  }

  return null
}

const summarize = (slot: number, save: SaveGame): SaveSummary => ({
  slot,
  savedAt: save.savedAt,
  week: save.state.week,
  cash: save.state.cash,
  companyLevel: save.state.companyLevel,
  employees: save.state.employees.length,
})

const readSlot = (slot: number): { save: SaveGame } | { error: string } | null => {
  const store = storage()
  if (!store) return { error: 'ブラウザのストレージを利用できません' }

  const raw = store.getItem(storageKey(slot))
  if (raw === null) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { error: 'JSONとして読み込めません' }
  }

  if (typeof parsed !== 'object' || parsed === null || !isFiniteNumber((parsed as SaveGame).schemaVersion)) {
    return { error: 'schemaVersion がありません' }
  }

  const migrated = migrate(parsed as SaveGame)
  if ('error' in migrated) return { error: migrated.error }

  const invalid = validateState(migrated.state)
  if (invalid) return { error: invalid }
  if (!isInteger(migrated.week) || migrated.week !== migrated.state.week) return { error: 'セーブ情報とゲーム週が一致しません' }

  return { save: migrated }
}

export const saveGame = (slot: number, state: GameState): SaveResult => {
  const store = storage()
  if (!store) return { ok: false, reason: 'ブラウザのストレージを利用できません' }

  // UI以外から呼ばれた場合も、壊れた状態で既存セーブを上書きしない。
  const invalid = validateState(state)
  if (invalid) return { ok: false, reason: `ゲーム状態が不正です：${invalid}` }

  const existing = store.getItem(storageKey(slot))
  let createdAt = new Date().toISOString()
  if (existing) {
    try {
      const previous = JSON.parse(existing) as SaveGame
      if (typeof previous.createdAt === 'string') createdAt = previous.createdAt
    } catch {
      // 壊れていた場合は新規作成として扱う
    }
  }

  const save: SaveGame = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    createdAt,
    savedAt: new Date().toISOString(),
    week: state.week,
    state,
  }

  try {
    // spec 11: 一時キーへ書き切り、読み戻して検証してから本キーへ置換する
    const serialized = JSON.stringify(save)
    store.setItem(tempKey(slot), serialized)
    const verify = store.getItem(tempKey(slot))
    if (verify !== serialized) {
      store.removeItem(tempKey(slot))
      return { ok: false, reason: '書き込みの検証に失敗しました' }
    }
    store.setItem(storageKey(slot), serialized)
    store.removeItem(tempKey(slot))
    return { ok: true, summary: summarize(slot, save) }
  } catch (error) {
    try { store.removeItem(tempKey(slot)) } catch { /* 後始末の失敗は無視する */ }
    const full = error instanceof Error && error.name === 'QuotaExceededError'
    return { ok: false, reason: full ? 'ブラウザの保存容量が不足しています' : '保存に失敗しました' }
  }
}

export const loadGame = (slot: number): LoadResult => {
  const result = readSlot(slot)
  if (result === null) return { ok: false, reason: 'このスロットは空です' }
  if ('error' in result) return { ok: false, reason: result.error }
  return { ok: true, state: result.save.state }
}

export const slotStatus = (slot: number): SlotStatus => {
  const result = readSlot(slot)
  if (result === null) return { slot, kind: 'empty' }
  if ('error' in result) return { slot, kind: 'broken', reason: result.error }
  return { slot, kind: 'ready', summary: summarize(slot, result.save) }
}

export const listSlots = (): SlotStatus[] =>
  [AUTOSAVE_SLOT, ...MANUAL_SLOTS].map(slotStatus)

/** 破損セーブは自動削除しない（spec 11）。削除はプレイヤーの明示操作だけで行う。 */
export const deleteSave = (slot: number): void => {
  const store = storage()
  if (!store) return
  store.removeItem(storageKey(slot))
  store.removeItem(tempKey(slot))
}
