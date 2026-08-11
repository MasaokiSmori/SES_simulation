import { beforeEach, describe, expect, it } from 'vitest'
import { acceptProject, advanceWeek, assignEmployee, assignRefactoring, borrowMoney, createInitialState, dismissEmployee, startTraining } from '../game'
import {
  AUTOSAVE_SLOT, MANUAL_SLOTS, SAVE_SCHEMA_VERSION,
  deleteSave, listSlots, loadGame, saveGame, slotStatus,
} from './saveService'

/**
 * Node には localStorage が無いため、テスト用に最小限の実装を用意する。
 * jsdom を devDependencies へ足さずに済ませるための措置。
 */
if (typeof globalThis.localStorage === 'undefined') {
  const entries = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => entries.has(key) ? entries.get(key)! : null,
      setItem: (key: string, value: string) => { entries.set(key, String(value)) },
      removeItem: (key: string) => { entries.delete(key) },
      clear: () => { entries.clear() },
      key: (index: number) => [...entries.keys()][index] ?? null,
      get length() { return entries.size },
    } satisfies Storage,
  })
}

const storageKey = (slot: number) => `dev-company.save.slot.${slot}`

/** 進行させた状態を作る（配置・週送りを経た状態で往復させる） */
const playedState = () => {
  const initial = createInitialState()
  let state = acceptProject(initial, initial.offers[0].id)
  state = assignEmployee(state, state.projects[0].id, 'emp-001')
  return advanceWeek(advanceWeek(state))
}

beforeEach(() => {
  localStorage.clear()
})

describe('セーブ／ロード', () => {
  it('保存した状態をそのまま復元できる', () => {
    const state = playedState()

    const saved = saveGame(1, state)
    expect(saved.ok).toBe(true)

    const loaded = loadGame(1)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.state).toEqual(state)
  })

  it('復元した状態から週送りを続けられる', () => {
    const state = playedState()
    saveGame(1, state)
    const loaded = loadGame(1)
    if (!loaded.ok) throw new Error(loaded.reason)

    const fromOriginal = advanceWeek(state)
    const fromLoaded = advanceWeek(loaded.state)

    // 同じ状態からは同じ結果になる（spec 2.1 の再現性）
    expect(fromLoaded).toEqual(fromOriginal)
  })

  it('空のスロットはロードに失敗し、理由を返す', () => {
    const loaded = loadGame(2)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('空')
  })

  it('一覧はスロットの要約を返す', () => {
    saveGame(1, playedState())

    const slots = listSlots()

    expect(slots).toHaveLength(1 + MANUAL_SLOTS.length)
    const first = slots.find((slot) => slot.slot === 1)
    expect(first?.kind).toBe('ready')
    if (first?.kind !== 'ready') return
    expect(first.summary.week).toBe(3)
    expect(first.summary.companyLevel).toBe(1)
    expect(first.summary.employees).toBe(10)
  })

  it('壊れたJSONは削除せず、破損として理由を伝える', () => {
    localStorage.setItem(storageKey(1), '{ this is not json')

    const status = slotStatus(1)

    expect(status.kind).toBe('broken')
    if (status.kind !== 'broken') return
    expect(status.reason).toContain('JSON')
    // spec 11: 破損セーブは自動削除しない
    expect(localStorage.getItem(storageKey(1))).not.toBeNull()
  })

  it('参照の壊れたセーブは読み込みを拒否する', () => {
    const state = playedState()
    const broken = {
      ...state,
      employees: state.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, assignedProjectId: 'project-does-not-exist' }
        : employee),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: broken.week, state: broken,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('存在しない案件')
  })

  it('値域を外れたセーブは読み込みを拒否する', () => {
    const state = { ...playedState(), companyLevel: 99 }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: state.week, state,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('companyLevel')
  })

  it('社員の必須項目・スキル・研修状態まで検証して破損セーブを拒否する', () => {
    const state = playedState()
    const broken = {
      ...state,
      employees: state.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, name: '', skills: { ...employee.skills, web: 150 }, training: { program: 'unknown', remainingWeeks: 0 } }
        : employee),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: broken.week, state: broken,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('名前')
  })

  it('案件の方針や現金履歴が壊れたセーブを拒否し、保存時にも上書きしない', () => {
    const state = playedState()
    const brokenLoad = {
      ...state,
      projects: state.projects.map((project) => ({ ...project, policy: 'unknown' })),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: brokenLoad.week, state: brokenLoad,
    }))
    const loaded = loadGame(1)
    expect(loaded.ok).toBe(false)
    if (!loaded.ok) expect(loaded.reason).toContain('方針')

    const invalidSave = saveGame(2, { ...state, cashHistory: [] })
    expect(invalidSave.ok).toBe(false)
    expect(localStorage.getItem(storageKey(2))).toBeNull()
  })

  it('現行スキーマでも週送りに必要な状態が欠けたセーブを拒否する', () => {
    const state = playedState()
    const broken = {
      ...state,
      rng: undefined,
      results: undefined,
      gameOutcome: null,
      employees: state.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, idleWeeks: -1 }
        : employee),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: broken.week, state: broken,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('乱数状態')
  })

  it('旧スキーマ(v2)のセーブは決着済み案件を集計へ畳み込んで移行できる', () => {
    const state = playedState()
    const legacy = {
      ...state,
      projects: [
        { ...state.projects[0], status: 'completed', id: 'p-done' },
        { ...state.projects[0], status: 'failed', id: 'p-failed' },
        { ...state.projects[0], status: 'development', id: 'p-open' },
      ],
      employees: state.employees.map((employee) => ({ ...employee, assignedProjectId: null })),
    }
    delete (legacy as Partial<typeof legacy> & { results?: unknown }).results
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: 2, createdAt: '', savedAt: '', week: legacy.week, state: legacy,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.state.projects.map((project) => project.id)).toEqual(['p-open'])
    expect(loaded.state.results.delivered).toBe(1)
    expect(loaded.state.results.failed).toBe(1)
  })

  it('未知の新しいスキーマは移行できないことを伝える', () => {
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION + 1, createdAt: '', savedAt: '', week: 1, state: createInitialState(),
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('新しいバージョン')
  })

  it('保存は一時キーを残さない', () => {
    saveGame(1, playedState())

    expect(localStorage.getItem(`${storageKey(1)}.tmp`)).toBeNull()
  })

  it('上書き保存しても作成日時は保たれる', () => {
    saveGame(1, playedState())
    const created = JSON.parse(localStorage.getItem(storageKey(1))!).createdAt

    saveGame(1, advanceWeek(playedState()))
    const after = JSON.parse(localStorage.getItem(storageKey(1))!)

    expect(after.createdAt).toBe(created)
    expect(after.state.week).toBe(4)
  })

  it('削除したスロットは空に戻る', () => {
    saveGame(AUTOSAVE_SLOT, playedState())
    expect(slotStatus(AUTOSAVE_SLOT).kind).toBe('ready')

    deleteSave(AUTOSAVE_SLOT)

    expect(slotStatus(AUTOSAVE_SLOT).kind).toBe('empty')
  })
})

