# 世界地図帳

国旗から国名を当て、世界地図でその国の位置を探すクイズです。国連加盟国とオブザーバー国家の計195か国を収録しています。両方正解すると、国旗、現地の言語での挨拶、首都や主要都市を載せた地図を確認できます。スマートフォンとパソコンの両方で遊べ、正解した国は使用中のブラウザーに保存されます。

## ローカルで実行する

Node.js 22.12 以降で次のコマンドを実行します。

```sh
npm ci
npm run dev
```

本番用ファイルは `npm run build` で `dist/` に生成されます。

## Vercel にデプロイする

1. コードを GitHub リポジトリにプッシュします。
2. Vercel ダッシュボードで **Add New → Project** を選び、そのリポジトリをインポートします。
3. **Framework Preset** が **Vite** になっていることを確認し、**Deploy** を選びます。ビルドコマンドは `npm run build`、出力先は `dist`、ルートはリポジトリ直下です。

地図データと国旗はアプリに同梱されているため、環境変数や API キーの設定は不要です。[Vercel の Vite 向けドキュメント](https://vercel.com/docs/frameworks/frontend/vite)

Vercel にログイン済みの環境では、プロジェクトのルートで `npx vercel --prod` を実行して公開できます。[Vercel CLI のドキュメント](https://vercel.com/docs/cli/deploy)

## データの出典

[地図・国旗・都市データの出典とライセンス](DATA_SOURCES.md)
