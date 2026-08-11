import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { acceptProject, advanceWeek, assignEmployee, assignRefactoring, borrowMoney, createInitialState, goPublic, promoteEmployee, type GameState } from './game'

/** 上場条件を満たした Lv5 の会社 */
const listableState = (): GameState => {
  const base = createInitialState(1)
  return {
    ...base, week: 100, companyLevel: 5, reputation: 82, technicalDebt: 22,
    totalRevenue: 2_400_000_000, totalExpense: 1_700_000_000, cash: 300_000_000,
    employees: Array.from({ length: 60 }, (_, index) => ({ ...base.employees[0], id: `e${index}`, satisfaction: 84 })),
    results: { ...base.results, delivered: 70, failed: 3, peakEmployees: 62 },
  }
}

/** 案件を1件受注した状態。進行中案件カードの描画を見るために使う */
const startedProject = (): GameState => {
  const initial = createInitialState(1)
  return acceptProject(initial, initial.offers[0].id)
}
import App from './App'

/**
 * 画面が実際に描画できることを確かめるスモークテスト。
 * 型チェックとビルドでは React の描画時エラー（undefined 参照、不正な要素など）を検出できないため、
 * 主要な導線がマークアップとして出ていることまでを確認する。
 */
describe('タイトル画面', () => {
  const markup = renderToStaticMarkup(<App />)

  it('起動時はタイトルが出て、盤面は出ない', () => {
    expect(markup).toContain('title-screen')
    expect(markup).toContain('Dev Company')
    expect(markup).toContain('新規ゲーム')
    expect(markup).toContain('遊び方')
    expect(markup).not.toContain('game-grid')
  })

  it('オートセーブが無ければ「続きから」は押せない', () => {
    expect(markup).toContain('続きから')
    expect(markup).toMatch(/続きから[\s\S]{0,40}?<\/button>/)
  })
})

