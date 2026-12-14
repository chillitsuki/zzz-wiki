# アーキテクチャ — v2.10

## 配信と構成
GitHub Pages の main/root にある静的 HTML。ビルド工程なし。UI、CSS、JS、攻略データ、画像の大半が index.html 内にある。favicon は icon.svg。サーバー側の個人データ保存には Supabase を使用。

- DOM: tasks / agents / disks / judge / calc / terms / content / updates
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
| daily | zzz-v2-dailyYYYY-MM-DD | 5 |
| weekly | zzz-v2-weeklyYYYY-MM-DD | 6 |

既存キーの改名や配列順の変更は不可（移行を設計した場合を除く）。period(false) は UTC 時刻+4時間の日付、すなわち JST 05:00 境界。period(true) はその週の月曜日。端末時計に依存する。tasks() は30秒おきの日付変化判定でも再描画する。

## 現行同期
1. チェック操作で localStorage に保存し、cloudChange がログイン中の変更をインデックス単位でキューへ記録。
2. キューは zzz-cloud-pending-<user id> に保存（値・時刻）。
3. sync() は対象キーの行を取得し、リモートの checks を基準に保留変更を反映。新規行ならローカル値を初期値にする。
4. 必要なら upsert、確認済みキューのみ除去、ローカルへ反映して再描画。
5. 20秒間隔（表示中）、focus / online / visibilitychange、手動同期・チェック変更で同期。
6. 初回ログイン時は既存クラウド行を優先。JSON バックアップで手動移行も可能。バックアップ形式は format=zzz-archive-progress, version=1, data=キーと配列の辞書。

## 検証済み / 未検証
- v2.5 時点でユーザーが PC/iPhone の双方向同期を確認。v2.9/2.10 の追加項目について同じ範囲の実機テストは未確認。
- 引き継ぎ時に v2.10 の inline JS 構文チェック成功。ブラウザ E2E テストは未実施。
- 競合解決は厳密な原子的更新ではない。端末同時編集で read-modify-write が競合しうる。旧周期の保留キューが残る問題、ローカル進捗キーがアカウントで分離されない点、ログイン開始直後の競合をテスト・改善する余地がある。
- UI の一部に旧版の「端末保存のみ」「自動同期ではない」等の文言が残る。修正候補。
- 既存攻略値には未再検証部分がある。全 PDF が移行済みではない。

実データに対するテスト・変更は利用者の意図を確認し、安全な方法で行う。テスト結果と限界を明記する。
