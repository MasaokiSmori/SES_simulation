/**
 * エンディング定義。`production.md` 8章の5種を土台に、
 * 未実装の自社SaaSの枠を、現在のシステムで表現できる「技術で選ばれる会社」に置き換えている。
 *
 * 判定は上から順に評価し、最初に条件を満たしたものを採用する（spec 12：優先順を固定する）。
 */

export type EndingId =
  | 'bankrupt'
  | 'publicCompany'
  | 'collapsed'
  | 'blackCompany'
  | 'burningSier'
  | 'boutique'
  | 'techLeader'
  | 'standard'

export type EndingSummary = {
  weeks: number
  cash: number
  totalRevenue: number
  totalProfit: number
  profitRate: number
  peakEmployees: number
  employees: number
  delivered: number
  failed: number
  overdueWeeks: number
  resignations: number
  overtimeWeeks: number
  averageSatisfaction: number
  reputation: number
  technicalDebt: number
  companyLevel: number
  specialists: number
  /** 上場していれば時価総額、未上場なら0 */
  marketCap: number
  /** 上場価格に対する株価の倍率。未上場なら0 */
  priceGrowth: number
  score: number
}

export type EndingDefinition = {
  id: EndingId
  title: string
  /** 一覧やSNS共有で使う短い会社タイプ名 */
  label: string
  description: string
  tone: 'good' | 'bad' | 'mixed'
  /** 上から順に評価する。true を返した最初のものが採用される */
  matches: (summary: EndingSummary) => boolean
}

export const ENDINGS: EndingDefinition[] = [
  {
    id: 'bankrupt',
    title: '倒産',
    label: '資金繰りに敗れた会社',
    tone: 'bad',
    description: '月末の支払いができず、会社は事業を停止しました。売上があっても、手元の現金が尽きれば終わりです。',
    matches: () => false, // 決着種別から直接割り当てる
  },
  {
    id: 'collapsed',
    title: '人がいなくなった',
    label: '誰も残らなかった会社',
    tone: 'bad',
    description: '社員が全員去り、事業を続けられなくなりました。会社を動かしていたのは、数字ではなく人でした。',
    matches: () => false,
  },
  {
    id: 'blackCompany',
    title: 'ブラック開発会社',
    label: 'ブラック開発会社',
    tone: 'bad',
    description: '数字は残りました。ただし社員は残業に明け暮れ、士気は下がったままです。この会社で長く働きたいと思う人は、多くありません。',
    // 大量離職まで進むと倒産が先に来るため、「生き残っているブラック」を残業量と士気で判定する
    matches: (s) => s.overtimeWeeks >= 120 && s.averageSatisfaction <= 75,
  },
  {
    id: 'burningSier',
    title: '売上だけは立派な炎上SIer',
    label: '炎上SIer',
    tone: 'bad',
    description: '売上は積み上がりました。しかし納期は守れず、失敗案件と炎上が常態化しています。規模は手に入れましたが、信頼は残りませんでした。',
    // 抱えきれない量を受注し続けた結果。黒字でも炎上が常態化していれば該当する
    matches: (s) => s.totalRevenue >= 250_000_000 && (s.failed >= 10 || s.overdueWeeks >= 80),
  },
  {
    id: 'publicCompany',
    title: '上場企業',
    label: '上場企業',
    tone: 'good',
    description: '株式を公開し、会社は個人のものではなくなりました。市場はあなたの経営を毎週採点し続けます。ここまで来た会社は多くありません。',
    // 会社レベルは判定に使わない。上場そのものが Lv5 到達を前提にしているため
    matches: (s) => s.marketCap > 0,
  },
  {
    id: 'techLeader',
    title: '技術で選ばれる会社',
    label: '技術特化企業',
    tone: 'good',
    description: '高い評判と専門人材を武器に、選ばれる側の会社になりました。単価で戦わず、指名で仕事が来ます。',
    // 専門職は会社レベルで定員が決まるため、少数精鋭でも届く水準に置く
    matches: (s) => s.reputation >= 80 && s.specialists >= 1 && s.failed === 0 && s.technicalDebt <= 35,
  },
  {
    id: 'boutique',
    title: '優良少数精鋭企業',
    label: '少数精鋭企業',
    tone: 'good',
    description: '規模は追わず、利益率と働きやすさを両立させました。小さくとも、続けられる会社です。',
    matches: (s) => s.employees <= 14 && s.profitRate >= 0.2 && s.averageSatisfaction >= 80 && s.technicalDebt <= 30,
  },
  {
    id: 'standard',
    title: '堅実な開発会社',
    label: '堅実な開発会社',
    tone: 'mixed',
    description: '3年間、会社を存続させました。派手さはありませんが、案件をこなし、人を守り、次の年へ繋げています。',
    matches: () => true,
  },
]

export const findEnding = (id: EndingId): EndingDefinition =>
  ENDINGS.find((ending) => ending.id === id) ?? ENDINGS[ENDINGS.length - 1]
