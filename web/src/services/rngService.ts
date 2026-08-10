/**
 * 乱数サービス。spec 2.1「同じ初期セーブ・同じ操作列なら同じ結果になる」を満たすため、
 * `Math.random()` を直接使わず、シードとカーソルだけで再現できる擬似乱数に一元化する。
 *
 * 状態は `GameState` に含めてセーブへ乗せる。ロードすれば乱数の続きも復元される。
 */

export type Rng = {
  /** 新規ゲーム開始時に決まる種。以後変わらない。 */
  seed: number
  /** 何回引いたか。これが進むことで系列が進む。 */
  cursor: number
}

/** 新規ゲーム用のシードを作る。ここだけは真の乱数を使う。 */
export const createSeed = (): number => Math.floor(Math.random() * 2 ** 31)

export const createRng = (seed: number): Rng => ({ seed, cursor: 0 })

/**
 * mulberry32。シードとカーソルから 0以上1未満の値を決定的に返す。
 * 同じ (seed, cursor) からは常に同じ値になる。
 */
const valueAt = (seed: number, cursor: number): number => {
  let t = (seed + cursor * 0x6d2b79f5) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** 1つ引いて、次の状態と一緒に返す。 */
export const nextRandom = (rng: Rng): [number, Rng] => [valueAt(rng.seed, rng.cursor), { ...rng, cursor: rng.cursor + 1 }]

/**
 * 連続して乱数を引くための小さなヘルパー。
 * 呼び出し側は `roll.next()` などを好きなだけ使い、最後に `roll.state()` で次の状態を取り出す。
 * 状態は関数の外へ漏れないため、`GameState` の更新は従来どおり明示的に行える。
 */
export const roller = (start: Rng) => {
  let current = start
  const next = () => {
    const [value, updated] = nextRandom(current)
    current = updated
    return value
  }
  return {
    /** 0以上1未満 */
    next,
    /** 0以上 maxExclusive 未満の整数 */
    int: (maxExclusive: number) => Math.floor(next() * Math.max(1, maxExclusive)),
    /** min以上 max以下の実数 */
    between: (min: number, max: number) => min + next() * (max - min),
    /** 確率 chance（0〜1）で true */
    chance: (chance: number) => next() < chance,
    /** 配列から1つ選ぶ */
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
    /** 配列をシャッフルした新しい配列を返す（Fisher-Yates） */
    shuffle: <T>(items: readonly T[]): T[] => {
      const result = [...items]
      for (let index = result.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(next() * (index + 1))
        ;[result[index], result[swap]] = [result[swap], result[index]]
      }
      return result
    },
    /** 使い終わったあとの状態 */
    state: () => current,
  }
}
