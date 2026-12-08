import { createRecorderBookmark, RECORDER_BOOKMARK_VERSION } from './recorder-bookmark.js?v=3';
import { initLocalMedia } from './local-ts.js?layout=1';

const DIRECTORY = new URL('http://192.168.1.254/NOVATEK/MOVIE');
const VERSION_QUERY = new URL('/?custom=1&cmd=3012', DIRECTORY);
const CLIP_PATTERN = /^\d{4}_\d{4}_\d{6}_\d+([AB])\.TS$/i;
const STORAGE_KEY = 'angela-1080ts-latest-directory';
const $ = selector => document.querySelector(selector);

const tabs = [...document.querySelectorAll('.tabs a')];
const screens = [...document.querySelectorAll('.workspace > .screen')];
const filters = [...document.querySelectorAll('[data-channel]')];
const connectButtons = [$('#refresh'), $('#test-connection'), $('#camera-connect'), $('#retry-connection')];
const firmwareButtons = [...document.querySelectorAll('[data-read-firmware]')];
const list = $('#clips');
const empty = $('#empty');
const search = $('#search');
const previewDialog = $('#preview');
const previewPlayer = $('#preview-player');
const stampFormatter = new Intl.DateTimeFormat('zh-TW', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
});
let snapshot = readStoredDirectory();
let connection = snapshot ? 'cached' : 'idle';
let lastAttempt = 0;
let selectedChannel = 'all';
let newestFirst = true;
let activePreview = null;

function applyRoute() {
  const bookmarkHelp = location.hash === '#bookmark-help';
  const target = bookmarkHelp ? '#connection' : location.hash;
  const page = screens.find(screen => '#' + screen.id === target) || screens[0];
  for (const screen of screens) screen.hidden = screen !== page;
  for (const link of tabs) {
    if (link.hash === '#' + page.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = 'ANGELA 1080 TS · ' + page.querySelector('h1').textContent;
  if (page.id !== 'local') localMedia.release();
  if (bookmarkHelp) {
    $('#bookmark-help').open = true;
    $('#bookmark-help').scrollIntoView();
  } else {
    window.scrollTo(0, 0);
  }
}

const settingsCatalog = {
  video: [
    ['影片解析度', '讀取目前解析度與支援的前後鏡頭組合。'],
    ['循環錄影', '確認可選的片段長度。'],
    ['間隔錄影', '確認縮時錄影選項與間隔。'],
    ['錄音', '確認目前的錄音開關。'],
    ['寬動態範圍（WDR）', '確認此韌體提供的選項。'],
    ['曝光補償', '確認錄影適用的曝光級距。'],
    ['日期標籤', '確認影片時間浮水印開關。'],
    ['碰撞感應', '確認靈敏度選項及自動保護影片的行為。'],
    ['開機錄影', '確認通電後的錄影設定。'],
    ['車速紀錄', '確認 GPS 車速記錄與畫面標籤。']
  ],
  photo: [
    ['照片尺寸', '確認有效的照片尺寸。'],
    ['間隔拍照', '確認是否提供定時拍照與間隔。'],
    ['延時拍攝', '確認自拍倒數及時間選項。'],
    ['拍攝方式', '確認單張等可用的拍攝模式。'],
    ['連拍', '確認是否支援連拍及張數。'],
    ['白平衡', '確認可用的白平衡模式。'],
    ['曝光補償', '確認照片適用的曝光級距。']
  ],
  system: [
    ['日期與時間同步', '先讀取紀錄器時間，再確認同步方式。'],
    ['自動關機', '確認觸發條件與時間選項。'],
    ['按鍵聲音', '確認紀錄器提示音開關。'],
    ['語種選擇', '確認設備是否提供 IPA 設定表中的語言選項。'],
    ['相機語言', '確認設備端顯示語言及可用項目。'],
    ['TV 模式', '確認此型號是否提供訊號制式選項。'],
    ['Wi-Fi 名稱與密碼', '確認可讀欄位。變更 Wi-Fi 需要另行確認。'],
    ['電量與供電狀態', '確認此型號是否提供電量或供電狀態。'],
    ['恢復原廠設定', '會改變設備設定，執行需要另行確認。', '還原設定']
  ],
  storage: [
    ['記憶卡容量', '先確認剩餘空間查詢的回應格式與單位，再核對是否提供總容量。'],
    ['格式化記憶卡', '會清除記憶卡，執行需要另行確認。', '格式化記憶卡']
  ],
  advanced: [
    ['陀螺儀', '確認現有韌體是否提供陀螺儀選項。'],
    ['防手震', '確認可用的影像防抖模式。'],
    ['色彩', '確認可用的色彩選項。'],
    ['銳利度', '確認細節銳化級距。'],
    ['感光度', '確認可用的 ISO 選項。'],
    ['測光', '確認可用的測光模式。'],
    ['光源頻率', '確認防閃爍頻率的可選項。'],
    ['補光', '確認此型號是否提供補光控制。'],
    ['望遠模式', '確認此型號是否提供望遠選項。'],
    ['移動偵測', '確認韌體是否支援及會觸發哪些錄影行為。']
  ]
};

for (const group of document.querySelectorAll('[data-settings]')) {
  for (const [label, explanation, action] of settingsCatalog[group.dataset.settings]) {
    const details = document.createElement('details');
    details.className = 'setting';
    const summary = document.createElement('summary');
    const name = document.createElement('span');
    name.textContent = label;
    const status = document.createElement('small');
    status.textContent = action ? '需確認' : '待實機驗證';
    summary.append(name, status);
    const description = document.createElement('p');
    description.className = 'muted';
    description.textContent = explanation;
    details.append(summary, description);
    if (action) {
      const button = document.createElement('button');
      button.className = 'secondary';
      button.type = 'button';
      button.textContent = action;
      button.disabled = true;
      details.append(button);
    }
    group.append(details);
  }
}

function readStoredDirectory() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Number.isFinite(saved.updatedAt) || !Array.isArray(saved.clips)) return null;
    const clips = saved.clips.filter(clip => clip && typeof clip.name === 'string' && CLIP_PATTERN.test(clip.name)
      && typeof clip.size === 'string' && typeof clip.time === 'string');
    return { updatedAt: saved.updatedAt, clips };
  } catch {
    return null;
  }
}

