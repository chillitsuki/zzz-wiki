# アーキテクチャ — v2.20

## 配信と構成
GitHub Pages の main/root にある静的 HTML。ビルド工程なし。UI、CSS、JS、攻略データ、画像の大半が index.html 内にある。favicon は icon.svg。サーバー側の個人データ保存には Supabase を使用。

- DOM: tasks / agents / team / disks / judge / calc / terms / content / codes / updates
- `agentGuides` の各項目に育成素材と `combat` を持つ。戦闘ガイドは短い手順、`combatLabels` と同順の5項目（要約・見出し付きの補足）、出典から描画する。チームの画像は育成、戦闘ガイドのリンクは戦闘を選択する。
- `agentViews` はPC・モバイル共通。左右キーと Home / End でタブを選択。全体検索は一致したタブに下線を付け、該当の詳細を展開する。検索解除で以前のキャラ・タブ・開閉状態を復元する。チェック欄のDOMを切替時に作り直さず、選択状態は同期やバックアップの対象にしない。
- `node tests/guides.cjs` で構文、ガイドの構造とチームからのリンクをオフライン確認できる。
- teamGuides に編成ごとのタイトル・確認日・メンバー（agentGuides の ID と役割を編成順に3件）・手順・出典を追加すると teamCard が描画する。各手順は見出し、短いフロー、見出し付きの補足の配列。公開用の固定データのみを使い、個人プロフィール・保存・同期とは独立。検索時は一致した詳細を展開し、検索解除で元の開閉状態に戻す。
- lists: チェック項目配列（インデックスが保存データと対応）
- sets: 6セット・9用途の厳選データ。独自評価の重みを持つ。
- suitable、stats、discThumbs、gameDiscArt: キャラ適性・属性・ディスク画像等。
- terms: 分類、語句、読み、中国語、説明の辞典データ。
- thumbs: エージェント等の埋め込み WebP。最新ディスク画像は gameDiscArt。
- PC と幅760px以下のタブ切り替え UI を持つ。画像はスクリーンショット由来の切り出しで公式配布の原本ではない。

## 認証と権限
Supabase JS v2 を jsDelivr から動的 import。メール＋パスワードの signInWithPassword、persistSession / autoRefreshToken、storageKey = zzz-wiki-auth。新規登録 UI なし。閲覧は匿名でも可能だがクラウド進捗はログイン時のみ。

Supabase ダッシュボードでテーブル作成・RLS 有効（rowsecurity=true）・本人限定の4ポリシーを確認済み。匿名ログイン OFF はユーザーが確認。新規登録 OFF、Email provider 有効、Site URL / Redirect URL は公開 Wiki を設定。アプリ内の公開用キーは秘密鍵とは異なる。ユーザー情報や秘密は docs に記録しない。

## DB 契約
`public.wiki_progress`:
- user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE
- progress_key TEXT NOT NULL
- progress_data JSONB NOT NULL DEFAULT '{}'::jsonb
- updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
- PRIMARY KEY (user_id, progress_key)

RLS: authenticated の SELECT / INSERT / UPDATE / DELETE を auth.uid() = user_id に限定。INSERT と UPDATE は WITH CHECK も必要。anon の権限は取り消す。既存 DB の変更は慎重に行い、RLS を弱めない。

保存形式: `{"checks":[true,false,...]}`。旧形式の配列も読める。チェック配列の長さは各 lists に従う。

## ローカルストレージとキー
| id | key | 項目数 |
| --- | --- | --- |
| sun | zzz-v2-sun | 10 |
| robin | zzz-v2-robin | 10 |
| qingyi | zzz-v2-qingyi | 11 |
| koleda | zzz-v2-koleda | 13 |
| nekomata | zzz-v2-nekomata | 10 |
| caesar | zzz-v2-caesar | 8 |
| lucy | zzz-v2-lucy | 8 |
| rina | zzz-v2-rina | 8 |
| nicole | zzz-v2-nicole | 8 |
| daily | zzz-v2-dailyYYYY-MM-DD | 5 |
| weekly | zzz-v2-weeklyYYYY-MM-DD | 6 |