describe('画面の描画', () => {
  // タイトルを飛ばして盤面を描く
  const markup = renderToStaticMarkup(<App initialGame={createInitialState(1)} />)

  it('例外なく描画できる', () => {
    expect(markup.length).toBeGreaterThan(1000)
  })

  it('週送りボタンがステータス行と同じ上部バーにある', () => {
    const turnBar = markup.match(/<div class="turn-bar">[\s\S]*?<\/div><\/div>/)?.[0] ?? ''

    expect(turnBar).toContain('stat-grid')
    expect(turnBar).toContain('advance-button')
    expect(turnBar).toContain('次の週へ')
    // ログパネル側には残っていない
    expect(markup.indexOf('advance-button')).toBeLessThan(markup.indexOf('経営ログ'))
    expect(markup.match(/advance-button/g)).toHaveLength(1)
  })

  it('主要セクションがすべて描画される', () => {
    for (const heading of ['案件候補', '進行中案件', '社員', '採用候補', '経営ログ']) {
      expect(markup).toContain(heading)
    }
  })

  it('会社レベルと席数・引っ越しが上部バーに統合されている', () => {
    // 上部バーは turn-hint の直前まで
    const turnBar = markup.slice(markup.indexOf('class="turn-bar"'), markup.indexOf('class="turn-hint"'))

    expect(turnBar).toContain('零細受託会社')
    expect(turnBar).toContain('席 10/15')
    expect(turnBar).toContain('引っ越し')
    expect(turnBar).toContain('次の週へ')
    // 独立したオフィス行は無い
    expect(markup).not.toContain('class="office"')
  })

  it('盤面では装飾ヘッダーを出さず、操作ボタンを上部バーへ寄せる', () => {
    // タイトルの大見出しに約90px使うと、帯が1画面に収まらない
    expect(markup).not.toContain('app-header')
    expect(markup).not.toContain('ENGINEERING COMPANY SIMULATION')

    const turnBar = markup.slice(markup.indexOf('class="turn-bar"'), markup.indexOf('class="game-grid"'))
    expect(turnBar).toContain('turn-foot')
    for (const action of ['遊び方', '新規ゲーム', '保存 / 再開']) {
      expect(turnBar).toContain(action)
    }
  })

  it('必要スキルは受注前だけカード表面に出す', () => {
    const playing = renderToStaticMarkup(<App initialGame={startedProject()} />)
    const ownedCard = playing.match(/<article class="project-card">(?:(?!<\/article>)[\s\S])*?受注済[\s\S]*?<\/article>/)?.[0] ?? ''

    expect(ownedCard).toContain('技術者を配置')
    // 受注後は配置の引き出しの中へ畳む（カード表面には出さない）
    expect(ownedCard).toContain('drawer-skills')
    expect(ownedCard).not.toMatch(/<p class="skills">必要スキル/)
    // 受注前のカードでは表面に残る
    expect(markup).toContain('<p class="skills">必要スキル')
  })

  it('次にやることが上部バーに出る', () => {
    expect(markup).toContain('turn-hint')
    expect(markup).toContain('次にやること')
    expect(markup).not.toContain('class="guide"')
  })

  it('経営ログは折りたたまれ、採用候補は独立した帯になる', () => {
    // ログは summary だけが常時表示される
    expect(markup).toContain('log-latest')
    // モーダルは廃止し、社員の隣の帯として常時見えるようにした
    expect(markup).not.toContain('hiring-modal')
    expect(markup).toContain('candidates-column')
    expect(markup).toContain('aria-label="採用候補（横スクロール）"')
    expect(markup).toContain('3人 ・ 席 10/15')
  })

  it('社員カードに経験値・研修・満足度が出る', () => {
    expect(markup).toContain('experience-track')
    expect(markup).toContain('training-buttons')
    expect(markup).toContain('満足')
    expect(markup).toContain('リーダー研修')
  })

  it('研修ボタンは職種に合うものだけが出る', () => {
    const engineerCard = markup.match(/<article class="employee-card[^"]*">(?:(?!<\/article>)[\s\S])*?佐藤 拓也[\s\S]*?<\/article>/)?.[0] ?? ''
    const salesCard = markup.match(/<article class="employee-card[^"]*">(?:(?!<\/article>)[\s\S])*?高橋 玲奈[\s\S]*?<\/article>/)?.[0] ?? ''

    // エンジニアはスキル研修、営業は商談研修。互いの研修は出ない
    expect(engineerCard).toContain('Web研修')
    expect(engineerCard).not.toContain('商談研修')
    expect(salesCard).toContain('商談研修')
    expect(salesCard).not.toContain('Web研修')

    // スキルが成果に使われない職種では、スキル行そのものを出さない
    expect(engineerCard).toContain('class="skills"')
    expect(salesCard).not.toContain('class="skills"')
  })

  it('解雇ボタンに退職金が明示される', () => {
    expect(markup).toContain('解雇（退職金')
    expect(markup).toContain('退職金 ¥840,000')
  })

  it('配置できる待機中の社員だけ枠を変え、文字でも待機と分かる', () => {
    // 初期状態はエンジニア6・PM2が待機、営業2は案件へ配置できないので対象外
    expect(markup.match(/class="employee-card idle"/g)).toHaveLength(8)
    expect(markup.match(/class="idle-badge">待機中/g)).toHaveLength(8)
    // 営業は案件へ配置できないため、枠も「待機中」表記も対象外
    const salesCard = markup.match(/<article class="employee-card[^"]*">(?:(?!<\/article>)[\s\S])*?高橋 玲奈[\s\S]*?<\/article>/)?.[0] ?? ''
    // ツールチップの説明文にも「待機中」の語が入るため、表示要素そのものを見る
    expect(salesCard).not.toMatch(/>待機中</)
    expect(salesCard).not.toContain('idle-badge')
    expect(salesCard).toContain('営業活動中')
  })

  it('営業の状態は営業活動が続いているかで切り替わる', () => {
    // 第1週は猶予期間内なので稼働扱い
    expect(markup).toContain('active-badge')
    expect(markup).not.toContain('stale-badge')

    // 営業活動をしないまま猶予（3週）を過ぎると、途切れたことを警告する
    let state = createInitialState(1)
    for (let i = 0; i < 4; i += 1) state = advanceWeek(state)
    const stale = renderToStaticMarkup(<App initialGame={state} />)

    expect(stale).toContain('stale-badge')
    expect(stale).toContain('商談が途切れています')
  })

  it('案件へ配置した社員は待機の強調が外れる', () => {
    const initial = createInitialState(1)
    const started = acceptProject(initial, initial.offers[0].id)
    const assigned = assignEmployee(started, started.projects[0].id, 'emp-001')
    const playing = renderToStaticMarkup(<App initialGame={assigned} />)

    expect(playing.match(/class="employee-card idle"/g)).toHaveLength(7)
    expect(playing).toContain('assignment-badge')
  })

  it('待機中の社員には参画表示も配置解除ボタンも出ない', () => {
    // 初期状態は全員待機中
    expect(markup).not.toContain('assignment-badge')
    expect(markup).not.toContain('unassign-button')
    expect(markup).toContain('待機中')
  })

  it('案件候補には受注ボタンが並び、営業活動は見出しの左に出る', () => {
    expect(markup).toContain('受注する（着手金')
    // 見出しと営業活動が同じ左側グループに入り、営業人数はその右に出る
    // 見出しと営業活動が左側グループ、件数・営業陣容・送りボタンが右側グループ
    expect(markup).toMatch(
      /<div class="section-actions"><h2>案件候補<\/h2><button[^>]*>営業活動<\/button><\/div><div class="section-actions">/,
    )
  })

  it('進行中案件の方針は既定で畳まれ、現在値だけ要約に出る', () => {
    const playing = renderToStaticMarkup(<App initialGame={startedProject()} />)

    expect(playing).toContain('policy-drawer')
    // 要約には現在の方針（標準 / なし）が出る
    expect(playing).toMatch(/policy-drawer[\s\S]*?標準[\s\S]*?なし/)
  })

  it('研修ボタンに今回の伸び幅が出る', () => {
    // 鈴木 健は Web 35。Web研修で 47 まで伸びることをボタン上で示す
    expect(markup).toContain('35→47')
    expect(markup).toContain('経験+120')
  })

  it('イベント未発生時はイベントモーダルを出さない', () => {
    expect(markup).not.toContain('event-modal')
    expect(markup).not.toContain('対応を選ぶまで週を進められません')
  })

  it('横スクロール帯はキーボード操作と送りボタンを備える', () => {
    expect(markup).toContain('aria-label="案件候補（横スクロール）"')
    expect(markup).toContain('aria-label="進行中案件（横スクロール）"')
    expect(markup).toContain('aria-label="社員（横スクロール）"')
    expect(markup).toContain('aria-label="採用候補（横スクロール）"')
    expect(markup.match(/class="scroll-nav"/g)).toHaveLength(4)
    expect(markup).toContain('aria-label="右へスクロール"')
    // 件数を見出しに出して、画面外に続きがあると分かるようにする
    expect(markup).toContain('5件 ・ 営業 2人')
  })

  it('上部バーに「次にやること」が含まれる（スクロールしても消えない）', () => {
    const turnBar = markup.slice(markup.indexOf('class="turn-bar"'), markup.indexOf('class="game-grid"'))

    expect(turnBar).toContain('turn-hint')
    expect(turnBar).toContain('次にやること')
  })

  it('各セクションが横スクロールの帯として並ぶ', () => {
    // 縦積みの5カラムではなく、行として並ぶ
    expect(markup.match(/class="card-list"/g)?.length).toBeGreaterThanOrEqual(2)
    expect(markup).toContain('employee-list')
    // 件数が増えても縦に伸びないよう、ボタンの束は引き出しに畳む
    expect(markup).toContain('card-drawer')
    expect(markup).toContain('育成')
  })

  it('進捗・経験値バーが progressbar として読める', () => {
    // 進捗バーは受注後のカードにしか無いため、進行中の盤面で確かめる
    const playing = renderToStaticMarkup(<App initialGame={startedProject()} />)

    expect(playing).toMatch(/class="progress-track" role="progressbar"[^>]*aria-valuemax="100"/)
    expect(markup).toMatch(/class="experience-track" role="progressbar"/)
    // role の無い div への aria-label は残さない
    expect(markup).not.toContain('class="cash-chart" aria-label')
  })

  it('引っ越しの未達条件がツールチップ以外にも出る', () => {
    // disabled ボタンの title は Chrome/Safari で表示されないため、本文にも出す
    expect(markup).toContain('office-blockers')
    expect(markup).toMatch(/未達：社員 10\/12人/)
  })

  it('残債があるときだけ上部バーに残債を出す', () => {
    expect(markup).not.toContain('debt-badge')

    const base = createInitialState(1)
    const borrowed = borrowMoney({ ...base, companyLevel: 2 }, 3_000_000)
    const withDebt = renderToStaticMarkup(<App initialGame={borrowed} />)

    expect(withDebt).toContain('debt-badge')
    expect(withDebt).toContain('残債 ¥3,000,000')
    // 返済予定額をツールチップに出す
    expect(withDebt).toContain('次の月末に')
  })

  it('融資ボタンは上部バーにあり、既定では閉じている', () => {
    const turnBar = markup.slice(markup.indexOf('class="turn-bar"'), markup.indexOf('class="game-grid"'))

    expect(turnBar).toContain('融資')
    expect(markup).not.toContain('loan-modal')
  })

  it('入金待ちがあるときだけ上部バーに出す', () => {
    expect(markup).not.toContain('receivable-badge')

    const waiting = renderToStaticMarkup(<App initialGame={{
      ...createInitialState(1),
      receivables: [{ dueWeek: 24, amount: 1_800_000, label: '入金の遅延' }],
    }} />)

    expect(waiting).toContain('receivable-badge')
    expect(waiting).toContain('入金待ち ¥1,800,000')
    expect(waiting).toContain('第24週')
  })

  it('専門職の研修ボタンが上限115で表示される', () => {
    // 上限を100で決め打ちすると「111→100」と、下がるように見えてしまう
    const base = createInitialState(1)
    const ready = {
      ...base,
      employees: base.employees.map((employee) => employee.id === 'emp-001'
        ? { ...employee, level: 4, skills: { ...employee.skills, web: 96 } }
        : employee),
    }
    const promoted = promoteEmployee(ready, 'emp-001', 'web')
    const specialist = renderToStaticMarkup(<App initialGame={promoted} />)

    // 昇格で 96 + 15 = 111。Web研修（+12）は上限115で頭打ち
    expect(specialist).toContain('111→115')
    expect(specialist).not.toContain('111→100')
  })

  it('未上場では株価を出さず、上場ボタンだけが出る', () => {
    expect(markup).not.toContain('stat-grid listed')
    expect(markup).not.toContain('株価 / 公開価格比')
    const turnBar = markup.slice(markup.indexOf('class="turn-bar"'), markup.indexOf('class="game-grid"'))
    expect(turnBar).toContain('上場')
    expect(markup).not.toContain('ipo-modal')
  })

  it('上場すると株価がステータス行に加わる', () => {
    const listed = goPublic(listableState())
    const shown = renderToStaticMarkup(<App initialGame={listed} />)

    // 行を増やさず、既存のステータス行の7列目として出す
    expect(shown).toContain('stat-grid listed')
    expect(shown).toContain('株価 / 公開価格比')
    expect(shown).toContain('1.00倍')
    // ボタンの表記が「上場」から「株価」に変わる
    const turnBar = shown.slice(shown.indexOf('class="turn-bar"'), shown.indexOf('class="game-grid"'))
    expect(turnBar).toContain('株価')
  })

  it('社内改善へ回せるボタンが引き出しの中にある', () => {
    // 既定の高さを増やさないよう、割り当ては引き出しの中に置く
    expect(markup).toContain('refactor-button')
    expect(markup).toContain('社内改善へ')
    // 待機中は改善中の表示も解除ボタンも出ない
    expect(markup).not.toContain('refactor-badge')
  })

  it('社内改善中は状態と解除が出て、負債の収支が上部バーに出る', () => {
    const state = assignRefactoring(createInitialState(1), 'emp-001')
    const shown = renderToStaticMarkup(<App initialGame={state} />)

    expect(shown).toContain('refactor-badge')
    expect(shown).toContain('社内改善中')
    // 何人回せばよいか判断できるよう、流入と改善の差引を出す
    expect(shown).toContain('debt-rate')
    expect(shown).toContain('▼2.7')
    // 値の中の span が改行されないようにしてある
    expect(shown).toContain('stat-pair')
  })

  it('営業には社内改善のボタンを出さない', () => {
    const salesCard = markup.match(/<article class="employee-card[^"]*">(?:(?!<\/article>)[\s\S])*?高橋 玲奈[\s\S]*?<\/article>/)?.[0] ?? ''

    expect(salesCard).not.toContain('社内改善へ')
  })

  it('継続中はリザルト画面を出さない', () => {
    expect(markup).not.toContain('class="result')
    expect(markup).not.toContain('総合スコア')
  })

  it('案件候補には報酬・納期・必要スキルと受注ボタンが出る', () => {
    // 方針セレクタは受注済み案件にのみ表示されるため、初期画面では出ない
    expect(markup).toContain('受注する（着手金')
    expect(markup).toContain('必要スキル：Web')
    expect(markup).toContain('推奨 1人')
    expect(markup).not.toContain('開発方針')
  })
})
