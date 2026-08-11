import catalogue from './events.json'

/**
 * イベントカタログ。実データは `events.json` が持ち、この層は型付けと検証を担う。
 *
 * spec 7.1 に従い、効果はホワイトリスト化した `EventEffectType` だけを許す。
 * データ側に任意の式やコードは書けない。
 */

/** イベントが動かせる対象。ここに無いものはデータから触れない。 */
export const EVENT_EFFECT_TYPES = [
  // 会社
  'cash', 'reputation', 'companyDebt',
  /*
   * 入金の先送り。`value` 円が今は出ていき、`DEFERRED_CASH_WEEKS` 週後に戻る。
   * 「1か月待ってほしい」を、単なる損失ではなく資金繰りの問題として表現するために要る。
   */
  'deferredCash',
  // 対象案件
  'projectProgress', 'projectQuality', 'projectDebt', 'clientSatisfaction', 'projectDeadline',
  // 対象案件のチーム
  'teamFatigue', 'teamSatisfaction',
  // 対象社員
  'employeeFatigue', 'employeeSatisfaction', 'employeeSalary', 'employeeExperience',
  // 全社員
  'allFatigue', 'allSatisfaction', 'allSalary', 'allExperience',
] as const

export type EventEffectType = (typeof EVENT_EFFECT_TYPES)[number]

export type EventEffect = { type: EventEffectType; value: number }

export type EventChoice = {
  label: string
  detail: string
  effects: EventEffect[]
}

/** 発生条件。すべて AND で評価する（spec 7.1）。 */
export type EventConditions = {
  minWeek?: number
  maxWeek?: number
  minCompanyLevel?: number
  minReputation?: number
  minCompanyDebt?: number
  /** 進行中の案件が必要。対象案件はここから選ばれる */
  requiresActiveProject?: boolean
  /** 対象案件の技術的負債の下限 */
  minProjectDebt?: number
  /** 対象となる社員が必要 */
  requiresEmployee?: boolean
  /** この疲労を超える社員が必要。対象社員はその中から選ばれる */
  requiresEmployeeFatigueOver?: number
  /** 社員の平均満足度がこれ以下のときだけ発生する */
  maxAverageSatisfaction?: number
}

export type GameEventDefinition = {
  id: string
  category: string
  /** 抽選の重み。大きいほど出やすい */
  weight: number
  title: string
  /** `{project}` と `{employee}` は対象名へ差し替えられる */
  text: string
  conditions: EventConditions
  choices: EventChoice[]
}

const CONDITION_KEYS: (keyof EventConditions)[] = [
  'minWeek', 'maxWeek', 'minCompanyLevel', 'minReputation', 'minCompanyDebt',
  'requiresActiveProject', 'minProjectDebt', 'requiresEmployee', 'requiresEmployeeFatigueOver', 'maxAverageSatisfaction',
]

const validate = (entries: unknown): GameEventDefinition[] => {
  if (!Array.isArray(entries)) throw new Error('events.json: 配列ではありません')

  const seen = new Set<string>()
  return entries.map((entry, index) => {
    const where = `events.json[${index}]`
    const event = entry as GameEventDefinition

    if (typeof event.id !== 'string' || event.id.length === 0) throw new Error(`${where}: id がありません`)
    if (seen.has(event.id)) throw new Error(`${where}: id "${event.id}" が重複しています`)
    seen.add(event.id)

    for (const key of ['category', 'title', 'text'] as const) {
      if (typeof event[key] !== 'string' || event[key].length === 0) throw new Error(`${where}: ${key} がありません`)
    }
    if (typeof event.weight !== 'number' || event.weight <= 0) throw new Error(`${where}: weight は正の数である必要があります`)

    if (typeof event.conditions !== 'object' || event.conditions === null) throw new Error(`${where}: conditions がありません`)
    for (const key of Object.keys(event.conditions)) {
      if (!CONDITION_KEYS.includes(key as keyof EventConditions)) throw new Error(`${where}: 未知の条件 "${key}"`)
    }

    if (!Array.isArray(event.choices) || event.choices.length === 0) throw new Error(`${where}: choices が空です`)
    event.choices.forEach((choice, choiceIndex) => {
      const at = `${where}.choices[${choiceIndex}]`
      if (typeof choice.label !== 'string' || choice.label.length === 0) throw new Error(`${at}: label がありません`)
      if (typeof choice.detail !== 'string') throw new Error(`${at}: detail がありません`)
      if (!Array.isArray(choice.effects)) throw new Error(`${at}: effects が配列ではありません`)
      for (const effect of choice.effects) {
        if (!EVENT_EFFECT_TYPES.includes(effect?.type)) throw new Error(`${at}: 未知の効果 "${String(effect?.type)}"`)
        if (typeof effect.value !== 'number' || !Number.isFinite(effect.value)) throw new Error(`${at}: ${effect.type} の値が数値ではありません`)
      }
    })

    // 対象を指す本文なのに、対象を要求していない組み合わせを弾く
    if (event.text.includes('{project}') && !event.conditions.requiresActiveProject) {
      throw new Error(`${where}: 本文が {project} を使っていますが requiresActiveProject がありません`)
    }
    if (event.text.includes('{employee}')
      && !event.conditions.requiresEmployee && event.conditions.requiresEmployeeFatigueOver === undefined) {
      throw new Error(`${where}: 本文が {employee} を使っていますが対象社員の条件がありません`)
    }

    return event
  })
}

export const gameEvents: GameEventDefinition[] = validate(catalogue)

export const findEvent = (id: string): GameEventDefinition | undefined =>
  gameEvents.find((event) => event.id === id)