describe('銀行融資の永続化', () => {
  it('借入状態をそのまま復元できる', () => {
    const state = { ...playedState(), companyLevel: 2 }
    const borrowed = borrowMoney(state, 2_000_000)

    const saved = saveGame(1, borrowed)
    if (!saved.ok) throw new Error(`save: ${saved.reason}`)
    const loaded = loadGame(1)

    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.loan).toEqual({ principal: 2_000_000, totalBorrowed: 2_000_000, totalInterest: 0 })
  })

  it('旧スキーマ(v7)のセーブは無借金として移行できる', () => {
    const state = playedState()
    const legacy = { ...state } as Partial<typeof state> & { loan?: unknown }
    delete legacy.loan
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: 7, createdAt: '', savedAt: '', week: state.week, state: legacy,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.state.loan).toEqual({ principal: 0, totalBorrowed: 0, totalInterest: 0 })
  })

  it('壊れた借入情報を拒否する', () => {
    const state = playedState()
    for (const [loan, reason] of [
      [{ principal: -1, totalBorrowed: 0, totalInterest: 0 }, 'principal'],
      [{ principal: 100, totalBorrowed: 10, totalInterest: 0 }, '累計借入額'],
      [{ principal: 0, totalBorrowed: 0 }, 'totalInterest'],
    ] as const) {
      localStorage.setItem(storageKey(1), JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: state.week, state: { ...state, loan },
      }))

      const loaded = loadGame(1)

      expect(loaded.ok).toBe(false)
      if (loaded.ok) return
      expect(loaded.reason).toContain(reason)
    }
  })
})

describe('週の途中の保存', () => {
  /**
   * cashHistory は週末の現金の記録なので、週の途中で現金が動けば cash とずれる。
   * それを不正と判定していたため、受注・研修・解雇の直後は保存できなかった。
   */
  it('現金が動く操作の直後でも保存できる', () => {
    const base = playedState()
    const cases = {
      受注: acceptProject(base, base.offers[0].id),
      研修: startTraining(base, 'emp-002', 'web'),
      解雇: dismissEmployee(base, 'emp-003'),
      借入: borrowMoney({ ...base, companyLevel: 2 }, 1_000_000),
    }

    for (const [label, state] of Object.entries(cases)) {
      const saved = saveGame(1, state)
      expect(saved.ok, `${label}: ${saved.ok ? '' : saved.reason}`).toBe(true)

      const loaded = loadGame(1)
      expect(loaded.ok).toBe(true)
      if (!loaded.ok) return
      expect(loaded.state.cash).toBe(state.cash)
    }
  })
})

