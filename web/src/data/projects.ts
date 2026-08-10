import type { ProjectTemplate } from '../game'
import catalogue from './projects.json'

/**
 * 案件テンプレートのカタログ。実データは `projects.json` が持ち、この層は検証だけを行う。
 *
 * `minCompanyLevel` は出現に必要な会社レベル。案件抽選では「現在レベル」と
 * 「ひとつ下のレベル」の帯だけを対象にするため、会社が育つと小口案件は自然に姿を消し、
 * 単価と規模の大きい案件へ入れ替わる。
 *
 * 着手金の比率はレベル帯ごとに下げてある（Lv1〜2は40%、Lv3は30%、Lv4以上は25%）。
 * 規模が大きくなるほど先に受け取れる現金の割合が減り、資金繰りの難度が上がる。
 */

const SKILL_KEYS = ['web', 'mobile', 'infrastructure', 'security', 'data'] as const

/**
 * spec 7.1 が求めるコンテンツ検証。ID重複・必須キー・値域を読み込み時に確かめ、
 * 壊れたデータのままゲームが始まらないようにする。
 */
const validate = (entries: unknown): ProjectTemplate[] => {
  if (!Array.isArray(entries)) throw new Error('projects.json: 配列ではありません')

  const seen = new Set<string>()
  return entries.map((entry, index) => {
    const where = `projects.json[${index}]`
    const template = entry as ProjectTemplate

    const requireNumber = (key: keyof ProjectTemplate, min: number, max: number) => {
      const value = template[key]
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
        throw new Error(`${where}: ${String(key)} は ${min}〜${max} の数値である必要があります（実際: ${String(value)}）`)
      }
    }

    if (typeof template.id !== 'string' || template.id.length === 0) throw new Error(`${where}: id がありません`)
    if (seen.has(template.id)) throw new Error(`${where}: id "${template.id}" が重複しています`)
    seen.add(template.id)

    if (typeof template.name !== 'string' || template.name.length === 0) throw new Error(`${where}: name がありません`)
    if (typeof template.category !== 'string' || template.category.length === 0) throw new Error(`${where}: category がありません`)

    requireNumber('minCompanyLevel', 1, 5)
    requireNumber('minReputation', 0, 100)
    requireNumber('reward', 1, 10_000_000_000)
    requireNumber('upfrontPayment', 0, template.reward)
    requireNumber('requiredWork', 1, 100_000)
    requireNumber('deadlineWeeks', 1, 200)
    requireNumber('recommendedPeople', 1, 100)
    requireNumber('qualityRequirement', 0, 100)
    requireNumber('reputationReward', 0, 100)
    requireNumber('penalty', 0, 10_000_000_000)

    if (typeof template.requiredSkills !== 'object' || template.requiredSkills === null) {
      throw new Error(`${where}: requiredSkills がありません`)
    }
    for (const skill of SKILL_KEYS) {
      const value = template.requiredSkills[skill]
      if (typeof value !== 'number' || value < 0 || value > 100) {
        throw new Error(`${where}: requiredSkills.${skill} は 0〜100 の数値である必要があります（実際: ${String(value)}）`)
      }
    }

    return template
  })
}

export const projectTemplates: ProjectTemplate[] = validate(catalogue)