function readClipRows(html) {
  // Read text from an inert template. Device links, forms and other nodes stay detached.
  const template = document.createElement('template');
  template.innerHTML = html;
  const rows = [...template.content.querySelectorAll('table tr')];
  const isDirectory = rows.some(row => Array.from(row.cells).slice(0, 3)
    .map(cell => cell.textContent.trim().toLowerCase()).join(' ') === 'filename filesize filetime');
  if (!isDirectory) throw new Error('回應無法辨識為影片清單。');

  const clips = new Map();
  for (const row of rows) {
    const [first, size, time] = row.cells;
    const name = first?.querySelector('a')?.textContent.trim();
    if (!name || !CLIP_PATTERN.test(name) || !size || !time) continue;
    clips.set(name, { name, size: size.textContent.trim(), time: time.textContent.trim() });
  }
  return [...clips.values()];
}

function clipUrl(name) {
  return new URL(encodeURIComponent(name), DIRECTORY.href + '/').href;
}

function releasePreview() {
  if (!activePreview) return;
  const { video, timer } = activePreview;
  activePreview = null;
  clearTimeout(timer);
  video.pause();
  video.removeAttribute('src');
  video.load();
  previewPlayer.replaceChildren();
}

function openPreview(name) {
  if (!CLIP_PATTERN.test(name)) return;
  releasePreview();
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'none';
  video.setAttribute('aria-label', '記憶卡影片播放器');

  const source = clipUrl(name);
  const status = $('#preview-status');
  $('#preview-filename').textContent = name;
  $('#preview-download').href = source;
  previewPlayer.replaceChildren(video);
  status.textContent = '正在請求影片…';
  if (!previewDialog.open) previewDialog.showModal();

  const isCurrent = () => activePreview?.video === video && previewDialog.open;
  const timer = setTimeout(() => {
    if (isCurrent()) status.textContent = '等待影片回應。可確認 Wi-Fi 後再按播放鍵，或嘗試下載。';
  }, 12000);
  activePreview = { video, timer };
  let hasPlayed = false;

  video.addEventListener('playing', () => {
    if (!isCurrent() || hasPlayed) return;
    hasPlayed = true;
    clearTimeout(timer);
    status.textContent = '影片已開始播放。可以試著拖曳進度。';
  });
  video.addEventListener('seeked', () => {
    if (!isCurrent() || video.currentTime <= 0) return;
    const seconds = Math.floor(video.currentTime);
    const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    status.textContent = '已跳到 ' + time + '。';
  });
  video.addEventListener('error', () => {
    if (!isCurrent()) return;
    clearTimeout(timer);
    const code = video.error?.code;
    status.textContent = '這段影片暫時無法播放' + (code ? '（代碼 ' + code + '）' : '') + '。可嘗試下載。';
  });

  video.src = source;
  video.play().catch(error => {
    if (isCurrent() && error.name === 'NotAllowedError') {
      status.textContent = '請按播放器內的播放鍵開始。';
    }
  });
}