既存キーの改名や配列順の変更は不可（移行を設計した場合を除く）。period(false) は UTC 時刻+4時間の日付、すなわち JST 05:00 境界。period(true) はその週の月曜日。端末時計に依存する。tasks() は30秒おきの日付変化判定でも再描画する。

v2.16 から猫又軸の5人は `nekoAgents` に育成・戦闘ガイドと checks をまとめ、初期描画前に `lists` と `agentGuides` に加える。既存のキャラID・チェック順は不変。チームの共通手順は `nekoTeam` で各カードに組み込み、支援役ごとの差分を渡す。新しい5人のマークはインライン SVG。厳選の対象は引き続き `judgeAgents` から決める。

## 現行同期
1. チェック操作で localStorage に保存し、cloudChange がログイン中の変更をインデックス単位でキューへ記録。
2. キューは zzz-cloud-pending-<user id> に保存（値・時刻）。
3. sync() は対象キーの行を取得し、リモートの checks を基準に保留変更を反映。新規行ならローカル値を初期値にする。
4. 必要なら upsert、確認済みキューのみ除去、ローカルへ反映して再描画。
5. 20秒間隔（表示中）、focus / online / visibilitychange、手動同期・チェック変更で同期。
6. 初回ログイン時は既存クラウド行を優先。JSON バックアップで手動移行も可能。バックアップ形式は format=zzz-archive-progress, version=1, data=キーと配列の辞書。

## ディスク厳選とプロフィール（v2.12）

