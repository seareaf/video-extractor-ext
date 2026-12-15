import './ve-video.js';
import { fileName, hostOf } from '../lib/shared.js';

if (location.protocol === 'chrome-extension:') {
  const params = new URLSearchParams(location.hash.slice(1));
  const source = params.has('src')
    ? { url: params.get('src'), kind: params.get('kind') }
    : history.state;

  let url;
  try {
    url = new URL(source?.url);
  } catch {}

  if (url && /^https?:$/.test(url.protocol) && !url.username && !url.password) {
    history.replaceState(source, '', location.pathname);
    const player = document.createElement('ve-video');
    player.title = fileName(url.href) || hostOf(url.href);
    document.title = player.title;
    player.addEventListener('ve-close', async () => {
      const tab = await chrome.tabs.getCurrent();
      if (tab?.id != null) await chrome.tabs.remove(tab.id);
    });
    document.body.append(player);
    player.load(url.href, { kind: source.kind, playing: true });
  } else {
    document.body.append('请从扩展的视频源面板打开播放器。');
  }
}
