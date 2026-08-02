# Dev Company 総合設計開発書

## 1. 目的とスコープ

本書は [production.md](production.md) の総合構想を、創業期の受託開発会社から、SES・派遣、コンサルティング、自社プロダクト、事業部制、上場企業経営まで一貫して実現するための実装設計書である。

ゲーム全体の目標は「案件を選び、人を配置し、納期・品質・疲労・資金繰りのトレードオフを判断すること」を、会社規模に応じて個人・チーム・部署・企業ポートフォリオの経営へ発展させることとする。1 プレイ 30〜45 分を維持するため、大規模化に伴って管理の粒度を社員単位からチーム／部署単位へ段階的に切り替える。主実装は React + TypeScript によるローカル完結Webアプリとし、ブラウザで提供する。Windowsアプリ配布が必要になった時はElectronで包む。

### 1.1 完成版で実装するもの

- 3 年間（144 週）の週ターン制ゲーム
- 会社、社員、案件、採用、配置、週送り、月末決算
- 疲労・満足度・品質・技術的負債・退職判定
- 受託、SES・派遣、コンサル、保守、自社 SaaS、ライセンスの各事業
- 技術、デザイン、営業、コンサル、コーポレートを含む職種・役職・雇用形態
- 顧客アカウント、提案・入札、パートナー・外注、育成、部署 KPI
- 会社レベル 1〜7、子会社、M&A、上場準備、株主・IR・ガバナンス
- データ定義された案件・人物特性・イベント・企業方針・エンディング
- ローカルセーブ／ロード、リザルト、テキスト共有

### 1.2 実装しないもの

オンライン対戦、ランキング、3D オフィス、社員の自由移動、ボイス、AI 生成会話、ユーザー投稿、実在技術の詳細な再現、複雑な税務、スマートフォン最適化は対象外とする。株式市場は実在の市場再現ではなく、上場後の企業価値・株主期待・資金調達・ガバナンスを扱う抽象化された経営システムとして実装する。

## 2. 技術方針

| 項目 | 決定 |
|---|---|
| UI基盤 | React 19 + TypeScript + Vite |
| 言語 | TypeScript（strict） |
| UI | HTML/CSSベース。カード、表、進捗バー、モーダル |
| 解像度 | 1280×720 を基準、最小 1024×640 |
| セーブストア | バージョン付きJSON。ブラウザではLocalStorage、Electron移行時はローカルファイル |
| コンテンツ | JSON。テンプレートは不変、実行中の状態は SaveGame に複製 |
| 乱数 | シードを SaveGame に保存し、`RandomNumberGenerator` を一元管理 |
| ローカルDB | 使用しない。SQLite は大量履歴・検索・複数プロファイルが必要になった場合のみ検討 |
| CI / 配布 | GitHub Actions でテストと Windows Export を実行。初期配布は Windows ZIP、Steam 対応は後続 |
| 外部サーバー | 使用しない。認証、クラウドセーブ、ランキング、分析基盤は未実装 |

### 2.1 設計原則

- シミュレーションは UI から独立した `GameState` とサービス層に置く。
- 状態を直接書き換える入口は `GameStore` のアクションだけにする。
- 同じ初期セーブ・同じ操作列なら同じ結果になるよう、乱数呼び出しは `RngService` に集約する。
- 表示文言、イベント、案件、特性は ID で参照し、コードへ直書きしない。
- 各週の変化を `TurnReport` として記録し、週送りの結果とデバッグに利用する。
- オフラインで完結するため、ゲーム進行にネットワーク接続を要求しない。

### 2.2 フロントエンド設計

Reactコンポーネントをフロントエンドとする。画面は状態の表示とプレイヤー操作の入力に専念し、会社・社員・案件データを直接変更しない。

```text
画面・コンポーネント
  → UI コマンド（受注、配置、方針変更、週送りなど）
    → GameStore のアクション
      → ドメイン関数 / GameState
        → 新しい不変 State
          → React の再描画
```

- `Dashboard`、`Projects`、`Employees` などのコンポーネントは `GameStore` を購読して描画する。
- UI からの操作は `acceptProject(projectId)` のような明示的なアクションに変換する。
- UI が行う計算は、表示用の整形、入力検証、予測値の提示だけに限定する。
- 画面遷移、モーダル、通知は `UiRouter` が管理し、ドメインサービスに依存させない。
- 重要な数値の算出根拠はツールチップと週次ログから追跡可能にする。

### 2.3 バックエンド（ゲームロジック）設計

