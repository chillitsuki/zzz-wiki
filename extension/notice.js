const messages={
  page:'対象外のページです。HoYoLABの公式変調統計ページを開いてください。',
  login:'公式ページのログインとゲームアカウントの選択を確認してください。',
  partial:'一部の統計を取得できませんでした。ログイン・通信・公式ページの読み込みを確認してください。保存はしていません。',
  unsupported:'このページまたはブラウザに対応していません。PC版Chrome・Edgeで公式の変調統計を開いてください。',
  account:'前回とWikiの保存先が異なります。元のアカウントでログインしてください。',
  wiki:'Wikiにログインし、同期の完了後にもう一度押してください。ゲストへは自動保存しません。',
  failed:'取り込みを確認できませんでした。Wikiの同期状態を確認して再試行してください。'
};
document.getElementById('reason').textContent=messages[location.hash.slice(1)]||messages.failed;
