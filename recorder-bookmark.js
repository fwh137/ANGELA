export function createRecorderBookmark(origin, path) {
  return 'javascript:' + encodeURIComponent(
    '(' + showRecorderAlbum.toString() + ')(' + JSON.stringify(origin) + ',' + JSON.stringify(path) + ')'
  );
}

function showRecorderAlbum(origin, path) {
  if (location.origin !== origin || location.pathname.replace(/\/+$/, '') !== path || location.search) {
    alert('請先在 Safari 開啟紀錄器的影片目錄，再使用 ANGELA 唯讀書籤。');
    return;
  }
  if (document.getElementById('angela-local-album')) return;

  const clips = new Map();
  for (const row of document.querySelectorAll('table tr')) {
    const [first, size, time] = row.cells;
    const name = first?.querySelector('a')?.textContent.trim();
    if (!name || !/^\d{4}_\d{4}_\d{6}_\d+[AB]\.TS$/i.test(name) || !size || !time) continue;
    clips.set(name, {
      size: size.textContent.trim(),
      time: time.textContent.trim()
    });
  }

  const create = (tag, text, style) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (style) element.style.cssText = style;
    return element;
  };
  const dialog = create('dialog', '', 'box-sizing:border-box;width:min(100%,42rem);max-width:100%;max-height:100%;padding:1rem;color:#f2f5ec;background:#161d18;border:1px solid #334038;border-radius:.8rem;font:16px system-ui;');
  dialog.id = 'angela-local-album';
  dialog.setAttribute('aria-label', 'ANGELA 唯讀相簿');
  const heading = create('header', '', 'display:flex;align-items:center;justify-content:space-between;gap:.75rem;');
  const title = create('h1', 'ANGELA 唯讀相簿', 'font-size:1.3rem;margin:0;');
  const controlStyle = 'font:inherit;font-size:.9rem;display:inline-block;padding:.45rem .6rem;border:1px solid #65804d;border-radius:.45rem;background:#1d2620;color:#d7f488;text-decoration:none;white-space:nowrap;';
  const close = create('button', '關閉', controlStyle);
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  heading.append(title, close);
  const summary = create('p', clips.size ? '目前目錄有 ' + clips.size + ' 段影片。' : '目前目錄沒有符合格式的影片。');
  const preview = create('section', '', 'margin:.5rem 0 1rem;');
  preview.hidden = true;
  const video = create('video', '', 'display:block;width:100%;aspect-ratio:16/9;max-height:52vh;background:#080b08;');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'none';
  const playerStatus = create('p', '', 'overflow-wrap:anywhere;');
  playerStatus.setAttribute('role', 'status');
  video.addEventListener('playing', () => { playerStatus.textContent = '影片已開始播放。'; });
  video.addEventListener('error', () => {
    playerStatus.textContent = '無法直接播放（代碼 ' + (video.error?.code || '未知') + '）。可以嘗試下載。';
  });
  preview.append(video, playerStatus);

  const list = create('ul', '', 'padding:0;margin:0;list-style:none;');
  for (const [name, meta] of [...clips.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const source = new URL(path + '/' + encodeURIComponent(name), origin).href;
    const row = create('li', '', 'padding:.65rem 0;border-top:1px solid #334038;');
    const label = create('strong', name, 'display:block;overflow-wrap:anywhere;');
    const detail = create('small', [meta.size, meta.time].filter(Boolean).join(' · '), 'display:block;margin:.2rem 0 .45rem;color:#b5c1b5;');
    const actions = create('div', '', 'display:flex;gap:.45rem;');
    const play = create('button', '試播', controlStyle);
    play.type = 'button';
    play.addEventListener('click', () => {
      preview.hidden = false;
      playerStatus.textContent = '正在讀取 ' + name + '…';
      video.src = source;
      preview.scrollIntoView({ block: 'nearest' });
      video.play().catch(error => {
        if (error.name === 'NotAllowedError') playerStatus.textContent = '請按播放器內的播放鍵。';
      });
    });
    const download = create('a', '下載', controlStyle);
    download.href = source;
    download.target = '_blank';
    download.rel = 'noopener noreferrer';
    actions.append(play, download);
    row.append(label, detail, actions);
    list.append(row);
  }
  dialog.append(heading, summary, preview, list);
  dialog.addEventListener('close', () => {
    video.pause();
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    dialog.remove();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