本ゲームにおけるバックエンドはネットワークサーバーではなく、Reactアプリ内のTypeScriptドメイン層である。将来、クラウドセーブ等を追加しても、ゲームロジックはサーバーへ移さずローカルで完結させる。

| コンポーネント | 責務 |
|---|---|
| `GameStore` | UIアクションの受け付け、実行可否の検証、状態更新、変更通知 |
| `TurnResolver` | 週・月・年度処理を固定順で解決し `TurnReport` を生成 |
| `ProjectService` | 受注、配置、進捗、納品、契約別収益の解決 |
| `OrganizationService` | 部署、役職、予算、KPI、人員充足率の更新 |
| `CustomerService` | 顧客関係、提案、継続案件、紹介の更新 |
| `EventService` | 発生条件の評価、選択肢効果、履歴の記録 |
| `SaveService` | LocalStorage/ファイルへのセーブ、ロード、データ検証、スキーマ移行 |
| `RngService` | シード、乱数状態、抽選 API の一元管理 |

各サービスは React コンポーネントを参照せず、入力と `GameState` から結果を返す。これにより自動テスト、バランスシミュレーション、将来の別 UI への差し替えを可能にする。

### 2.4 ローカル保存・データベース方針

**結論として、ゲーム進行の保存には SQLite 等のデータベースを採用しない。** セーブは一つの時点の `SaveGame` を復元することが目的であり、リレーショナル検索や同時更新を必要としないため、JSON のほうが単純で、可搬性・デバッグ性・Webアプリとの親和性が高い。

保存先はブラウザのLocalStorage（キー: `dev-company.save.slot.{n}`）とし、次を分離する。Electron配布時は同じJSONをアプリデータディレクトリへ書き出す。

| データ | 形式・保存先 | 更新タイミング |
|---|---|---|
| ゲーム進行 | LocalStorageのJSON値 | 手動保存、イベント決定後、週処理後、月末後 |
| セーブ一覧メタデータ | LocalStorageのJSON値 | セーブ作成・削除・更新時 |
| ユーザー設定 | LocalStorageのJSON値 | 設定変更時 |
| 静的コンテンツ | `web/src/data/*.ts` またはJSON | アプリ更新時のみ |
| デバッグログ | ブラウザConsole / 開発時のみ | セッション中 |

セーブ本体は `schema_version`、作成日時、更新日時、プレイ時間、乱数シードと状態を持つ。保存時は `slot_{n}.tmp` へ完全に書き込み、検証後に本ファイルへ置換する。ロード時にはJSON構文、スキーマ、参照 ID、値域を検証し、破損したセーブは削除せず読み込み失敗理由を表示する。

SQLite を検討するのは、次のいずれかが実際に必要になった時だけとする。

- 数千件以上のイベント履歴・会社履歴を、ゲーム内で横断検索・集計する。
- 多数の会社プロファイル、リプレイ、実績、統計を高速に一覧・検索する。
- 外部ツールやエディタが、プレイデータを安全に部分更新する。

その場合も、ゲームを再開するための `SaveGame` スナップショットはJSONのまま保ち、SQLite は履歴・分析用の補助ストアに限定する。SQLite導入時はSQLをReactコンポーネントやドメインサービスへ漏らさない `Repository` 層を追加する。

### 2.5 インフラ・ビルド仕様

- Git リポジトリでソース、JSONコンテンツ、テストを管理する。LocalStorageのセーブとログは管理対象外とする。
- GitHub Actions は push と pull request ごとに、`npm run lint`、`npm test`、`npm run build` を実行する。
- `Dockerfile` はNode.jsと依存関係を固定した検証環境を定義し、ローカルとCIのlint・test・buildで共用する。DockerはブラウザのGUI操作・目視プレイには用いない。
- Export はバージョン番号を付けた ZIP として保存する。リリース時に Steam 向け成果物へ転用可能な構造にする。
- CI は外部サービスを必要としない。署名、Steam アップロード、クラッシュ収集は配布段階で別途追加する。
- クラウドセーブを導入する場合は、Steam Cloud を第一候補とし、独自の認証・同期サーバーを新設しない。

## 3. プロジェクト構成

```text
web/
  src/
    components/
    data/
    domain/
      models.ts
      turnResolver.ts
      projectService.ts
      eventService.ts
      rngService.ts
    stores/
      gameStore.ts
    services/
      saveService.ts
    App.tsx
  tests/
  package.json
  vite.config.ts
```