describe('入金予定の永続化', () => {
  const withReceivable = () => ({
    ...playedState(),
    receivables: [{ dueWeek: 12, amount: 1_800_000, label: '入金の遅延' }],
  })

  it('入金予定をそのまま復元できる', () => {
    const state = withReceivable()
    const saved = saveGame(1, state)
    expect(saved.ok, saved.ok ? '' : saved.reason).toBe(true)

    const loaded = loadGame(1)
    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.receivables).toEqual(state.receivables)
  })

  it('旧スキーマ(v8)のセーブは予定なしとして移行できる', () => {
    const state = playedState()
    const legacy = { ...state } as Partial<typeof state> & { receivables?: unknown }
    delete legacy.receivables
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: 8, createdAt: '', savedAt: '', week: state.week, state: legacy,
    }))

    const loaded = loadGame(1)

    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.receivables).toEqual([])
  })

  it('壊れた入金予定を拒否する', () => {
    const state = playedState()
    for (const [receivables, reason] of [
      [[{ dueWeek: 0, amount: 100, label: 'x' }], '期日'],
      [[{ dueWeek: 5, amount: 0, label: 'x' }], '金額'],
      [[{ dueWeek: 5, amount: 100, label: '' }], '名称'],
      ['配列ではない', '配列'],
    ] as const) {
      localStorage.setItem(storageKey(1), JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: state.week, state: { ...state, receivables },
      }))

      const loaded = loadGame(1)

      expect(loaded.ok).toBe(false)
      if (loaded.ok) return
      expect(loaded.reason).toContain(reason)
    }
  })
})

describe('上場の永続化', () => {
  const listedState = () => {
    const base = playedState()
    return {
      ...base,
      ipo: { listedWeek: 100, shares: 1_300_000, sharePrice: 8_500, offerPrice: 8_000, raised: 2_600_000_000, peakPrice: 9_100 },
    }
  }

  it('上場情報をそのまま復元できる', () => {
    const state = listedState()
    const saved = saveGame(1, state)
    expect(saved.ok, saved.ok ? '' : saved.reason).toBe(true)

    const loaded = loadGame(1)
    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.ipo).toEqual(state.ipo)
  })

  it('旧スキーマ(v9)のセーブは未上場として移行できる', () => {
    const state = playedState()
    const legacy = { ...state } as Partial<typeof state> & { ipo?: unknown }
    delete legacy.ipo
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: 9, createdAt: '', savedAt: '', week: state.week, state: legacy,
    }))

    const loaded = loadGame(1)

    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.ipo).toBeNull()
  })

  it('壊れた上場情報を拒否する', () => {
    const state = listedState()
    for (const [ipo, reason] of [
      [{ ...state.ipo, sharePrice: 0 }, 'sharePrice'],
      [{ ...state.ipo, listedWeek: 0 }, '上場週'],
      [{ ...state.ipo, raised: -1 }, '調達額'],
      [{ ...state.ipo, peakPrice: 100 }, '最高株価'],
    ] as const) {
      localStorage.setItem(storageKey(1), JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: state.week, state: { ...state, ipo },
      }))

      const loaded = loadGame(1)

      expect(loaded.ok).toBe(false)
      if (loaded.ok) return
      expect(loaded.reason).toContain(reason)
    }
  })
})

describe('社内改善の永続化', () => {
  it('社内改善の状態をそのまま復元できる', () => {
    const state = assignRefactoring(playedState(), 'emp-002')
    const saved = saveGame(1, state)
    expect(saved.ok, saved.ok ? '' : saved.reason).toBe(true)

    const loaded = loadGame(1)
    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.employees.find((employee) => employee.id === 'emp-002')?.internalWork).toBe('refactoring')
  })

  it('旧スキーマ(v10)のセーブは全員が未従事として移行できる', () => {
    const state = playedState()
    const legacy = {
      ...state,
      employees: state.employees.map((employee) => {
        const copy = { ...employee } as Partial<typeof employee>
        delete copy.internalWork
        return copy
      }),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: 10, createdAt: '', savedAt: '', week: state.week, state: legacy,
    }))

    const loaded = loadGame(1)

    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.employees.every((employee) => employee.internalWork === null)).toBe(true)
  })

  it('兼務している壊れたセーブを拒否する', () => {
    const state = playedState()
    const broken = {
      ...state,
      // 案件に参画したまま社内改善にも就いている
      employees: state.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, internalWork: 'refactoring' }
        : employee),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION, createdAt: '', savedAt: '', week: state.week, state: broken,
    }))

    const loaded = loadGame(1)

    expect(loaded.ok).toBe(false)
    if (loaded.ok) return
    expect(loaded.reason).toContain('兼務')
  })
})

describe('疲労の整数化', () => {
  it('旧スキーマ(v11)の小数の疲労を丸めて移行できる', () => {
    const state = playedState()
    const legacy = {
      ...state,
      employees: state.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, fatigue: 86.40000000000002 }
        : employee),
    }
    localStorage.setItem(storageKey(1), JSON.stringify({
      schemaVersion: 11, createdAt: '', savedAt: '', week: state.week, state: legacy,
    }))

    const loaded = loadGame(1)

    if (!loaded.ok) throw new Error(loaded.reason)
    expect(loaded.state.employees.find((employee) => employee.id === 'emp-001')?.fatigue).toBe(86)
    expect(loaded.state.employees.every((employee) => Number.isInteger(employee.fatigue))).toBe(true)
  })
})
