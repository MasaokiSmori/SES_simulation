/**
 * 会社レベルの定義。レベルアップは「オフィス引っ越し」として実行する。
 *
 * 昇格には 社員数・累計売上 の到達と、引っ越し費用の支払いが必要になる。
 * 見返りは オフィス上限（採用できる人数）・出現する案件の単価・採用候補の質。
 * 代償は 家賃の恒久的な増加で、引っ越し直後は固定費だけが先に重くなる。
 */
export type CompanyLevelDefinition = {
  level: number
  name: string
  officeCapacity: number
  rentPerMonth: number
  /** このレベルへ上がるために必要な社員数。レベル1は開始時点なので0。 */
  requiredEmployees: number
  /** このレベルへ上がるために必要な累計売上。 */
  requiredTotalRevenue: number
  /** このレベルへ上がるために必要な評判。規模だけでは上がれないようにする（spec 20）。 */
  requiredReputation: number
  /** このレベルへ上がるための引っ越し費用。 */
  movingCost: number
  /** 抱えられる専門職の上限。組織が大きくなるほど専門部隊を持てる。 */
  specialistCapacity: number
}

export const COMPANY_LEVELS: CompanyLevelDefinition[] = [
  {
    level: 1, name: '零細受託会社',
    officeCapacity: 15, rentPerMonth: 200_000,
    specialistCapacity: 1,
    requiredReputation: 0, requiredEmployees: 0, requiredTotalRevenue: 0, movingCost: 0,
  },
  {
    level: 2, name: '専門開発会社',
    officeCapacity: 26, rentPerMonth: 520_000,
    specialistCapacity: 2,
    requiredReputation: 35, requiredEmployees: 12, requiredTotalRevenue: 60_000_000, movingCost: 6_000_000,
  },
  {
    level: 3, name: '中小IT企業',
    officeCapacity: 42, rentPerMonth: 1_200_000,
    specialistCapacity: 4,
    requiredReputation: 55, requiredEmployees: 21, requiredTotalRevenue: 220_000_000, movingCost: 20_000_000,
  },
  {
    level: 4, name: '中堅SI企業',
    officeCapacity: 68, rentPerMonth: 2_600_000,
    specialistCapacity: 7,
    requiredReputation: 70, requiredEmployees: 35, requiredTotalRevenue: 700_000_000, movingCost: 60_000_000,
  },
  {
    level: 5, name: '総合IT企業',
    officeCapacity: 105, rentPerMonth: 5_000_000,
    specialistCapacity: 11,
    // 3年で到達できる上限に近い水準。最善手（大量採用＋6件並行）でぎりぎり届く。
    requiredReputation: 85, requiredEmployees: 56, requiredTotalRevenue: 1_500_000_000, movingCost: 150_000_000,
  },
]

export const MAX_COMPANY_LEVEL = COMPANY_LEVELS.length

export const companyLevelDefinition = (level: number): CompanyLevelDefinition =>
  COMPANY_LEVELS[Math.min(Math.max(level, 1), MAX_COMPANY_LEVEL) - 1]