`App.tsx` は上部ステータスバー、画面コンテナ、モーダルコンテナを所有する。各画面コンポーネントは状態を直接変更せず、`GameStore` のアクションを通して更新する。

## 4. ドメインモデル

### 4.1 列挙値

```text
Role: ENGINEER | SALES | PM | DESIGNER | PRODUCT_MANAGER | CONSULTANT | PRE_SALES | QA | SRE | HR | FINANCE | LEGAL | EXECUTIVE
EmploymentType: PERMANENT | CONTRACT | CONTRACTOR | FREELANCER | DISPATCH | INTERN | OFFSHORE | SUBSIDIARY
BusinessType: CONTRACT_DEVELOPMENT | SES | DISPATCH | CONSULTING | MAINTENANCE | SAAS | LICENSE
DepartmentType: DEVELOPMENT | WEB_MOBILE | INFRA_SRE | AI_DATA | QA | DESIGN | SALES | PRE_SALES | CONSULTING | SES | PRODUCT | CS | HR | FINANCE | LEGAL | CORPORATE_PLANNING
Seniority: JUNIOR | MID | SENIOR | LEAD | MANAGER | DIRECTOR | EXECUTIVE
ProjectStatus: OFFERED | ACCEPTED | DEVELOPMENT | AT_RISK | READY_TO_DELIVER | COMPLETED | FAILED | CANCELLED
DevelopmentPolicy: SPEED | BALANCED | QUALITY
OvertimePolicy: NONE | MODERATE | DEATH_MARCH
EventTiming: WEEK_START | WEEK_END | MONTH_END
```

### 4.2 実行時データ

主要モデルは Dictionary ではなく `RefCounted` の型付きモデルとして扱い、JSON との変換を `to_dict()` / `from_dict()` に限定する。

| モデル | 主な責務・必須フィールド |
|---|---|
| `CompanyState` | week, cash, total_revenue, total_expense, reputation, technical_debt, client_satisfaction, office_capacity, company_level, valuation, funding, governance, listed, statistics |
| `EmployeeState` | id, name, role, specialty, seniority, employment_type, department_id, manager_id, level, salary, fatigue, satisfaction, experience, skills, traits, assignment, rest_weeks |
| `ProjectState` | id, template_id, customer_id, business_type, contract_type, name, category, reward, upfront_payment, monthly_rate, required_work, progress, deadline_weeks, remaining_weeks, required_skills, recommended_people, quality, technical_debt, client_satisfaction, policy, overtime, status, assigned_employee_ids |
| `DepartmentState` | id, type, name, leader_id, employee_ids, budget, utilization, quality_culture, kpis, relationship_scores, revenue, cost |
| `CustomerState` | id, name, sector, trust, payment_reliability, requirement_clarity, price_sensitivity, relationship_level, active_project_ids, account_owner_id |
| `ProductState` | id, type, phase, progress, quality, market_fit, users, monthly_revenue, retention, price, assigned_employee_ids |
| `CapitalState` | loans, investors, shareholder_expectation, governance_score, ir_reputation, subsidiaries, acquisition_targets |
| `PendingEvent` | event_id, target_type, target_id, triggered_week |
| `SaveGame` | schema_version, rng_seed, rng_state, company, employees, departments, customers, projects, offers, candidates, products, capital, pending_events, event_history |
| `TurnReport` | week, entries, cash_delta, status_changes, delivered_project_ids, game_over_reason |

### 4.3 不変条件

- 社員は最大 1 つの直接稼働先（案件、自社サービス、待機、研修、休暇）にだけ配置できる。部門所属と直接稼働先は別に保持する。
- 受注案件の着手金は受注時に一度だけ計上する。
- `cash`、案件の `remaining_weeks`、各率は週処理後に必ず下限・上限へ丸める。
- 完了・失敗・キャンセル案件には新規配置できない。
- オフィス上限を超えて採用できない。ただし、リモート施策・海外拠点・子会社は固有の上限を持つ。
- `total_profit = total_revenue - total_expense` を保存値ではなく算出値として扱う。

## 5. 数値仕様

金額の単位は円、表示のみ `¥1,200,000` 形式にする。内部計算は float を許容するが、金額を状態へ反映する時点で四捨五入して integer にする。

### 5.1 初期状態

| 項目 | 値 |
|---|---:|
| 現金 | 20,000,000 |
| 評判 / 顧客満足 / 社員満足 | 20 / 50 / 70 |
| 会社技術的負債 | 0 |
| 上限人数 | 15 |
| 初期社員 | エンジニア 6、営業 2、PM 2 |
| 初期案件候補 | 3 |
| 週 | 1 |

