import { mediaKind } from './lib/shared.js';

const sourcesByTab = new Map();
const MAX_PER_TAB = 300;
const NOISE = /doubleclick|googlesyndication|googletag|imasdk|\/ads?\/|adserver/i;
const MIME_KINDS = {
  'application/x-mpegurl': 'm3u8',
  'application/vnd.apple.mpegurl': 'm3u8',
  'audio/mpegurl': 'm3u8',
  'audio/x-mpegurl': 'm3u8',
  'application/dash+xml': 'mpd',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogv',
  'video/quicktime': 'mov',
};

function recordSource(tabId, { url, kind, from, frameId }) {
  if (typeof url !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) return false;
  kind ||= mediaKind(parsed.pathname);
  if (!kind || kind === 'ts') return false;
  let map = sourcesByTab.get(tabId);
  if (!map) sourcesByTab.set(tabId, (map = new Map()));
  const prev = map.get(parsed.href);
  if (prev && (from !== 'net' || prev.from === 'net')) return false;
  map.set(parsed.href, { url: parsed.href, kind, from, frameId });
  if (map.size > MAX_PER_TAB) map.delete(map.keys().next().value);
  return !prev;
}

function notify(tabId) {
  chrome.tabs.sendMessage(tabId, { type: 've:sourcesUpdated' }, { frameId: 0 }).catch(() => {});
}

chrome.webRequest.onHeadersReceived.addListener((details) => {
  const { url, tabId, frameId, statusCode } = details;
  if (tabId < 0 || statusCode < 200 || statusCode >= 300 || NOISE.test(url)) return;
  const type = details.responseHeaders?.find(({ name }) => name.toLowerCase() === 'content-type')?.value || '';
  const mime = type.split(';', 1)[0].trim().toLowerCase();
  if (mime === 'video/mp2t' || mime === 'video/iso.segment') return;
  const kind = MIME_KINDS[mime] || mediaKind(new URL(url).pathname) || (mime.startsWith('video/') ? 'video' : '');
  if (recordSource(tabId, { url, kind, from: 'net', frameId })) notify(tabId);
}, { urls: ['http://*/*', 'https://*/*'] }, ['responseHeaders']);

async function scanFrame(tabId, frame) {
  let timer;
  try {
    const result = await Promise.race([
      chrome.tabs.sendMessage(tabId, { type: 've:scanFrame' }, { frameId: frame.frameId }),
      new Promise((resolve) => { timer = setTimeout(resolve, 1000); }),
    ]);
    if (!result) return null;
    for (const entry of result.entries) recordSource(tabId, { ...entry, frameId: frame.frameId });
    return result.video && { ...result.video, frameId: frame.frameId };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function scanTab(tabId) {
  const frames = await chrome.webNavigation.getAllFrames({ tabId });
  const results = await Promise.all((frames || []).map((frame) => scanFrame(tabId, frame)));
  return {
    entries: [...(sourcesByTab.get(tabId)?.values() || [])],
    frames: results.filter(Boolean).sort((a, b) => Number(b.playing) - Number(a.playing)),
  };
}

async function openPlayer(tab, url) {
  if (!sourcesByTab.get(tab.id)?.has(url)) await scanTab(tab.id);
  const source = sourcesByTab.get(tab.id)?.get(url);
  if (!source) return { ok: false, error: '视频源已失效，请重新扫描。' };
  const params = new URLSearchParams({ src: source.url, kind: source.kind });
  await chrome.tabs.create({ url: chrome.runtime.getURL('player.html') + '#' + params, openerTabId: tab.id });
  chrome.tabs.sendMessage(tab.id, { type: 've:pausePageVideo' }, { frameId: source.frameId }).catch(() => {});
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const tab = sender.tab;
  if (tab?.id == null) return;
  if (message?.type === 've:pageUrl') {
    if (recordSource(tab.id, { url: message.url, from: 'hook', frameId: sender.frameId })) notify(tab.id);
    return;
  }
  if (sender.frameId !== 0) return;

  let task;
  if (message?.type === 've:scan') task = scanTab(tab.id);
  if (message?.type === 've:openPlayer') task = openPlayer(tab, message.url);
  if (message?.type === 've:focus' && Number.isInteger(message.frameId)) {
    task = chrome.tabs.sendMessage(tab.id, { type: 've:focusVideo', token: message.token }, { frameId: message.frameId });
  }
  if (!task) return;
  task.then(respond, (error) => respond({ error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => sourcesByTab.delete(tabId));
chrome.webNavigation.onCommitted.addListener(({ frameId, tabId }) => {
  if (frameId === 0) sourcesByTab.delete(tabId);
});

chrome.action.onClicked.addListener(async ({ id: tabId }) => {
  if (tabId == null) return;
  const toggle = () => chrome.tabs.sendMessage(tabId, { type: 've:toggle' }, { frameId: 0 });
  if (await toggle().catch(() => null)) return;
  try {
    const target = { tabId, allFrames: true };
    await chrome.scripting.executeScript({ target, files: ['page-hook.js'], world: 'MAIN' }).catch(() => {});
    await chrome.scripting.executeScript({ target, files: ['content.js'] });
    await toggle();
  } catch (error) {
    console.warn('[VidSrc] 无法在当前页面打开面板', error.message);
  }
});
