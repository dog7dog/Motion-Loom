// サンドボックスMODのサンプル。このコードは本体の画面ではなく、隔離された Worker の中で動きます。
//   ・window / document / localStorage / 通信 は使えません。使えるのは AnimationApp（MOD API）の呼び出しだけで、戻り値は Promise です。
//   ・「権限」は mod.json の permissions で宣言したものだけ使えます（events: イベント / data: 保存 / ui: ファイルメニューとダイアログ）。
const id = AnimationApp.modId;

// 図形が増えたら、作品に保存してある数を1つ増やして知らせる（データは作品ファイルに入り、元に戻す/やり直すもできます）
AnimationApp.on('shapeAdd', async () => {
  const n = ((await AnimationApp.data.get(id, 'count')) || 0) + 1;
  await AnimationApp.data.set(id, 'count', n);
  if (n % 5 === 0) AnimationApp.toast('ti-plus', n + ' 個の図形を追加しました');
});

// ファイルメニューに項目を足す（id はMOD名で始めます）
AnimationApp.registerFileMenuItem({
  id: id + '_reset', label: '図形の数を0に戻す', icon: 'ti-refresh',
  onClick: async () => {
    if (await AnimationApp.dialog.confirm({ title: '図形カウンター', message: '数を0に戻しますか？' })) await AnimationApp.data.set(id, 'count', 0);
  }
});
AnimationApp.log.info('起動しました');