### 5.2 案件の週間解決

案件ごとに配置済みのエンジニアと PM を集計する。営業は進捗を増やさず、契約中案件の顧客満足補正だけを持つ。

```text
skill_fit = clamp(0.60 + required_skill に対する適合度 × 0.70, 0.60, 1.30)
fatigue_modifier = 1.00 - employee.fatigue / 200
team_modifier = clamp(0.70 + engineers / recommended_people × 0.30, 0.70, 1.15)
pm_modifier = 1.00 + min(pm.level × 0.03, 0.25)
policy_modifier = speed: 1.20 / balanced: 1.00 / quality: 0.85
overtime_modifier = none: 1.00 / moderate: 1.15 / death_march: 1.35

weekly_progress = Σ(level × 5 × skill_fit × fatigue_modifier)
                  × team_modifier × pm_modifier × policy_modifier × overtime_modifier
```

進捗は `0..required_work` に制限し、表示上は `progress / required_work * 100` を用いる。終了週に進捗が 100% 未満なら `AT_RISK` とし、以後毎週、顧客満足 -8・品質 -4・違約金の 15% を費用計上する。進捗 100% 到達時は `READY_TO_DELIVER` とし、週末に自動納品する。

### 5.3 品質・負債・疲労

| 要因 | 品質 | 案件負債 | 疲労 |
|---|---:|---:|---:|
| バランス | +2 | +1 | +3 |
| スピード優先 | -3 | +5 | +4 |
| 品質優先 | +5 | -3 | +2 |
| 残業なし | 0 | 0 | -8 |
| 適度な残業 | -1 | +1 | +10 |
| デスマーチ | -5 | +4 | +30 |

PM は案件負債増加を 30% 軽減する。疲労 70 超は進捗低下、85 超は週末イベント候補、100 は強制休暇（翌週の配置不可）とする。会社技術的負債は進行案件の負債平均を月末に 20% 反映し、品質優先・休暇・イベント効果で低下する。

### 5.4 納品と失敗

```text
delivery_score = quality - quality_requirement
                 + client_satisfaction / 10
                 - project_technical_debt / 8
                 - max(0, overdue_weeks) × 10
```

- `delivery_score >= 10`: 報酬 100%、評判 +実績価値、顧客満足 +5
- `0..9`: 報酬 90%、評判 +実績価値の半分
- `-14..-1`: 報酬 70%、評判 -実績価値、保守リスクを記録
- `<= -15`: 失敗。報酬 0、違約金支払い、評判 -実績価値×2

### 5.5 月末・退職

4 週ごとに給与・家賃 200,000・クラウド費（進行案件数 × 10,000）を支払う。`cash < 0` で月末を終えたら倒産とする。初期案件の着手金は契約総額の40%を基準とする。

```text
quit_chance = 0.01
            + max(0, fatigue - 60) / 400
            + max(0, 50 - satisfaction) / 250
            + trait_modifier
            - reputation / 1000
```

退職判定は満足度 60 未満の社員だけに行う。満足度 45 未満または疲労 80 超では、事前に「退職兆候」通知を出す。

## 6. ターン処理と状態遷移

週送りは、未処理のイベントがある間は実行できない。ボタン押下時に `TurnResolver.resolve_week()` が以下を順番に実行し、途中で選択イベントが発生した場合のみ停止する。

```text
開始イベント判定 → 案件進捗 → 品質/疲労/負債更新 → 納品/遅延判定
→ 週末イベント判定 → 週加算 → 月末処理（4週ごと） → 市場更新（4週ごと）
→ 年度処理（48週ごと） → ゲームオーバー/最終結果判定
```

イベントの選択結果は即時反映し、同一週の残り処理を再開する。週処理の各段階は `TurnReport.entries` に人間可読なログを追加する。

案件状態遷移は次に限定する。

```text
OFFERED → ACCEPTED → DEVELOPMENT → READY_TO_DELIVER → COMPLETED
                    └→ AT_RISK ────────────────────────→ FAILED
OFFERED → CANCELLED
```

受注時に `ACCEPTED`、少なくとも一人を配置して初めて `DEVELOPMENT` へ遷移する。2 週連続で無配置の受注案件は顧客満足を -10 する。

## 7. コンテンツデータ設計

### 7.1 JSON ルール