function createRow(clip, startsDate) {
  const row = document.createElement('li');
  row.className = 'clip';
  if (startsDate) {
    const date = document.createElement('span');
    date.className = 'clip-date';
    date.textContent = clip.name.slice(0, 4) + '/' + clip.name.slice(5, 7) + '/' + clip.name.slice(7, 9);
    row.append(date);
  }
  const main = document.createElement('div');
  main.className = 'clip-main';
  const name = document.createElement('strong');
  name.className = 'clip-name';
  name.textContent = clip.name;
  const metadata = document.createElement('div');
  metadata.className = 'clip-meta';
  for (const value of [clip.time, clip.size, CLIP_PATTERN.exec(clip.name)[1].toUpperCase() + ' 檔']) {
    if (!value) continue;
    const item = document.createElement('span');
    item.textContent = value;
    metadata.append(item);
  }
  main.append(name, metadata);
  const actions = document.createElement('div');
  actions.className = 'media-actions';
  const preview = document.createElement('button');
  preview.className = 'secondary';
  preview.type = 'button';
  preview.textContent = '試播';
  preview.setAttribute('aria-label', '試播 ' + clip.name);
  preview.addEventListener('click', () => openPreview(clip.name));
  const download = document.createElement('a');
  download.className = 'download';
  download.href = clipUrl(clip.name);
  download.target = '_blank';
  download.rel = 'noopener noreferrer';
  download.textContent = '下載';
  download.setAttribute('aria-label', '下載 ' + clip.name);
  actions.append(preview, download);
  row.append(main, actions);
  return row;
}

function renderCollection() {
  const term = search.value.trim().toLowerCase();
  const compactDate = term.replace(/[／/\-_]/g, '');
  const isDate = /^\d{6,8}$/.test(compactDate);
  const clips = (snapshot?.clips || []).filter(clip => {
    const channel = CLIP_PATTERN.exec(clip.name)[1].toUpperCase();
    const text = (clip.name + ' ' + clip.time).toLowerCase();
    const match = text.includes(term) || (isDate && clip.name.replaceAll('_', '').startsWith(compactDate));
    return (selectedChannel === 'all' || selectedChannel === channel) && match;
  }).sort((left, right) => newestFirst
    ? right.name.localeCompare(left.name) : left.name.localeCompare(right.name));
  list.replaceChildren(...clips.map((clip, index) => createRow(clip,
    clip.name.slice(0, 9) !== clips[index - 1]?.name.slice(0, 9))));
  list.hidden = clips.length === 0;
  empty.hidden = clips.length > 0;

  const count = $('#result-count');
  count.hidden = !snapshot;
  count.textContent = clips.length + ' 段';
  if (clips.length > 0) return;

  if (!snapshot) {
    $('#empty-title').textContent = connection === 'loading' ? '正在讀取影片' : '清單尚未載入';
    $('#empty-text').textContent = connection === 'error'
      ? '若紀錄器的原始清單可開啟，可到「連線與診斷」使用 Safari 唯讀相簿。'
      : '在 iPhone 的「設定 → Wi-Fi」加入 ANGELA SAFETY，再回來按「讀取清單」。';
  } else if (snapshot.clips.length > 0) {
    $('#empty-title').textContent = '沒有符合條件的影片';
    $('#empty-text').textContent = '可清除搜尋，或切回「全部」。';
  } else {
    $('#empty-title').textContent = '沒有符合格式的影片';
    $('#empty-text').textContent = '已讀取記憶卡清單。目前可列出已確認命名格式的 A／B .TS 影片。';
  }
}

