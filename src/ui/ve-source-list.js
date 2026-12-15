import { formatTime } from '../lib/shared.js';

const KIND_LABEL = { m3u8: 'HLS', mpd: 'DASH' };
const ORIGIN_LABEL = { dom: '页面', html: '源码', hook: '页面请求', net: '网络' };
const styles = `
    .wrap {
      position: fixed;
      top: 14px;
      right: 14px;
      width: 400px;
      max-width: calc(100vw - 28px);
      max-height: calc(100vh - 28px);
      display: flex;
      flex-direction: column;
      background: rgba(20, 20, 22, 0.97);
      color: #f2f2f2;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 14px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
      font: 13px/1.45 -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
      pointer-events: auto;
      overflow: hidden;
    }
    .hd {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px 14px 10px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }
    .hd h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      flex: 1;
    }
    .hd .sub {
      font-size: 11px;
      color: #9a9a9a;
      font-weight: 400;
    }
    button {
      all: unset;
      cursor: pointer;
    }
    .x {
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 7px;
      color: #bbb;
      font-size: 18px;
      line-height: 1;
    }
    .x:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
    }
    .body {
      overflow: auto;
      padding: 8px;
      flex: 1;
      min-height: 80px;
    }
    .empty {
      padding: 30px 18px;
      text-align: center;
      color: #9b9b9b;
      font-size: 12px;
      line-height: 1.75;
    }
    .sec {
      font-size: 11px;
      color: #808080;
      padding: 8px 10px 4px;
      letter-spacing: 0.04em;
    }
    .item {
      display: flex;
      box-sizing: border-box;
      width: 100%;
      gap: 10px;
      align-items: center;
      padding: 9px 10px;
      border-radius: 10px;
      cursor: pointer;
      border: 1px solid transparent;
    }
    .item:hover, .item:focus-visible {
      background: rgba(255, 255, 255, 0.07);
      border-color: rgba(255, 255, 255, 0.08);
    }
    .kind {
      flex: none;
      width: 42px;
      height: 30px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.03em;
      background: #2c2c30;
      color: #ddd;
    }
    .kind.m3u8 {
      background: #16351f;
      color: #7ee0a1;
    }
    .kind.mp4 {
      background: #3b2a1e;
      color: #ffbf7a;
    }
    .kind.mpd {
      background: #1e2c44;
      color: #8fbaff;
    }
    .main {
      flex: 1;
      min-width: 0;
    }
    .url {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 12px;
      color: #eaeaea;
    }
    .meta {
      display: flex;
      gap: 8px;
      font-size: 11px;
      color: #8f8f8f;
      margin-top: 2px;
    }
    .go {
      flex: none;
      color: #9a9a9a;
      font-size: 12px;
      padding: 4px 8px;
      border-radius: 6px;
    }
    .item:hover .go {
      background: #e5484d;
      color: #fff;
    }
    .ft {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 11px;
      color: #9a9a9a;
    }
    .ft .spacer {
      flex: 1;
    }
    .btn {
      padding: 5px 10px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.09);
      color: #eee;
      font-size: 12px;
    }
    .btn:hover {
      background: rgba(255, 255, 255, 0.18);
    }
    .err {
      color: #ff9a9a;
      padding: 8px 10px;
      font-size: 12px;
    }
`;

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function createSourceList(shadow, { onSelect, onRescan, onClose }) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];

  const root = element('section', 'wrap');
  const header = element('header', 'hd');
  const title = element('h3', '', '视频源 ');
  const count = element('span', 'sub');
  const close = element('button', 'x', '×');
  close.setAttribute('aria-label', '关闭视频源');
  close.addEventListener('click', onClose);
  title.append(count);
  header.append(title, close);

  const body = element('div', 'body');
  const footer = element('footer', 'ft');
  const refresh = element('button', 'btn', '重新扫描');
  refresh.addEventListener('click', onRescan);
  const status = element('span', 'spacer');
  status.setAttribute('role', 'status');
  footer.append(refresh, status);
  root.append(header, body, footer);
  shadow.append(root);

  function item({ kind, label, name, meta, action, source }) {
    const button = element('button', 'item');
    if (source.url) button.title = source.url;
    const main = element('span', 'main');
    main.append(element('span', 'url', name));
    if (meta) main.append(element('span', 'meta', meta));
    button.append(element('span', 'kind ' + kind, label), main, element('span', 'go', action));
    button.addEventListener('click', (event) => {
      if (event.isTrusted) onSelect(source);
    });
    return button;
  }

  return ({ sources, frames, loading, error }) => {
    count.textContent = sources.length + ' 个';
    status.textContent = loading ? '扫描中…' : '';
    const fragment = document.createDocumentFragment();
    if (error) fragment.append(element('div', 'err', error));
    if (!sources.length && !frames.length && !loading && !error) {
      fragment.append(element('div', 'empty', '没有发现视频。先在网页上播放，再重新扫描。'));
    }
    if (sources.length) fragment.append(element('div', 'sec', '网络与页面中发现的视频'));
    for (const source of sources) {
      fragment.append(item({
        kind: source.kind,
        label: KIND_LABEL[source.kind] || source.kind.toUpperCase(),
        name: source.name || source.url,
        meta: source.host + ' · ' + ORIGIN_LABEL[source.from],
        action: '播放',
        source,
      }));
    }
    if (frames.length) fragment.append(element('div', 'sec', '网页播放器'));
    for (const frame of frames) {
      const state = frame.playing ? '正在播放' : '已暂停';
      fragment.append(item({
        kind: 'native',
        label: 'VIDEO',
        name: state + ' · ' + formatTime(frame.currentTime) + ' / ' + formatTime(frame.duration),
        action: '接管',
        source: { frame },
      }));
    }
    body.replaceChildren(fragment);
  };
}