- すべてのデータに重複しない文字列 ID を付ける。
- 数値のバランスはデータ側に置き、計算式はコード側に置く。
- エフェクトはホワイトリスト化した `EffectType` のみ許可し、任意コード実行はしない。
- ロード時に ID 重複、必須キー、値域、参照先 ID を検証し、失敗時は起動を中断してエラーを表示する。

案件テンプレート例：

```json
{
  "id": "ec_regional_store",
  "name_key": "project.ec_regional_store",
  "category": "ec",
  "reward": 8000000,
  "upfront_ratio": 0.2,
  "required_work": 500,
  "deadline_weeks": 16,
  "recommended_people": 3,
  "required_skills": {"web": 60, "mobile": 0, "infrastructure": 30},
  "spec_stability": 55,
  "client_quality": 70,
  "quality_requirement": 60,
  "maintenance_burden": 40,
  "reputation_reward": 8,
  "penalty": 1500000,
  "min_company_level": 1,
  "tags": ["web", "ec"]
}
```

イベントは `conditions` と `choices` を持つ。条件は role、疲労、案件状態、負債、週数などの AND 条件、選択肢は `cash`、`progress`、`quality`、`fatigue`、`satisfaction`、`reputation`、`technical_debt`、`add_tag` の効果に限定する。

## 8. 市場・生成仕様

- 毎週の案件候補数は `2 + 営業人数 + floor(営業レベル合計 / 5) + floor(評判 / 40)`、最大 6 件。
- 受注済みでない候補は月末に破棄し、新規候補に置き換える。
- 案件テンプレートは会社レベルと評判をフィルタ後、カテゴリ偏りを避けて抽選する。
- 採用候補は月末に 3 人生成する。職種比はエンジニア 60%、営業 20%、PM 20%。
- レベル、給与、スキル、特性はテンプレート範囲内で生成し、同名・同 ID は発生させない。
- 会社レベルは年度末に、累計売上・評判・社員数・事業実績の閾値で最大 7 まで上がる。レベルにより職種、案件、事業、組織機能を順次解放する。

## 9. UI・操作仕様

常時表示するヘッダーは「週、現金、今月売上、次回固定費、評判、技術的負債、社員満足度、次の週へ」とする。数値の増減は矢印と色に加えて `+/-` を表示する。

| 画面 | 主な操作 |
|---|---|
| ダッシュボード | 要対応通知、進行案件、未配置社員、週送り、直近ログを確認 |
| 案件 | 候補の比較・受注・辞退、進行案件の方針設定、社員配置 |
| 社員 | 絞り込み、詳細確認、案件への配属/解除、休暇、教育 |
| 採用 | 候補の能力・コスト確認、採用 |
| 財務 | 月次収支と現金推移、固定費の内訳確認 |
| 自社サービス | 解放後に開発人員の配置、広告/機能追加/値上げを選択 |
| イベントモーダル | 本文、関係対象、選択肢、明示可能な影響を確認して決定 |

重要操作には以下を適用する。

- 受注、採用、解雇、週送りは確認ダイアログを出す。
- 配属変更は即時反映するが、変更後の想定進捗を表示する。
- 選択不能なボタンには理由をツールチップで示す。
- イベント選択、セーブ成功、納品、月末決算は通知ログに残す。

## 10. 自社プロダクト・SaaS

会社レベル 2 で「中小企業向け業務管理 SaaS」が解放される。社員を割り当てると案件には割り当てられない。

- 開発中：毎週、割当エンジニアの適合能力で進捗・品質を上げる。
- リリース：進捗 100、品質 55 以上でリリース可能。
- 運用中：月末売上 = `users × price`。市場適合度と品質でユーザー増減を判定する。
- 施策：広告投資（市場適合度・ユーザー増）、機能追加（進捗を再開、品質リスク）、値上げ（単価増、継続率減）、終了（以降収益なし）。

初回の自社サービスは「中小企業向け業務管理 SaaS」とする。会社成長後は新規プロダクト、ライセンス提供、子会社プロダクトを追加可能とし、共通の `ProductState` を利用する。月次売上 1,500,000 以上かつ継続収益比率 50% 以上を SaaS エンディング条件の基準値とする。

## 11. セーブ、ロード、移行

- 新規ゲーム開始時に RNG seed を生成して保存する。
- オートセーブはイベント選択後・週処理完了後・月末処理完了後に行う。
- 手動セーブは複数スロットに保存でき、スロット一覧には会社名、週、現金、会社レベル、更新日時を表示する。
- 書き込みは `slot_{n}.tmp` を完了させてから `slot_{n}.json` に置換し、破損を避ける。
- `schema_version` を必須とし、バージョン不一致時は移行関数を順番に適用する。移行不能なセーブは削除せず、読み込み不可の理由を表示する。

