# DockerによるReact版の検証・プレビュー

Dockerは、React + TypeScriptアプリを再現可能なNode.js環境でlint・本番ビルドするために使用する。ゲームの開発操作はブラウザ上で行う。

## 検証イメージのビルド

プロジェクトルートで実行する。

```bash
docker build --target build --tag dev-company-web:build .
```

Dockerfileは依存関係を `npm ci` で固定し、続けて `npm run lint` と `npm run build` を実行する。ビルドが成功すれば、TypeScriptの型検査、lint、本番用Webアセットの生成が確認できる。

## ローカルプレビュー

プレビュー用コンテナを起動する。

```bash
docker build --target preview --tag dev-company-web:preview .
docker run --rm --publish 8080:80 dev-company-web:preview
```

ブラウザで `http://localhost:8080` を開く。

Docker Composeプラグインを導入している場合は、以下でも実行できる。

```bash
docker compose up --build preview
```

## 日常開発

日常の開発ではコンテナを使わず、Viteの開発サーバーを使う。

```bash
cd web
npm run dev
```

表示されたURLをブラウザで開く。DockerはCIと本番ビルド確認、Viteはホットリロードを使う日常実装、という役割分担にする。
