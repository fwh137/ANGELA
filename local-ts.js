let libraryLoad;

function loadMpegts() {
  if (!libraryLoad) {
    libraryLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('./vendor/mpegts-1.8.0.js', import.meta.url).href;
      script.onload = () => {
        if (typeof window.mpegts?.createPlayer === 'function') resolve(window.mpegts);
        else reject(new Error('播放器程式載入失敗。'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('播放器程式尚未載入。先在有網路時重開此頁。'));
      };
      document.head.append(script);
    }).catch(error => {
      libraryLoad = null;
      throw error;
    });
  }
  return libraryLoad;
}

export function initLocalTsPlayer() {
  const panel = document.querySelector('#local-ts-panel');
  const input = document.querySelector('#local-ts-file');
  const status = document.querySelector('#local-ts-status');
  const video = document.querySelector('#local-ts-video');
  let active = null;

  function release() {
    const previous = active;
    active = null;
    video.hidden = true;
    if (!previous) return;
    try {
      previous.player?.destroy();
    } finally {
      if (previous.url) URL.revokeObjectURL(previous.url);
    }
  }

  function report(text) {
    status.hidden = !text;
    status.textContent = text;
  }

  video.addEventListener('playing', () => {
    if (active) report('已開始播放，可試著拖曳進度。');
  });
  video.addEventListener('seeked', () => {
    if (active && video.currentTime >= 1) report('已跳到 ' + Math.floor(video.currentTime) + ' 秒。');
  });
  video.addEventListener('error', () => {
    if (active && video.error) report('Safari 無法解碼這段影片（代碼 ' + video.error.code + '）。');
  });

  input.addEventListener('change', async () => {
    const file = input.files[0];
    // Clear the chooser so the same file can be selected again after an error.
    input.value = '';
    if (!file) return;
    release();
    if (!/\.ts$/i.test(file.name) || !file.size) {
      report('請選擇一個非空白的 .TS 檔。');
      return;
    }

    const session = { player: null, url: null };
    active = session;
    report('正在準備本機影片…');
    try {
      const mpegts = await loadMpegts();
      if (active !== session) return;
      if (!mpegts.isSupported()) {
        report('這個瀏覽器未提供轉封裝播放所需的影片功能。');
        return;
      }

      session.url = URL.createObjectURL(file);
      session.player = mpegts.createPlayer({
        type: 'mpegts', isLive: false, url: session.url, filesize: file.size
      }, { enableWorker: false, enableWorkerForMSE: false });
      session.player.on(mpegts.Events.ERROR, (type, detail) => {
        if (active === session) report('本機試播失敗（' + (detail || type) + '）。');
      });
      session.player.attachMediaElement(video);
      video.hidden = false;
      session.player.load();
      report('影片已開啟。請按播放器的播放鍵。');
      session.player.play().catch(() => {
        // The video controls remain available if autoplay needs a tap.
      });
    } catch (error) {
      if (active === session) {
        release();
        report(error.message || '無法開啟本機影片。');
      }
    }
  });

  panel.addEventListener('toggle', () => {
    if (!panel.open) {
      release();
      report('');
    }
  });
}