## 12. 画面遷移と終了条件

開始画面は「新規ゲーム」「続きから」「設定」。ゲーム中メニューは「保存」「タイトルへ戻る」。最終週（144 週）の年度処理後、または月末資金不足で結果画面へ遷移する。

エンディング判定は優先順を固定する。

1. 倒産
2. 自社 SaaS 成功
3. ブラック開発会社
4. 売上だけは立派な炎上 SIer
5. 優良少数精鋭企業
6. 標準エンディング（上記未達時）

結果には最終現金、累計売上、累計利益、利益率、最大社員数、納品数、炎上数、失敗数、退職数、平均満足度、技術的負債、SaaS 売上、総合スコアを表示する。共有はテキストをクリップボードへコピーするのみとする。

## 13. テストと受入条件

### 13.1 自動テスト

- 同一シード・同一コマンド列で `SaveGame` が一致する。
- 受注時の着手金が一度だけ入る。
- 一社員を二重配置できない。
- 月末の固定費、資金不足、退職判定が境界値で正しい。
- 納品スコアの各閾値で収益・評判が正しく更新される。
- セーブ→ロード後に状態と RNG 状態が等しい。
- JSON コンテンツが ID・必須値・値域の検証を通る。

### 13.2 手動受入テスト

1. 新規ゲームから案件を受注し、社員を配置して納品できる。
2. 残業方針により、進捗・疲労・品質が異なることを UI で確認できる。
3. 月末に給与等が引かれ、現金マイナスでゲームオーバーになる。
4. 1 プレイ中にイベントが少なくとも 3 回発生する。
5. 3 年到達時に条件に応じたエンディングと全結果値が表示される。
6. 保存・再起動・ロード後も同じ週から続行できる。

## 14. 実装順序と完了基準

| フェーズ | 実装 | 完了基準 |
|---|---|---|
| 0 | React/Vite基盤、型付きモデル、コンテンツ読込、乱数、セーブ骨格 | 拡張可能な新規ゲーム状態を生成・表示できる |
| 1 | 創業期：会社・社員・受託案件、受注、配置、週送り、納品、月末、倒産 | 創業期の受託経営が完結する |
| 2 | 人と案件：方針、品質、負債、疲労、退職、教育、顧客関係、イベント | 人材と顧客の長期的な判断が成立する |
| 3 | 事業拡張：保守、SES・派遣、外注、提案・入札、コンサル | 受託以外の安定収益・高単価・人材リスクが成立する |
| 4 | プロダクト：SaaS、ライセンス、広告、価格、カスタマーサクセス | 受託投資と継続収益のトレードオフが成立する |
| 5 | 組織：部署、役職、責任者、予算、KPI、部署間関係 | 50 人規模で部門単位の意思決定ができる |
| 6 | 大企業経営：子会社、M&A、資金調達、上場、株主、IR、ガバナンス | 企業価値と組織政治を含む経営が成立する |
| 7 | 全画面 UI、チュートリアル、セーブ/ロード、バランス調整 | 初見から大企業化まで一貫して遊べる |

## 15. リスクと判断記録

- 開発は段階的に行うが、データモデル・保存形式・UI 導線は完成版の事業と組織を最初から受け入れられるようにする。
- バランスは式の精密さより、案件カード上でリスクが読め、選択後の結果に納得できることを優先する。
- ランダムで理不尽な倒産にならないよう、初年度は重大な失敗イベントの出現率を半分にし、最初の退職判定は週 12 以降にする。
- 実装開始時点では仮アート（色・アイコン・文字）だけを使い、コアループ検証後に視覚演出を追加する。

## 16. 事業システム設計

すべての収益活動は `BusinessType` を持つ `ProjectState` または `ProductState` として記録する。これにより画面、会計、顧客、社員配置、イベントの基盤を共有しつつ、事業ごとの判断を追加する。

