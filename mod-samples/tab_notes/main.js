// 独自のタブを足すサンプル。タブを開くと、画面いっぱいの場所（container）に自由に画面を作れます。
const api = window.AnimationApp;
const id = api.modId;   // 'tab_notes'

api.tabs.register({
  id: id + '_tab', title: 'メモ', icon: 'ti-notebook', tooltip: 'この作品のメモ',
  // 初めて開くときに1回だけ呼ばれる
  render(container) {
    container.style.padding = '16px';
    container.innerHTML = '<h3 style="margin:0 0 8px">メモ</h3><textarea id="tn-text" style="width:100%;height:60%;background:var(--bg0);color:var(--fg0);border:1px solid var(--border);padding:8px"></textarea>';
    const area = container.querySelector('#tn-text');
    area.addEventListener('input', () => api.data.set(id, 'text', area.value));   // 作品に保存され、⌘Zで戻せる
  },
  // 開くたびに呼ばれる（元に戻した後などの最新の値を写す）
  onShow(container) { container.querySelector('#tn-text').value = api.data.get(id, 'text', ''); }
});

// 元に戻す／やり直すでデータが変わったとき、開いていれば画面も更新する
api.on('dataChange', e => {
  if (e.modId !== id || api.tabs.getActive() !== id + '_tab') return;
  const area = api.tabs.getContainer(id + '_tab').querySelector('#tn-text');
  if (area && e.source === 'undo') area.value = api.data.get(id, 'text', '');
});
