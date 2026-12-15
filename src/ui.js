import { createSourceList } from './ui/ve-source-list.js';
import { fileName, hostOf } from './lib/shared.js';

const KIND_RANK = { m3u8: 0, mp4: 1, webm: 2, ogg: 3, ogv: 3, mov: 4, m4v: 4, mkv: 5, mpd: 6, flv: 7 };
const state = { sources: [], frames: [], loading: false, error: '' };
let host;
let render;
let refreshTimer;
let scanId = 0;

function mount() {
  if (host?.isConnected) return;
  host = document.createElement('div');
  host.id = '__vidsrc_ui__';
  host.style.cssText = 'all:initial;display:none;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483646';
  const shadow = host.attachShadow({ mode: 'open' });
  render = createSourceList(shadow, { onSelect: selectSource, onRescan: runScan, onClose: hidePanel });
  render(state);
  document.documentElement.append(host);
}

function hidePanel() {
  host.style.display = 'none';
}

function buildSourceList(entries) {
  return entries
    .filter(({ kind }) => kind && kind !== 'blob' && kind !== 'ts')
    .map(({ url, kind, from }) => ({ url, kind, from, host: hostOf(url), name: fileName(url) }))
    .sort((a, b) => (KIND_RANK[a.kind] ?? 8) - (KIND_RANK[b.kind] ?? 8));
}

async function runScan() {
  clearTimeout(refreshTimer);
  const id = ++scanId;
  state.loading = true;
  state.error = '';
  render(state);
  try {
    const result = await chrome.runtime.sendMessage({ type: 've:scan' });
    if (id !== scanId) return;
    if (!result || result.error) throw new Error(result?.error || '扩展后台未响应，请重新加载扩展后刷新网页。');
    state.sources = buildSourceList(result.entries);
    state.frames = result.frames;
  } catch (error) {
    if (id === scanId) state.error = `扫描失败：${error.message}`;
  } finally {
    if (id === scanId) {
      state.loading = false;
      render(state);
    }
  }
}

async function selectSource(item) {
  state.error = '';
  try {
    const message = item.frame
      ? { type: 've:focus', frameId: item.frame.frameId, token: item.frame.token }
      : { type: 've:openPlayer', url: item.url };
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error || '请重新扫描后再试。');
    hidePanel();
  } catch (error) {
    state.error = `无法打开播放器：${error.message}`;
    render(state);
  }
}

export function initPanel() {
  mount();
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === 've:toggle') {
      mount();
      if (host.style.display === 'none') {
        host.style.display = 'block';
        runScan();
      } else {
        hidePanel();
      }
      respond({ ok: true });
    }
    if (message?.type === 've:sourcesUpdated' && host?.style.display === 'block') {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(runScan, 350);
    }
  });
}