| 事業 | 収益の認識 | 主な判断 | 主なリスク |
|---|---|---|---|
| 請負開発 | 着手金＋検収時報酬 | 見積、体制、品質、納期 | 赤字、違約金、瑕疵 |
| 準委任・SES | 月額単価 × 稼働人数 | 単価、配属、待機、更新 | 待機コスト、引き抜き、商流 |
| 派遣 | 月額単価 × 稼働人数 | 契約・法務、派遣先、更新 | 契約制約、離職、顧客依存 |
| 保守・運用 | 月額契約＋追加対応 | SLA、人員、負債返済 | 障害、低採算化 |
| コンサル | マイルストーン報酬 | 提案、専門家配置、顧客関係 | 受注失敗、個人依存 |
| SaaS | 利用者数 × 単価 | 開発、機能、広告、価格、CS | 解約、成長停滞、投資回収 |
| ライセンス | 契約一時金＋更新料 | 知財、販売先、サポート | 更新失敗、競合 |

### 16.1 SES・派遣

SES・派遣案件は進捗バーを持たず、`monthly_rate`、契約残月数、顧客環境、商流、引き抜きリスク、更新意向を持つ。割当社員は毎週、疲労・満足度・スキル成長・顧客満足を更新し、月末に売上を計上する。

```text
monthly_ses_revenue = Σ(assigned_employee × negotiated_monthly_rate × utilization)
bench_cost = Σ(waiting_employee.salary)
renewal_score = customer_trust + employee_satisfaction / 2
                + skill_fit × 30 - fatigue / 3 - commercial_chain_penalty
```

待機社員は給与を発生させるが、研修・営業支援・自社プロダクトへ一時配置できる。契約更新、単価交渉、引き抜き、顧客先での炎上、商流改善を固有イベントにする。派遣案件は `legal_compliance` を必須 KPI とし、違反リスクを `Legal` 部門または法務人材で軽減する。

### 16.2 コンサル・提案・入札

コンサル案件は、受注前に `ProposalState` を経由する。提案では、営業・プリセールス・コンサルタントを割り当て、提案費用と準備期間を支払う。勝率は、顧客関係、評判、実績、提案チーム適合、価格、競合度で決定する。

```text
proposal_score = relationship × 0.30 + credentials × 0.25
               + team_fit × 0.25 + price_competitiveness × 0.10
               + presentation_quality × 0.10 + random(-10..10)
```

コンサル案件完了時は直接報酬に加え、同一顧客の上流・実装・保守案件の発生確率を上げる。これを `CustomerState.relationship_level` と `sales_pipeline` に記録する。

### 16.3 パートナー・外注

`PartnerState` は得意領域、単価、品質、信頼度、供給上限、地域、契約リスクを持つ。外注は短期の能力不足を補えるが、粗利・品質・顧客満足・情報漏洩リスクに影響する。外注先への直接配置ではなく、案件に `vendor_assignments` を追加し、工数・費用・品質補正として解決する。

## 17. 組織・人材管理設計

### 17.1 成長に応じた管理粒度

| 会社規模 | 主な管理単位 | UI の中心 |
|---|---|---|
| 1〜10 人 | 個人 | 社員カード・案件配置 |
| 11〜50 人 | 個人＋チーム | チーム、リーダー、稼働率 |
| 51〜200 人 | 部署 | 部署 KPI、予算、人員充足率 |
| 201 人以上 | 事業部・子会社 | 事業ポートフォリオ、資本配分、経営会議 |

個人データは全規模で保持する。ただし大規模では、通常画面で社員全員のカードを出さず、部署サマリーと例外通知を優先する。重要人物、退職兆候者、役職者、案件責任者だけは個人として常時追跡できる。

### 17.2 部署

部署は `DepartmentState` で管理し、責任者、所属者、予算、品質文化、KPI、部署関係、損益を持つ。部署は会社レベルに応じて解放される。各部署は月末に以下を解決する。

```text
department_productivity = leadership × staffing_ratio × morale_modifier
                         × tooling_modifier × cross_department_modifier
department_profit = attributed_revenue - payroll - vendor_cost - department_budget_spend
```

部署間関係は -100〜100。営業と開発、コンサルと実装、プロダクトとカスタマーサクセスなどの連携成果と摩擦イベントに影響する。責任者の能力と方針は生産性、育成、離職率、予算超過に影響する。

### 17.3 キャリア・雇用・育成

社員は職種に加え専門領域、役職、雇用形態を持つ。昇進は能力・影響範囲・給与・管理負荷を上げる。研修、メンター、勉強会、資格支援、採用広報は経験・定着・採用候補の質に作用する。雇用形態ごとの主要差分はデータで定義する。

