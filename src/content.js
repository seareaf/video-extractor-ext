import { MEDIA_RE, scanText } from './lib/shared.js';
import { focusVideo } from './player/native-focus.js';
import { initPanel } from './ui.js';

function scanSources() {
  const found = new Map();
  const attrs = ['data-src', 'data-url', 'data-video', 'data-m3u8', 'data-hls', 'data-playurl', 'data-config'];
  const selector = ['video', 'source', 'audio', ...attrs.map((attr) => `[${attr}]`)].join(',');
  const add = (value, from) => {
    if (!value) return;
    try {
      const url = new URL(value, document.baseURI).href;
      if (/^https?:/i.test(url) && MEDIA_RE.test(url) && !found.has(url)) found.set(url, { url, from });
    } catch {}
  };
  for (const el of document.querySelectorAll(selector)) {
    add(el.currentSrc || el.src, 'dom');
    for (const attr of attrs) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      if (attr !== 'data-config') add(value, 'dom');
      for (const url of scanText(value, document.baseURI)) add(url, 'dom');
    }
  }
  for (const url of scanText(document.documentElement?.outerHTML, document.baseURI)) add(url, 'html');
  return [...found.values()];
}

function pickVideo() {
  let best = null;
  let bestScore = -1;
  for (const video of document.querySelectorAll('video')) {
    if (!video.currentSrc && !video.srcObject && !video.getAttribute('src') && !video.querySelector('source[src]')) continue;
    const { width, height } = video.getBoundingClientRect();
    const size = Math.min(width, 3000) * Math.min(height, 3000);
    const score = size * (video.paused ? 1 : 4) * (video.readyState >= 2 ? 2 : 1);
    if (score > bestScore) {
      bestScore = score;
      best = video;
    }
  }
  return best;
}

function init() {
  const tokens = new WeakMap();
  let scannedVideo = null;
  const tokenFor = (video) => {
    if (!tokens.has(video)) tokens.set(video, Math.random().toString(36).slice(2));
    return tokens.get(video);
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (data?.source !== '__VE_HOOK__' || data.type !== 'url' || typeof data.url !== 'string') return;
    if (!/^https?:/i.test(data.url) || !MEDIA_RE.test(data.url)) return;
    chrome.runtime.sendMessage({ type: 've:pageUrl', url: data.url }).catch(() => {});
  });

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === 've:scanFrame') {
      const video = pickVideo();
      scannedVideo = video;
      respond({
        entries: scanSources(),
        video: video && {
          hasVideo: true,
          token: tokenFor(video),
          playing: !video.paused && !video.ended,
          currentTime: video.currentTime,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
          videoUrl: video.currentSrc || video.src || '',
        },
      });
    }

    if (message?.type === 've:focusVideo') {
      const video = scannedVideo;
      if (!video?.isConnected || tokenFor(video) !== message.token) {
        respond({ ok: false, error: '网页中的视频已切换，请重新扫描。' });
        return;
      }
      try {
        focusVideo(video);
        respond({ ok: true });
      } catch {
        respond({ ok: false, error: '无法在当前网页中展开视频。' });
      }
    }

    if (message?.type === 've:pausePageVideo') pickVideo()?.pause();
  });

  if (window === window.top) initPanel();
}

if (globalThis.chrome?.runtime?.id && !globalThis.__vidsrcContentActive) {
  globalThis.__vidsrcContentActive = true;
  init();
}
