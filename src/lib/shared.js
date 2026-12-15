// 视频源提取/播放器扩展 —— 共用工具（无副作用，content / service worker / page 均可引入）

export const MEDIA_RE = /\.(m3u8|mp4|webm|ogg|ogv|mov|m4v|flv|mkv|ts|mpd)(?:$|[?#])/i;
export const HLS_RE = /\.(m3u8|mpd)(?:$|[?#])/i;

export function mediaKind(url) {
  const m = String(url).match(MEDIA_RE);
  return m ? m[1].toLowerCase() : null;
}

/** 过滤广告/防盗链探测等噪声 */
const NOISE = /(^|[/_.-])(ad|ads|adv|adm|advert|preroll|doubleclick|googlesyndication|googletag|banner|thumb|poster|segment|seg|chunk|frag|init)([/_.-]|$)|doubleclick|imasdk|imas|vmap|vast/i;

export function looksLikeVideo(url, contentType = '') {
  if (!url) return false;
  let u;
  try {
    u = new URL(url, 'https://x/');
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const ct = (contentType || '').toLowerCase();
  const byType = /^(video\/|application\/(x-mpegurl|vnd\.apple\.mpegurl|dash\+xml))/.test(ct);
  const kind = mediaKind(u.href);
  if (!byType && !kind) return false;
  // 分片类（ts/m4s/mp4 分片）不作为“源”单独展示，除非没有别的候选
  if (!byType && /\.(ts)$/i.test(u.pathname)) return false;
  if (NOISE.test(u.pathname + (u.search || '')) && !/\.(m3u8|mpd|mp4|flv|webm)(?:$|[?#])/i.test(u.href)) return false;
  return true;
}

export function isHls(url) {
  return /\.m3u8(?:$|[?#])/i.test(url) || /mpegurl/i.test(url);
}

export function fileName(url) {
  try {
    const u = new URL(url, 'https://x/');
    const n = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    return n.length > 60 ? n.slice(-60) : n;
  } catch {
    return '';
  }
}

export function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** 宽松提取文本中出现的媒体 URL（含 JSON 里转义过的 \/ 和 \\u002F） */
export function scanText(text, base = '') {
  if (!text || text.length > 4_000_000) text = String(text || '').slice(0, 4_000_000);
  const src = text
    .replace(/\\u002[fF]/g, '/')
    .replace(/\\u003[aA]/g, ':')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&');
  const out = new Set();
  const re = /(?:https?:)?\/\/[^\s'"<>\\`(){}|^]+?\.(?:m3u8|mpd|mp4|flv|webm|ogg|mov|m4v|mkv)(?:\?[^\s'"<>\\`(){}|^]*)?/gi;
  let m;
  while ((m = re.exec(src))) {
    let url = m[0];
    if (url.startsWith('//')) url = (/http:\/\//i.test(src.slice(0, 2000)) ? 'http:' : 'https:') + url;
    url = url.replace(/[,;]+$/, '');
    if (looksLikeVideo(url)) out.add(url);
  }
  // 站内相对路径
  const re2 = /["']([^"'\s<>]+?\.(?:m3u8|mp4|flv|webm|ogg|mov|m4v|mkv)(?:\?[^"'\s<>]*)?)["']/gi;
  while ((m = re2.exec(src))) {
    const p = m[1];
    if (/^(https?:)?\/\//i.test(p) || p.startsWith('blob:') || p.startsWith('data:')) continue;
    const abs = resolveUrl(base, p);
    if (abs && looksLikeVideo(abs)) out.add(abs);
  }
  return [...out];
}

export function resolveUrl(base, p) {
  try {
    return new URL(p, base || undefined).href;
  } catch {
    return null;
  }
}

/** 判断两个 URL 是否指向同一媒体内容的粗略判据（用于去重） */
export function dedupeKey(url) {
  try {
    const u = new URL(url);
    return u.host + u.pathname.replace(/\/+$/, '') + (u.search ? '' : '');
  } catch {
    return url;
  }
}

export function formatTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export const MSG = {
  GET_SOURCES: 've:getSources',
  SOURCES_UPDATED: 've:sourcesUpdated',
  NET_VIDEO: 've:netVideo',
  START_SNIFF: 've:startSniff',
  STOP_SNIFF: 've:stopSniff',
  PING: 've:ping',
};