| 形態 | 固定費 | 柔軟性 | 固有リスク |
|---|---:|---:|---|
| 正社員 | 高 | 低 | 退職、育成負債 |
| 契約・業務委託 | 中〜高 | 高 | 契約終了、知識流出 |
| フリーランス | 高 | 高 | 突然の離脱 |
| インターン | 低 | 中 | 育成工数、品質 |
| オフショア | 低 | 中 | 時差、伝達、品質 |
| 子会社社員 | 中 | 中 | 管理コスト、統治 |

## 18. 顧客・アカウント・会社戦略

顧客は案件の単なる発行元ではなく、継続的な取引関係として管理する。`CustomerState` の信頼、支払確実性、要求明確性、価格感度、業界、アカウント責任者、契約履歴が、新規案件、継続、紹介、トラブルに影響する。

会社方針は毎年度、または所定の会社レベル到達時に選ぶ。複数選択を可能とするが、相反する方針には維持コストまたはペナルティを設定する。

| 方針例 | 主な効果 | 代償 |
|---|---|---|
| 高品質受託 | 品質・評判・高単価案件 | 進捗と稼働率が下がる |
| SES 中心 | 安定売上・案件供給 | 待機・離職・商流リスク |
| コンサル中心 | 高単価・上流案件 | 個人依存、提案失敗費用 |
| SaaS 中心 | 継続収益・企業価値 | 投資回収の遅さ |
| AI／セキュリティ専門 | 専門案件・採用魅力 | 市場変動、育成コスト |
| ホワイト企業 | 満足度・定着・採用 | 短期生産性低下 |
| 高稼働・高収益 | 短期売上 | 疲労、負債、炎上 |

## 19. 資本・子会社・上場

会社レベル 4 以降では `CapitalState` を有効化する。融資、増資、買収、子会社設立、上場準備を選択可能にする。各資本施策は現金だけでなく、企業価値、株主期待、経営の自由度、ガバナンス負荷を更新する。

| 施策 | 即時効果 | 継続効果・リスク |
|---|---|---|
| 銀行融資 | 現金増 | 利息、返済、財務制約 |
| 増資 | 現金増・企業価値上昇 | 株主期待、希薄化イベント |
| M&A | 人員・顧客・技術を獲得 | のれん、統合摩擦、文化衝突 |
| 子会社設立 | 事業を分離し拡張 | 管理コスト、統治リスク |
| 上場 | 大型資金調達・知名度 | IR、四半期業績、ガバナンス |

上場後は四半期ごとに事業実績、成長率、利益率、ガバナンス、炎上・不祥事を元に株主期待を更新する。株価そのものを精密に扱わず、`valuation` と `shareholder_expectation` の差を経営圧力として表現する。期待を長期間下回ると、経営陣交代要求、買収提案、投資抑制などのイベントが発生する。

## 20. 会社レベルと解放設計

| レベル | 段階 | 解放要素 |
|---:|---|---|
| 1 | 零細受託会社 | 小規模請負、基本採用、個人配置 |
| 2 | 専門開発会社 | SaaS、保守、専門職、教育、顧客深耕 |
| 3 | 中小 IT 企業 | SES・派遣、提案、外注、チーム管理 |
| 4 | 中堅 SI 企業 | 部署、部門予算、コンサル、複数拠点、融資 |
| 5 | 総合 IT・コンサル企業 | 事業部、子会社、M&A、専門コンサル |
| 6 | 大手 IT 企業 | 大型・公共案件、海外・オフショア、経営企画 |
| 7 | 上場企業 | 上場、株主、IR、ガバナンス、企業価値経営 |

レベルアップは売上だけで許可しない。評判、利益、社員数、顧客多様性、事業実績、ガバナンスなど、段階に見合う複数の条件を要求する。これにより、無理な拡大が唯一の正解になることを防ぐ。

## 21. 完成版の受入条件

1. 創業時の請負開発から、少なくとも 3 種類の異なる事業へ成長できる。
2. SES の安定収益と、待機・離職・引き抜きリスクを同一プレイで体験できる。
3. コンサル案件が後続の実装・保守案件へ連鎖し、顧客関係の価値を確認できる。
4. 50 人以上の会社で、社員個別の作業を強制せず部署 KPI で経営できる。
5. 子会社・M&A・上場の選択が、資金だけでなく組織・評判・ガバナンスに影響する。
6. 少数精鋭、炎上 SIer、SES 中心、SaaS 成功、上場企業など、異なる戦略で異なる結果に到達できる。
7. いずれの規模でも、プレイヤーが「次にどの資源をどこへ配るか」を判断でき、その結果を UI と履歴から理解できる。
