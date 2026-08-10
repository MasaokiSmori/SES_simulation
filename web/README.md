# Dev Company — web

React 19 + TypeScript + Vite。ゲーム本体のフロントエンドです。
遊び方とルールは、リポジトリ直下の [play.md](../play.md) を参照してください。

## 開発

```bash
npm install
npm run dev        # 開発サーバ
npm run build      # 型チェック（tsc -b）＋ ビルド
npm run lint       # oxlint
```

## テスト

2種類あり、見ているものが違います。**両方通してから完了とみなします。**

```bash
npm test           # ドメインロジック＋描画のスモークテスト（vitest）
npm run test:e2e   # レイアウトと操作の回帰テスト（Playwright / 実ブラウザ）
npm run test:all   # 両方
```

### なぜ Playwright が要るのか

`vitest` 側は `renderToStaticMarkup` でマークアップを検査しているだけで、
**CSS を読まず、レイアウト計算もしません**。そのため次のような不具合は原理的に検出できません。

- `position: sticky` が別プロパティの副作用で無効化される
- flex の方向が崩れてカードが縦積みになる
- 横スクロールがセクション内に閉じず、ページ全体が横に伸びる
- 帯が縦に積み上がって1画面に収まらなくなる

これらは実際に何度も壊した箇所です。`e2e/` の各テストは、そのとき壊した内容と1対1で対応しています。

### 初回のみ：ブラウザの取得

```bash
npx playwright install chromium
```

`sudo` を付けないでください。付けると `/root/.cache/ms-playwright`（他ユーザーから読めない）に入り、
テスト実行時にブラウザが見つかりません。OS の共有ライブラリが不足している場合のみ、
`sudo npx playwright install-deps chromium` を別途実行します。

## 型の厳格さ

`tsconfig.*.json` は `strict` に加えて `exactOptionalPropertyTypes` と `noImplicitOverride` を有効にしています。

`noUncheckedIndexedAccess` は**意図的に無効**です。有効にすると 200 件のエラーが出ますが、
実コード側の約30件はすべて直前の空配列チェックや `isFiniteNumber` ループで守られており、
TypeScript がその絞り込みを追えないだけでした。非 null アサーションを200個足しても、
防げるバグはありません。
