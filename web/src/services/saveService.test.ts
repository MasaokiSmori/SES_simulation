import { beforeEach, describe, expect, it } from 'vitest'
import { acceptProject, advanceWeek, assignEmployee, createInitialState } from '../game'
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