function setStatus(kind, title, detail) {
  connection = kind;
  $('#album-status').dataset.kind = kind;
  $('#album-status-title').textContent = title;
  $('#album-status-text').textContent = detail;
  $('#diagnostic-status').textContent = title;
  $('#camera-connection').textContent = title;
  $('#diagnostic-detail').textContent = detail;
  $('#announcement').textContent = title + '。' + detail;

  $('#updated').textContent = snapshot
    ? (kind === 'ready' ? '更新於 ' : '上次清單 · ') + stampFormatter.format(snapshot.updatedAt)
    : '影片保存在紀錄器的記憶卡';
  renderCollection();
}

async function readDeviceText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal
    });
    if (!response.ok) throw new Error('紀錄器回傳 HTTP ' + response.status + '。');
    return await response.text();
  } catch (error) {
    if (controller.signal.aborted) throw new Error('等待紀錄器回應逾時。');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function readDirectory() {
  if (connection === 'loading') return;
  lastAttempt = Date.now();
  for (const button of connectButtons) button.disabled = true;
  setStatus('loading', '正在讀取', '等待紀錄器回應。');

  try {
    snapshot = { updatedAt: Date.now(), clips: readClipRows(await readDeviceText(DIRECTORY)) };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // The current list remains usable when storage is restricted.
    }
    setStatus('ready', '清單已讀取', '收到紀錄器回應，共 ' + snapshot.clips.length + ' 段符合格式的影片。');
  } catch (error) {
    const reason = error instanceof TypeError
      ? '此網頁讀不到清單。若原始清單能開啟，請使用下方的 Safari 唯讀相簿。'
      : error.message;
    setStatus('error', '暫時無法讀取', reason + (snapshot ? ' 目前顯示上次清單。' : ''));
  } finally {
    for (const button of connectButtons) button.disabled = false;
  }
}

function parseFirmwareVersion(body) {
  const text = body.trim();
  let command, status, version;
  if (text.startsWith('<') && !/<!DOCTYPE/i.test(text)) {
    const root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
    if (root?.localName === 'Function') {
      [command, status, version] = ['Cmd', 'Status', 'String']
        .map(tag => root.querySelector(tag)?.textContent.trim());
    }
  } else {
    [, command, status, version] = /^(\d+)\s+(-?\d+)(?:\s+(\S+))?$/.exec(text) || [];
  }
  if (command !== '3012' || !/^-?\d+$/.test(status || '')) throw new Error('無法辨識版本查詢的回應。');
  if (status !== '0') throw new Error('紀錄器回報版本查詢狀態 ' + status + '。');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(version || '')) throw new Error('回應中沒有可辨識的韌體版本。');
  return version;
}

async function readFirmware() {
  if (firmwareButtons[0].disabled) return;
  const versions = document.querySelectorAll('[data-firmware]');
  const statuses = document.querySelectorAll('[data-firmware-status]');
  const fallback = $('#firmware-direct');
  for (const button of firmwareButtons) button.disabled = true;
  for (const version of versions) version.textContent = '讀取中…';
  for (const status of statuses) status.hidden = true;
  fallback.hidden = true;
  try {
    const result = parseFirmwareVersion(await readDeviceText(VERSION_QUERY));
    for (const version of versions) version.textContent = result;
    for (const status of statuses) status.textContent = '已從紀錄器讀取韌體版本。';
  } catch (error) {
    for (const version of versions) version.textContent = '讀取失敗';
    const detail = error instanceof TypeError
      ? '此頁無法讀取版本。確認已加入紀錄器 Wi-Fi，再試直接開啟查詢。' : error.message;
    for (const status of statuses) status.textContent = detail;
    fallback.hidden = false;
  } finally {
    for (const status of statuses) status.hidden = false;
    for (const button of firmwareButtons) button.disabled = false;
  }
}