- `judgeAgents` は運用別の独自の重み、推奨セット、部位別のメイン候補を持つ。`judgeSets` がキャラ別の8セットと汎用の既存6セット・9用途を対応付ける。育成ガイドからの移動は判定するキャラを変更し、ディスク入力を維持する。
- 初期3サブの最初の1回は属性追加。4サブの強化合計はレベルを3で割った整数部から追加回数を引いた値。S級の現在レベルで試算し、未強化分は加点しない。メイン・セット適性はサブの点数と別に判定。
- 交換部位を外した値を起点に候補のメインとサブを加える。比較用の現装備値は差分にだけ使う。サンブリンガーの表示値への変換反映は未確認のため切替式。セットの増減・音動機・他のバフは自動加算しない。STRの支援数値は参考表示のみ。
- ゲストと各ユーザーの端末保存を分離。端末キーは `zzz-profile-v1-<キャラID>:<ユーザーIDまたはguest>`。保存操作でキャラ単位に記録し、ゲストの記録は自動送信しない。部位別の値は base1〜6、old1〜6、cd1〜6。未入力と0を区別する。
- ログイン時は既存 wiki_progress の `zzz-profile-v1-<キャラID>` に `{version:1,profile:{…}}` を保存。新規テーブル・権限変更なし。変更なしで行を作らない。端末の保留識別子が送信時と一致する場合のみ保留を解除する。異なる端末で同じキャラを同時保存すると後の書き込みが優先される。
- `syncKeys()` はガイドのIDと当日・当週の計11キー。従来の6キーとバックアップ形式を維持し、復元時は存在するキーだけを反映。プロフィールは進捗JSONの対象外。判定テストはリポジトリ直下で `node tests/judge.cjs`。
- 照合資料（2026-12-14） [ディスク数値](https://wikiwiki.jp/zenless/ドライバディスク)・[サンブリンガー](https://gamewith.jp/zenless/560579)・[ロビンの特殊スキル](https://wikiwiki.jp/zenless/ロビン)・[紅き翼](https://gamewith.jp/zenless/590095)・[クレタの覚醒](https://zzz.gachabase.net/agents/1101/koleda/release/3.2.0/18761130?lang=ja)・[支援の段階](https://pity.gg/zenless-zone-zero/characters/koleda-belobog/guide)。

## 交換コード（v2.15）

- [公開一覧と日次更新](redeem-codes.md) は独立した JSON。起動・再読込・オンライン復帰時に取得。検証に成功した一覧だけを `zzz-code-catalog-v1` に保存する。取得失敗時は前回分を明示して維持する。ページ本体のオフライン起動は保証しない。
- 個人の交換記録は `zzz-code-claims-v1:<uid>`、ゲストは末尾が `guest`。コードIDごとに claimed と送信保留中のみ pending を持つ。ログイン・ログアウト時に記録を切り替え、ゲスト分の自動移行はしない。進捗 JSON の対象外。
- 同期は既存処理の末尾で wiki_progress をユーザーと `zzz-code-v1-<id>` で取得（最大50件ずつ）。変更した行だけを `{"version":1,"claimed":true}` または false の形で upsert。解除も同期する。認証セッションの世代と操作トークンを確認して保留を解除する。保留中のログアウトは抑止し、復帰後に再送する。同一IDの競合は最後に書き込まれた値が残る。DB・RLS の変更なし。

## 独占チャンネルの凸計画（v2.20）

- `signalModel()` は独立した単発シミュレーション。画面側の `setupSignalPlan()` が描画フレームごとに分割して30,000試行を実行する。設定変更・中止で実行予約と結果を破棄。名前、所持数、通貨はメモリ内だけで扱い、ストレージや同期には渡さない。リンクは対象名だけを設定する。
- Ver.3.4のゲーム内候補と公式のカスタム変調告知に基づく。候補は `standard`、`limited`、`rankA` に安定ID・表示名・別名で定義する。追加時はゲーム内の指定範囲、排出ルールと出典を確認し、候補テストと表示も更新する。初期選択は入力例。対象名が一致したS級は指定から外し、補充を促す。
- 各IDに1つの所持欄を割り当て、選択を外しても値を保持。`pool()` は人数・重複・対象との一致を検査し、一覧の定義順で指定S級、PUのA級、残りのA級を1度ずつ渡す。未指定のS級は含めない。選択変更時に両モードの結果と実行予約を破棄する。
- v2.20の候補カードは選択ボタンと所持欄を分け、S級・A級をボタンまたは左右キー、Home / End で切り替える。一覧の表示切替はパネルの表示状態だけを変更する。詳細設定を閉じても両方の指定名と人数を表示し、抽選モデルと入力データはそのまま利用する。
- 各試行は対象、S指定6枠、A級PU2枠、非PUのA級11枠の順に所持数を初期化。1連の前に交換できる余波を20ずつ使い、排出後に重複報酬を加算する。該当PUを引いた時点の累積値を各Mで記録するため、最後の還元はその目標の節約分に入らない。全交換、設定どおり、温存を同一の乱数列で比較する。
- S級の推定式は74連目から毎回＋6ポイント、90連で確定。A級はS以外の条件下で基礎率を補正し、10連保証時はS優先。SでA級以上の連続未排出回数を戻すが、A級PU確定は消費しない。A級音動機の配分、補正、各グループ内の均等配分は推定。出典・確認日は画面の「確率・余波の仕組みと出典」に記載。
- 返還を含めない上限は必要PU数 k が正なら 180k − 天井進捗 − 確定時90。k が0なら0。必要連数の百分位は昇順の累積分布から切り上げ順位で求める。追加ポリクロームは手持ち連数を引いた不足分×160から端数を引き、0未満を切り上げる。
- `forecast(row,c)` は各M段階の総連数と余波交換後の実質連数を別々に集計する。必要総量は実質連数の平均（丸める前に整数へ切り上げ）または各百分位に160を掛ける。手持ちの控除は `shortage()` で一度だけ行い、追加上限は途中の還元を除いて計算する。必要資源予測と到達率計算は同じ試行結果を使い、表示切替ではフォームや計算結果を破棄しない。
- `node tests/signals.cjs` で保証・還元・再現性・単調性と、還元なしの分布を独立した確率計算と照合する。

## 検証済み / 未検証
- v2.5 時点でユーザーが PC/iPhone の双方向同期を確認。v2.9/2.10 の追加項目について同じ範囲の実機テストは未確認。
- 引き継ぎ時に v2.10 の inline JS 構文チェック成功。ブラウザ E2E テストは未実施。
- 競合解決は厳密な原子的更新ではない。端末同時編集で read-modify-write が競合しうる。旧周期の保留キューが残る問題、ローカル進捗キーがアカウントで分離されない点、ログイン開始直後の競合をテスト・改善する余地がある。
- v2.12で日課とバックアップの説明を更新。検証結果と未確認項目は CHANGELOG.md を参照。
- 既存攻略値には未再検証部分がある。全 PDF が移行済みではない。

実データに対するテスト・変更は利用者の意図を確認し、安全な方法で行う。テスト結果と限界を明記する。
