# ZZZ / Personal Archive

ゼンレスゾーンゼロ（ZZZ）の非公式・日本語攻略 Wiki と育成管理ツール。PC と iPhone から同じ URL で閲覧し、ログインすると個人の育成進捗・日課・週課を同期できる。

- 公開サイト: https://chillitsuki.github.io/zzz-wiki/
- リポジトリ: https://github.com/chillitsuki/zzz-wiki
- 引き継ぎ時点: **v2.10 / 2026-12-14**（アプリ基準コミット `a510d98cab1a2985103b6da2f7b4cc17b19d8d22`）

## 開発を再開する（Codex）
このリポジトリをローカルに clone するか、対応する Codex のクラウド環境で開き、AGENTS.md と関連資料を読む。既存サイトを新規作成する必要はない。

```sh
git clone https://github.com/chillitsuki/zzz-wiki.git
cd zzz-wiki
python -m http.server 8000
```

ブラウザで http://localhost:8000/ を開く。ビルド手順・npm インストールは現行構成では不要。Python がない場合は任意の静的 HTTP サーバーを使う。認証・同期の本番データを使ったテストは明示的な承認の下で行う。

## 現行機能
- [交換コード](https://chillitsuki.github.io/zzz-wiki/#codes) で Asia・全地域共通の報酬、出典と期限を確認。コピーまたは公式サイトで手動交換し、「交換済み」にチェックする。ログイン中は端末間で同期し、ゲストの記録は端末内に保存する。
- [育成](https://chillitsuki.github.io/zzz-wiki/#agents) でキャラを選び、育成ガイド・戦闘ガイド・育成チェックを切り替える。全体検索で折りたたんだ記事の中も検索できる。
- [チーム](https://chillitsuki.github.io/zzz-wiki/#team) でサンブリンガー軸2編成、猫又・シーザー軸3編成の手順と条件を確認。メンバーから育成ガイド、下のボタンから戦闘ガイドに移動。
- 日課・週課、9人の育成チェック。従来の4人に猫又・シーザー・ルーシー・リナ・ニコを追加。旧形式の進捗も復元可能。ディスク厳選の専用判定は従来の4人が対象。
- 6種類のディスク（複数用途）、適正キャラ、周回先、評価・厳選判定。
- [計算機](https://chillitsuki.github.io/zzz-wiki/#calc) に会心率・防御力バフと限定S級の凸計画を収録。現在と目標のM、独占チャンネルの天井進捗、手持ちを入力すると、余波交換後の必要ポリクローム総量と、手持ちを引いた追加分を試算する。平均・50%・75%・90%・95%の目安を段階別に確認でき、再計算せずに到達率表示へ切り替えられる。詳細設定ではS級9名から6名、A級13名から2名を選ぶ（Ver.3.4）。S級・A級の表示を切り替え、チェック済みのカードを押して解除してから、別の候補を選ぶ。カード下部で所持状況を変更できる。各キャラの凸数は選び直しても維持される。固定シードの推定で、入力・結果は保存しない。
- 日中対照用語辞典、コンテンツガイド。
- PC 一覧表示・モバイルタブ、ゲーム画面由来の切り抜き画像。
- Supabase 認証・同期、JSON バックアップ。閲覧自体はログイン不要。

## 構成
- [data/redeem-codes.json](data/redeem-codes.json) と [日次更新手順](docs/redeem-codes.md)。ローカルでも HTTP 経由で開く。検証は `node tests/codes.cjs`。
- `index.html`: UI / CSS / JavaScript / 攻略データ / 埋め込み画像
- `icon.svg`: オリジナル favicon
- [AGENTS.md](AGENTS.md): 開発ルール
- [docs/architecture.md](docs/architecture.md): アーキテクチャ、同期とデータ互換性
- [CHANGELOG.md](CHANGELOG.md): 変更履歴
- [ROADMAP.md](ROADMAP.md): 次の改善候補

GitHub Pages は main ブランチの root を公開する設定。変更が本番に反映されたかは Actions とサイトの表示で確認する。

## 注意
公開 Wiki は非公式ファン資料。攻略数値の一部は過去の整理に基づく暫定値で、厳選判定は厳密な DPS シミュレーターではない。PDF 原本の完全移行は未完了。個人データ・認証秘密は公開リポジトリに保存しない。
