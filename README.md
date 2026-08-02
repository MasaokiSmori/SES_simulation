# Dev Company

ソフトウェア会社を創業し、受託開発、SES、コンサル、自社プロダクトを通じて成長させる経営シミュレーションゲームです。

主実装は React + TypeScript + Vite によるローカル完結Webアプリです。Godot版は初期試作として残していますが、以後の機能開発は `web/` を対象にします。

## 現在のWeb実装

- React + TypeScript + Vite基盤
- 会社・社員・案件の型付き状態
- 初期社員10人（エンジニア6人、営業2人、PM2人）、雇用上限15人
- 退職処理、次回固定費の表示、初期資金2,000万円・着手金40%の低難度バランス
- 営業人数・レベルに応じた案件数・報酬・着手金の交渉、受注、社員配置
- 採用候補の比較と採用、月末の採用市場更新
- 週送り、進捗・品質・疲労・納品
- 月末固定費と資金不足による倒産
- 操作ガイドとレスポンシブなダッシュボードUI

## 開発起動

```bash
cd /home/masaokimori/games_dir/SES_simulation/web
npm run dev
```

表示されたURLをブラウザで開きます。確認用ビルドは以下です。

```bash
npm run build
npm run lint
```

## Docker

DockerはCI・本番ビルド・プレビュー用です。詳細は [docs/docker.md](docs/docker.md) を参照してください。
