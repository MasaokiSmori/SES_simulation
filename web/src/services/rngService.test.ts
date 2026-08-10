import { describe, expect, it } from 'vitest'
import { createRng, createSeed, nextRandom, roller } from './rngService'

describe('乱数サービス', () => {
  it('同じ状態からは常に同じ値を返す', () => {
    const rng = createRng(42)

    expect(nextRandom(rng)).toEqual(nextRandom(rng))
  })

  it('引くたびに状態が進み、値が変わる', () => {
    const [first, next] = nextRandom(createRng(42))
    const [second] = nextRandom(next)

    expect(next.cursor).toBe(1)
    expect(first).not.toBe(second)
  })

  it('0以上1未満に収まる', () => {
    const roll = roller(createRng(7))
    const values = Array.from({ length: 500 }, () => roll.next())

    expect(Math.min(...values)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...values)).toBeLessThan(1)
    // 偏りが極端でないこと（平均が 0.5 付近）
    expect(values.reduce((total, value) => total + value, 0) / values.length).toBeCloseTo(0.5, 1)
  })

  it('int / between / chance / pick が範囲を守る', () => {
    const roll = roller(createRng(3))
    for (let index = 0; index < 200; index += 1) {
      expect(roll.int(5)).toBeGreaterThanOrEqual(0)
      expect(roll.int(5)).toBeLessThan(5)
      expect(roll.between(10, 20)).toBeGreaterThanOrEqual(10)
      expect(roll.between(10, 20)).toBeLessThanOrEqual(20)
      expect(['a', 'b', 'c']).toContain(roll.pick(['a', 'b', 'c']))
    }
    expect(typeof roll.chance(0.5)).toBe('boolean')
    expect(roll.chance(0)).toBe(false)
    expect(roll.chance(1)).toBe(true)
  })

  it('shuffle は要素を保ちつつ並びを変える', () => {
    const source = Array.from({ length: 20 }, (_, index) => index)
    const roll = roller(createRng(11))
    const shuffled = roll.shuffle(source)

    expect([...shuffled].sort((a, b) => a - b)).toEqual(source)
    expect(shuffled).not.toEqual(source)
  })

  it('シードが違えば系列も違う', () => {
    const take = (seed: number) => Array.from({ length: 10 }, (() => { const roll = roller(createRng(seed)); return () => roll.next() })())

    expect(take(1)).not.toEqual(take(2))
  })

  it('createSeed は毎回異なる値を返す', () => {
    const seeds = new Set(Array.from({ length: 50 }, createSeed))

    expect(seeds.size).toBeGreaterThan(45)
  })
})
