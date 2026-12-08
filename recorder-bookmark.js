export const RECORDER_BOOKMARK_VERSION = 'v3';

// Safari runs the bookmark on recorder pages that can use legacy encodings.
function asciiScript(source) {
  return source.replace(/[^\x00-\x7F]/g, character => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'));
}

export async function createRecorderBookmark(origin, path) {
  const libraryUrl = new URL('./vendor/mpegts-1.8.0.js', import.meta.url).href;
  const integrity = 'sha384-0ULWmWrXKR9cXZCzOnbU6u30SGYIR9sB/zwIXPanKhS9yOFMvpssfdX9O7agZO2A';
  const args = [origin, path, libraryUrl, integrity, RECORDER_BOOKMARK_VERSION];
  const albumCode = asciiScript('(' + showRecorderAlbum.toString() + ')(...' + JSON.stringify(args) + ')');
  try {
    const stream = new Blob([albumCode]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const compressed = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
    const bootstrap = 'void(' + launchAlbum.toString().replace(/\n\s*/g, ' ') + ')(' + JSON.stringify(compressed) + ')';
    return 'javascript:' + encodeURIComponent(asciiScript(bootstrap));
  } catch {
    return 'javascript:' + encodeURIComponent(albumCode);
  }
}

async function launchAlbum(encoded) {
  try {
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const code = await new Response(stream).arrayBuffer();
    const address = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const script = document.createElement('script');
    const clean = () => { URL.revokeObjectURL(address); script.remove(); };
    script.onload = clean;
    script.onerror = () => { clean(); alert('Safari 未能開啟新版 ANGELA 唯讀相簿。'); };
    script.src = address;
    document.head.append(script);
  } catch {
    alert('這個 Safari 版本無法讀取新版 ANGELA 書籤。');
  }
}

function showRecorderAlbum(origin, path, libraryUrl, integrity, version) {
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
  summary.append(create('small', ' ' + version, 'color:#b5c1b5;'));
  const preview = create('section', '', 'margin:.5rem 0 1rem;');
  preview.hidden = true;
  const video = create('video', '', 'display:block;width:100%;aspect-ratio:16/9;max-height:52vh;background:#080b08;');
  video.controls = true;
  video.playsInline = true;
  video.disableRemotePlayback = true;
  video.preload = 'none';
  const playerStatus = create('p', '', 'overflow-wrap:anywhere;');
  let libraryPromise;
  let active = null;
  playerStatus.setAttribute('role', 'status');
  video.addEventListener('playing', () => {
    if (!active || active.playing) return;
    active.playing = true;
    playerStatus.textContent = '已開始從紀錄器播放。' + (active.range ? '可試著拖曳進度。' : '紀錄器未回傳分段資料。');
  });
  video.addEventListener('seeked', () => {
    if (active?.playing && video.currentTime >= 1) playerStatus.textContent = '已跳到 ' + Math.floor(video.currentTime) + ' 秒。';
  });
  video.addEventListener('error', () => {
    if (active && video.error) playerStatus.textContent = 'Safari 回報播放錯誤（代碼 ' + video.error.code + '）。可嘗試下載。';
  });
  preview.append(video, playerStatus);

  const cacheKey = 'angela-recorder-player-' + integrity;
  function loadScript(address) {
    return new Promise((resolve, reject) => {
      const script = create('script');
      script.integrity = integrity;
      script.crossOrigin = 'anonymous';
      script.referrerPolicy = 'no-referrer';
      script.onload = () => {
        script.remove();
        if (typeof window.mpegts?.createPlayer === 'function') resolve(window.mpegts);
        else reject(new Error('播放器程式無法使用。'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('播放器程式讀取失敗。'));
      };
      script.src = address;
      document.head.append(script);
    });
  }

  async function loadStoredCode(code) {
    const objectUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    try {
      return await loadScript(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function preparePlayer() {
    let saved;
    try { saved = localStorage.getItem(cacheKey); } catch {}
    if (saved) {
      try { return await loadStoredCode(saved); } catch {
        try { localStorage.removeItem(cacheKey); } catch {}
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(libraryUrl, {
        mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        integrity, signal: controller.signal
      });
      if (!response.ok) throw new Error('播放器下載失敗。');
      const code = await response.text();
      const mpegts = await loadStoredCode(code);
      try { localStorage.setItem(cacheKey, code); } catch {}
      return mpegts;
    } catch {
      throw new Error('播放器尚未準備。首次試播請保留行動數據，再試一次。');
    } finally {
      clearTimeout(timeout);
    }
  }

  async function readsRanges(source, controller) {
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(source, {
        headers: { Range: 'bytes=0-187' }, credentials: 'omit', redirect: 'error',
        cache: 'no-store', signal: controller.signal
      });
      response.body?.cancel().catch(() => {});
      if (!response.ok) throw new Error('紀錄器回傳 HTTP ' + response.status + '。');
      return response.status === 206 && /^bytes 0-\d+\//i.test(response.headers.get('Content-Range') || '');
    } finally {
      clearTimeout(timeout);
    }
  }

  function stopPlayback() {
    const previous = active;
    active = null;
    previous?.controller.abort();
    previous?.player?.destroy();
    video.hidden = true;
  }

  async function playClip(source, name) {
    stopPlayback();
    preview.hidden = false;
    playerStatus.textContent = '正在準備播放器…';
    preview.scrollIntoView({ block: 'nearest' });
    const current = { controller: new AbortController(), player: null, playing: false, range: false };
    active = current;
    try {
      libraryPromise ||= preparePlayer().catch(error => {
        libraryPromise = null;
        throw error;
      });
      const mpegts = await libraryPromise;
      if (active !== current) return;
      if (!mpegts.isSupported()) throw new Error('這個瀏覽器未提供轉封裝播放所需的影片功能。');
      playerStatus.textContent = '正在讀取 ' + name + '…';
      current.range = await readsRanges(source, current.controller);
      if (active !== current) return;
      current.player = mpegts.createPlayer({ type: 'mpegts', isLive: false, url: source }, {
        enableWorker: false, enableWorkerForMSE: false, lazyLoad: current.range,
        lazyLoadMaxDuration: 30, lazyLoadRecoverDuration: 10,
        autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 45, autoCleanupMinBackwardDuration: 20
      });
      current.player.on(mpegts.Events.ERROR, (type, detail) => {
        if (active === current) playerStatus.textContent = '串流播放失敗（' + (detail || type) + '）。可嘗試下載。';
      });
      current.player.attachMediaElement(video);
      video.hidden = false;
      current.player.load();
      current.player.play().catch(error => {
        if (active === current && error.name === 'NotAllowedError') playerStatus.textContent = '請按播放器內的播放鍵。';
      });
    } catch (error) {
      if (active === current) {
        const timedOut = current.controller.signal.aborted;
        stopPlayback();
        playerStatus.textContent = timedOut
          ? '等候紀錄器影片逾時。' : error.message;
      }
    }
  }

  const list = create('ul', '', 'padding:0;margin:0;list-style:none;');
  for (const [name, meta] of [...clips.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const source = new URL(path + '/' + encodeURIComponent(name), origin).href;
    const row = create('li', '', 'padding:.65rem 0;border-top:1px solid #334038;');
    const label = create('strong', name, 'display:block;overflow-wrap:anywhere;');
    const detail = create('small', [meta.size, meta.time].filter(Boolean).join(' · '), 'display:block;margin:.2rem 0 .45rem;color:#b5c1b5;');
    const actions = create('div', '', 'display:flex;gap:.45rem;');
    const play = create('button', '邊讀邊播', controlStyle);
    play.type = 'button';
    play.addEventListener('click', () => playClip(source, name));
    const download = create('a', '下載', controlStyle);
    download.href = source;
    download.target = '_blank';
    download.rel = 'noopener noreferrer';
    actions.append(play, download);
    row.append(label, detail, actions);
    list.append(row);
  }
  dialog.append(heading, summary, preview, list);
  let addedViewport;
  if (!document.querySelector('meta[name="viewport"]')) {
    addedViewport = create('meta');
    addedViewport.name = 'viewport';
    addedViewport.content = 'width=device-width, initial-scale=1';
    document.head.append(addedViewport);
  }
  dialog.addEventListener('close', () => {
    stopPlayback();
    dialog.remove();
    addedViewport?.remove();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