function refreshOnReturn() {
  if (lastAttempt && !document.hidden && Date.now() - lastAttempt > 20000) readDirectory();
}

$('#original').href = DIRECTORY.href;
$('#recorder-directory').href = DIRECTORY.href;
$('#firmware-direct').href = VERSION_QUERY.href;
for (const button of firmwareButtons) button.addEventListener('click', readFirmware);

const bookmarkCode = $('#bookmark-code');
const copyBookmark = $('#copy-bookmark');
createRecorderBookmark(DIRECTORY.origin, DIRECTORY.pathname).then(code => {
  bookmarkCode.value = code;
  copyBookmark.textContent += ' ' + RECORDER_BOOKMARK_VERSION;
  copyBookmark.disabled = false;
});
copyBookmark.addEventListener('click', async () => {
  const status = $('#bookmark-status');
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(bookmarkCode.value);
    bookmarkCode.hidden = true;
    status.textContent = '已複製。請貼到「ANGELA 唯讀」書籤的網址欄。';
  } catch {
    bookmarkCode.hidden = false;
    bookmarkCode.focus();
    bookmarkCode.select();
    status.textContent = '請手動全選並複製下方程式，再貼到書籤的網址欄。';
  }
});
for (const button of connectButtons) button.addEventListener('click', readDirectory);
window.addEventListener('hashchange', applyRoute);
window.addEventListener('online', refreshOnReturn);
document.addEventListener('visibilitychange', refreshOnReturn);

search.addEventListener('input', renderCollection);
for (const filter of filters) {
  filter.addEventListener('click', () => {
    selectedChannel = filter.dataset.channel;
    for (const item of filters) item.setAttribute('aria-pressed', String(item === filter));
    renderCollection();
  });
}
$('#sort').addEventListener('click', event => {
  newestFirst = !newestFirst;
  event.currentTarget.textContent = newestFirst ? '最新在前' : '最早在前';
  renderCollection();
});

const filename = $('#filename');
const manualActions = $('#manual-actions');
const manualPreview = $('#manual-preview');
const manualDownload = $('#manual-download');
const manualStatus = $('#manual-status');
filename.addEventListener('input', () => {
  manualActions.hidden = true;
  manualDownload.removeAttribute('href');
  manualStatus.hidden = true;
});
$('#manual').addEventListener('submit', event => {
  event.preventDefault();
  const name = filename.value.trim();
  if (!CLIP_PATTERN.test(name)) {
    manualStatus.textContent = '請輸入清單左欄的完整 .TS 檔名。';
    manualStatus.hidden = false;
    return;
  }
  manualDownload.href = clipUrl(name);
  manualActions.hidden = false;
  manualPreview.focus();
});
manualPreview.addEventListener('click', () => openPreview(filename.value.trim()));
$('#preview-close').addEventListener('click', () => previewDialog.close());
previewDialog.addEventListener('close', () => {
  if (!previewDialog.open) releasePreview();
});

const localMedia = initLocalMedia();
for (const group of document.querySelectorAll('[data-switch]')) {
  const buttons = [...group.querySelectorAll('button[aria-controls]')];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      for (const item of buttons) {
        item.setAttribute('aria-pressed', String(item === button));
        document.getElementById(item.getAttribute('aria-controls')).hidden = item !== button;
      }
      if (group.closest('#local')) localMedia.release();
    });
  }
}

if (snapshot) {
  setStatus('cached', '顯示上次清單', '按「讀取清單」確認目前的紀錄器連線。');
} else {
  renderCollection();
}
applyRoute();

const offline = $('#offline');
if ('serviceWorker' in navigator) {
  const readyTimer = setTimeout(() => {
    offline.textContent = '離線頁面還在準備中。';
  }, 8000);
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => { offline.textContent = '離線頁面已就緒。讀取影片仍須連上紀錄器。'; })
    .catch(() => { offline.textContent = '此瀏覽器暫時無法準備離線頁面。'; })
    .finally(() => clearTimeout(readyTimer));
} else {
  offline.textContent = '此瀏覽器沒有提供離線頁面功能。';
}
