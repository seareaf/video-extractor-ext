// 独立播放器的画面、进度条、键盘快捷键和鼠标按钮。
import { css, html, LitElement } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import Hls from 'hls.js';
import { formatTime, hostOf, isHls } from '../lib/shared.js';
import { RATE_STEPS, SEEK_SECONDS, seekVideo, stepRate } from './shortcuts.js';

const ICON = {
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  back10: '<path d="M11 18V6l-8.5 6z"/><path d="M21 18V6l-8.5 6z"/>',
  fwd10: '<path d="M13 6v12l8.5-6z"/><path d="M3 6v12l8.5-6z"/>',
  volume: '<path d="M3 9v6h4l5 5V4L7 9H3z"/><path d="M16.5 8.5c1 .9 1.5 2.1 1.5 3.5s-.5 2.6-1.5 3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19 6c1.7 1.6 2.6 3.6 2.6 6s-.9 4.4-2.6 6" fill="none" stroke="currentColor" stroke-width="2"/>',
  mute: '<path d="M3 9v6h4l5 5V4L7 9H3z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2"/>',
  gear: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9 4c0 .6-.05 1.1-.14 1.66l2.03 1.58-2 3.46-2.39-.96c-.84.72-1.81 1.28-2.87 1.64L15.2 23h-6.4l-.43-2.62c-1.06-.36-2.03-.92-2.87-1.64l-2.39.96-2-3.46 2.03-1.58A9.9 9.9 0 0 1 3 12c0-.57.05-1.12.14-1.66L1.11 8.76l2-3.46 2.39.96A9.6 9.6 0 0 1 8.37 4.6L8.8 2h6.4l.43 2.62c1.06.36 2.03.92 2.87 1.64l2.39-.96 2 3.46-2.03 1.58c.09.54.14 1.09.14 1.66z"/>',
  pip: '<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="10" width="8" height="7" rx="1"/>',
  pipOff: '<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/><rect x="12" y="10" width="8" height="7" rx="1" opacity=".4"/><path d="M3 3l18 18" fill="none" stroke="currentColor" stroke-width="2"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2"/>',
  exitFull: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2"/>',
  copy: '<path d="M8 8V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="8" width="13" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>',
  open: '<path d="M14 3h7v7M21 3l-9 9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" fill="none" stroke="currentColor" stroke-width="2"/>',
};

const icon = (name, cls = '') =>
  html`<svg class=${cls} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${unsafeSVG(ICON[name] || '')}</svg>`;

export class VeVideo extends LitElement {
  static properties = {
    src: { type: String },
    title: { type: String },
    _playing: { state: true },
    _current: { state: true },
    _duration: { state: true },
    _buffered: { state: true },
    _volume: { state: true },
    _muted: { state: true },
    _rate: { state: true },
    _full: { state: true },
    _showUi: { state: true },
    _menu: { state: true },
    _hint: { state: true },
    _error: { state: true },
    _engine: { state: true },
    _pip: { state: true },
    _levels: { state: true },
    _currentLevel: { state: true },
    _pending: { state: true },
  };

  static styles = css`
    :host {
      all: initial;
      position: fixed;
      inset: 0;
      display: block;
      z-index: 2147483647;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
      color: #fff;
      --ve-accent: #ff4a3d;
    }
    .stage {
      position: absolute;
      inset: 0;
      background: #000;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    video {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #000;
      outline: none;
    }
    .ui {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 1;
      transition: opacity .28s ease;
      background: linear-gradient(180deg, rgba(0,0,0,.55) 0, rgba(0,0,0,0) 80px),
                  linear-gradient(0deg, rgba(0,0,0,.72) 0, rgba(0,0,0,0) 128px);
    }
    .ui.hide { opacity: 0; }
    .ui.hide .bar, .ui.hide .top { pointer-events: none; }
    .top {
      position: absolute;
      top: 0; left: 0; right: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      pointer-events: auto;
    }
    .title {
      flex: 1;
      min-width: 0;
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-shadow: 0 1px 2px rgba(0,0,0,.6);
    }
    .chip {
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(255,255,255,.16);
      color: #eee;
      white-space: nowrap;
    }
    button.ic {
      all: unset;
      cursor: pointer;
      width: 34px; height: 34px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      color: #fff;
      flex: none;
    }
    button.ic:hover { background: rgba(255,255,255,.16); }
    button.ic svg, a.ic svg { width: 22px; height: 22px; }
    a.ic { all: unset; cursor: pointer; width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; color: #fff; flex: none; box-sizing: border-box; }
    a.ic:hover { background: rgba(255,255,255,.16); }
    .bar {
      position: absolute;
      left: 0; right: 0; bottom: 0;
      height: 46px;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 10px;
      pointer-events: auto;
      user-select: none;
    }
    .time {
      font-variant-numeric: tabular-nums;
      font-size: 12px;
      min-width: 44px;
      text-align: center;
      opacity: .92;
      white-space: nowrap;
    }
    .progress {
      flex: 1;
      height: 22px;
      position: relative;
      display: flex;
      align-items: center;
      cursor: pointer;
      touch-action: none;
    }
    .track {
      position: relative;
      width: 100%;
      height: 4px;
      border-radius: 2px;
      background: rgba(255,255,255,.26);
      transition: height .12s ease;
    }
    .progress:hover .track, .progress.drag .track { height: 6px; }
    .buffer, .played {
      position: absolute;
      left: 0; top: 0; bottom: 0;
      border-radius: inherit;
    }
    .buffer { background: rgba(255,255,255,.4); }
    .played { background: var(--ve-accent); }
    .knob {
      position: absolute;
      top: 50%;
      width: 13px; height: 13px;
      margin: -6.5px 0 0 -6.5px;
      border-radius: 50%;
      background: var(--ve-accent);
      box-shadow: 0 0 0 3px rgba(0,0,0,.25);
      opacity: 0;
      transition: opacity .12s;
      pointer-events: none;
    }
    .progress:hover .knob, .progress.drag .knob { opacity: 1; }
    .timeline {
      position: absolute;
      bottom: 24px;
      transform: translateX(-50%);
      background: rgba(0,0,0,.82);
      border-radius: 4px;
      padding: 2px 7px;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      white-space: nowrap;
    }
    .center {
      position: absolute;
      left: 50%; top: 50%;
      transform: translate(-50%, -50%);
      width: 78px; height: 78px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0,0,0,.38);
      backdrop-filter: blur(2px);
      transition: transform .18s ease, opacity .18s ease;
      pointer-events: none;
    }
    .center.pop { transform: translate(-50%, -50%) scale(1.12); }
    .center svg { width: 42px; height: 42px; }
    .center.small { width: 56px; height: 56px; }
    .center.small svg { width: 30px; height: 30px; }
    .hint {
      position: absolute;
      left: 50%; top: 50%;
      transform: translate(-50%, -50%);
      background: rgba(0,0,0,.72);
      border-radius: 12px;
      padding: 14px 20px;
      font-size: 15px;
      display: flex;
      align-items: center;
      gap: 10px;
      pointer-events: none;
      white-space: nowrap;
    }
    .rate { flex: none; padding: 0 8px; font-size: 12px; font-weight: 600; }
    .menu {
      position: absolute;
      right: 12px;
      bottom: 54px;
      min-width: 190px;
      max-height: 60vh;
      overflow: auto;
      background: rgba(24,24,24,.96);
      border: 1px solid rgba(255,255,255,.1);
      border-radius: 10px;
      padding: 6px;
      pointer-events: auto;
      box-shadow: 0 12px 40px rgba(0,0,0,.55);
      scrollbar-width: thin;
    }
    .menu .hd { font-size: 11px; opacity: .55; padding: 6px 10px 4px; letter-spacing: .04em; }
    .menu button {
      all: unset;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 13px;
    }
    .menu button:hover { background: rgba(255,255,255,.12); }
    .menu button.on { color: var(--ve-accent); font-weight: 600; }
    .vol {
      width: 0;
      overflow: hidden;
      transition: width .18s ease, opacity .18s;
      display: flex;
      align-items: center;
      opacity: 0;
    }
    .vol.show { width: 84px; opacity: 1; }
    .vol input {
      width: 78px;
      accent-color: var(--ve-accent);
    }
    .err {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 10px;
      text-align: center;
      padding: 24px;
      background: rgba(0,0,0,.86);
      pointer-events: auto;
    }
    .err h3 { margin: 0; font-size: 16px; }
    .err p { margin: 0; opacity: .72; max-width: 640px; word-break: break-all; font-size: 12px; }
    .err .row { display: flex; gap: 10px; margin-top: 6px; }
    .err button {
      all: unset;
      cursor: pointer;
      padding: 8px 16px;
      border-radius: 8px;
      background: rgba(255,255,255,.14);
      font-size: 13px;
    }
    .err button:hover { background: rgba(255,255,255,.24); }
    .err button.primary { background: var(--ve-accent); }
    .loading {
      position: absolute;
      left: 50%; top: 50%;
      width: 46px; height: 46px;
      margin: -23px 0 0 -23px;
      border: 3px solid rgba(255,255,255,.2);
      border-top-color: #fff;
      border-radius: 50%;
      animation: spin .8s linear infinite;
      pointer-events: none;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    ::selection { background: var(--ve-accent); }
  `;

  constructor() {
    super();
    this._playing = false;
    this._current = 0;
    this._duration = 0;
    this._buffered = 0;
    this._volume = 1;
    this._muted = false;
    this._rate = 1;
    this._full = false;
    this._showUi = true;
    this._menu = null;
    this._hint = null;
    this._error = null;
    this._videoEl = null;
    this._hls = null;
    this._idleTimer = null;
    this._pending = null;
    this._onKey = this._onKey.bind(this);
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('keydown', this._onKey, true);
    document.addEventListener('fullscreenchange', this._onFsChange);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this._onKey, true);
    document.removeEventListener('fullscreenchange', this._onFsChange);
    clearTimeout(this._idleTimer);
    clearTimeout(this._hintTimer);
    this._destroyHls();
    this._videoEl?.pause();
  }

  firstUpdated() {
    this._videoEl = this.shadowRoot.querySelector('video');
    this.#attach();
  }

  updated(changed) {
    if (changed.has('src') && this.src && this.src !== this._loadedSrc) this.load(this.src, this._pending);
  }

  // ---------- 加载 ----------
  #attach() {
    const v = this._videoEl;
    if (!v) return;
    const upd = () => this.#sync();
    for (const ev of ['play', 'playing', 'pause', 'ended', 'waiting', 'canplay', 'loadedmetadata', 'durationchange', 'progress', 'volumechange', 'ratechange', 'enterpictureinpicture', 'leavepictureinpicture', 'error', 'seeked']) {
      v.addEventListener(ev, upd);
    }
    v.addEventListener('error', () => {
      if (v.error && !this._error) {
        this._error = v.error.code === 4 ? '浏览器无法读取此视频源或不支持其格式。' : '视频加载失败，请重试。';
      }
    });
    v.addEventListener('timeupdate', () => {
      this._current = v.currentTime;
      if (v.buffered.length) this._buffered = v.buffered.end(v.buffered.length - 1);
    });
  }

  #sync() {
    const v = this._videoEl;
    if (!v) return;
    this._playing = !v.paused && !v.ended;
    this._current = v.currentTime || 0;
    this._duration = Number.isFinite(v.duration) ? v.duration : 0;
    this._volume = v.volume;
    this._muted = v.muted;
    this._rate = v.playbackRate;
    this._pip = !!document.pictureInPictureElement;
    if (v.paused) this._showUi = true;
  }

  /** 供外部（播放列表）调用：切换视频 */
  load(src, { playing = false, startAt = 0, kind } = {}) {
    this.src = src;
    this._kind = kind;
    this._error = null;
    this._pending = { playing, startAt, kind };
    const v = this._videoEl;
    if (!v) return;
    this._loadedSrc = src;
    this._levels = [];
    this._currentLevel = -1;
    this._destroyHls();
    this._buffered = 0;
    this._engine = 'native';
    v.removeAttribute('src');
    v.load();
    if (kind === 'mpd' || kind === 'flv') {
      this._error = '内置播放器暂不支持此格式。可以返回原网页接管播放器。';
      return;
    }
    if (kind === 'm3u8' || isHls(src) || /format=m3u8/i.test(src)) {
      if (!Hls.isSupported()) {
        if (v.canPlayType('application/vnd.apple.mpegurl')) {
          v.src = src;
          this._applyPending();
        } else {
          this._error = '当前浏览器无法播放 HLS。';
        }
        return;
      }
      this._engine = 'hls.js';
      const hls = new Hls({ enableWorker: false, lowLatencyMode: true, backBufferLength: 90 });
      this._hls = hls;
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          this._error = `HLS 播放失败：${data.details || data.type}`;
          this._pending = null;
          hls.stopLoad();
        }
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        this._levels = hls.levels.map((l) => l.height || l.bitrate);
        this._currentLevel = hls.autoLevelEnabled ? -1 : hls.currentLevel;
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, () => {
        this._levels = hls.levels.map((l) => l.height || l.bitrate);
        this._currentLevel = hls.autoLevelEnabled ? -1 : hls.currentLevel;
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => this._applyPending());
      hls.loadSource(src);
      hls.attachMedia(v);
    } else {
      this._engine = 'native';
      v.src = src;
      this._applyPending();
    }
  }

  _applyPending() {
    const v = this._videoEl;
    const p = this._pending;
    if (!v || !p) return;
    if (p.startAt > 0) {
      v.addEventListener('loadedmetadata', () => (v.currentTime = p.startAt), { once: true });
      if (v.readyState >= 1) v.currentTime = p.startAt;
    }
    if (p.playing) v.play().catch(() => {});
    this._pending = null;
  }

  _destroyHls() {
    try {
      this._hls?.destroy();
    } catch {}
    this._hls = null;
  }

  // ---------- 播放控制 ----------
  toggle() {
    const v = this._videoEl;
    if (!v) return;
    if (v.paused || v.ended) v.play().catch(() => {});
    else v.pause();
    this._pulseUi();
  }

  seekBy(delta) {
    const v = this._videoEl;
    if (!v) return;
    seekVideo(v, delta);
    this._flash(`${delta > 0 ? '+' : ''}${Math.round(delta)}s`);
  }

  setRate(r) {
    const v = this._videoEl;
    if (!v) return;
    v.playbackRate = r;
    this._flash(`倍速 ${r}×`);
    this._rate = r;
    this._pulseUi();
  }

  setVolume(v) {
    const el = this._videoEl;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, v));
    el.muted = el.volume === 0;
  }

  toggleMute() {
    const el = this._videoEl;
    if (!el) return;
    el.muted = !el.muted;
  }

  async toggleFullscreen() {
    const host = this;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await host.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      try {
        this._videoEl?.webkitEnterFullscreen?.();
      } catch {}
    }
  }

  async togglePip() {
    const v = this._videoEl;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled) await v.requestPictureInPicture();
    } catch (e) {
      this._flash('画中画不可用（受该网站的权限策略限制）');
    }
  }

  // ---------- UI 闪现 ----------
  _pulseUi() {
    this._showUi = true;
    clearTimeout(this._idleTimer);
    this._idleTimer = setTimeout(() => {
      if (this._playing && !this._menu) this._showUi = false;
    }, 2400);
  }

  _flash(text) {
    this._hint = text;
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => {
      this._hint = null;
    }, 900);
  }

  _onFsChange = () => {
    this._full = !!document.fullscreenElement;
    this._pulseUi();
  };

  // ---------- 键盘（主流播放器习惯） ----------
  _onKey(e) {
    if (this._menu && e.key === 'Escape') {
      this._menu = null;
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && !document.fullscreenElement) {
      this.dispatchEvent(new CustomEvent('ve-close', { bubbles: true, composed: true }));
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    const target = e.composedPath?.()[0] || e.target;
    if (target && target !== this.shadowRoot && typeof target.tagName === 'string') {
      const tag = target.tagName;
      const editable = target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (editable) return;
    }
    const key = e.key.toLowerCase();
    const seconds = SEEK_SECONDS[key];
    const rateDirection = RATE_STEPS[key];
    if (seconds || rateDirection) {
      e.preventDefault();
      e.stopPropagation();
      if (seconds) this.seekBy(seconds);
      else this.setRate(stepRate(this._rate, rateDirection));
      return;
    }

    const map = {
      ' ': 'toggle', k: 'toggle', enter: 'toggle',
      j: () => this.seekBy(-10), l: () => this.seekBy(10),
      m: 'toggleMute',
      f: 'toggleFullscreen',
      p: 'togglePip',
      0: () => { this._videoEl.currentTime = 0; },
    };
    const act = map[key] ?? (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(key) ? () => this.seekToRatio(Number(key) / 10) : null);
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof act === 'function') act();
    else this[act]();
  }

  seekToRatio(r) {
    const v = this._videoEl;
    if (v && Number.isFinite(v.duration)) v.currentTime = v.duration * Math.max(0, Math.min(1, r));
  }

  // ---------- 进度条拖动 ----------
  _barDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const bar = this.shadowRoot.querySelector('.progress');
    bar.classList.add('drag');
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {}
    this._dragging = true;
    this.#barSeek(e);
  };
  _barMove = (e) => {
    const bar = this.shadowRoot.querySelector('.progress');
    const r = bar?.getBoundingClientRect();
    if (!r) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    this._hoverRatio = ratio;
    if (this._dragging) this.#barSeek(e);
    this.requestUpdate();
  };
  _barUp = (e) => {
    const bar = this.shadowRoot.querySelector('.progress');
    bar?.classList.remove('drag');
    if (this._dragging) this.#barSeek(e);
    this._dragging = false;
  };
  _barClick = (e) => {
    if (!this._dragging) this.#barSeek(e);
  };
  _barLeave = () => {
    this._hoverRatio = null;
    this.requestUpdate();
  };
  #barSeek(e) {
    const bar = this.shadowRoot.querySelector('.progress');
    const r = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const v = this._videoEl;
    if (v && Number.isFinite(v.duration)) {
      v.currentTime = v.duration * ratio;
      this._current = v.currentTime;
    }
  }

  // ---------- 渲染 ----------
  render() {
    const v = this._videoEl;
    const dur = this._duration || 0;
    const cur = this._current || 0;
    const pct = dur ? (cur / dur) * 100 : 0;
    const buf = dur ? Math.min(100, (this._buffered / dur) * 100) : 0;
    const uiHidden = !this._showUi && !this._menu;
    return html`
      <div class="stage" @mousemove=${() => this._pulseUi()} @mouseleave=${() => this._playing && !this._menu && (this._showUi = false)}>
        <video playsinline preload="metadata"></video>

        ${this._error
          ? html`<div class="err" @pointerdown=${(e) => e.stopPropagation()}>
              <h3>无法播放</h3>
              <p>${this._error}</p>
              <p>${this.src}</p>
              <div class="row">
                <button class="primary" @click=${() => this.load(this.src, { playing: true, kind: this._kind })}>重试</button>
                <button @click=${() => this._copy(this.src)}>复制地址</button>
                <button @click=${() => this.dispatchEvent(new CustomEvent('ve-close', { bubbles: true, composed: true }))}>关闭</button>
              </div>
            </div>`
          : null}

        ${!this._error && !this._playing && cur === 0 && !this._duration ? html`<div class="loading"></div>` : null}

        <div class="ui ${uiHidden ? 'hide' : ''}">
          <div class="top">
            <div class="title" title=${this.title || ''}>${this.title || fileNameShort(this.src)}</div>
            ${this._engine === 'hls.js' ? html`<span class="chip">HLS</span>` : null}
            <button class="ic" title="复制视频地址" @click=${() => this._copy(this.src)}>${icon('copy')}</button>
            <a class="ic" title="在新标签页打开源地址" href=${this.src || '#'} target="_blank" rel="noopener noreferrer">${icon('open')}</a>
            <button class="ic" title="关闭播放器（Esc）" @click=${() => this.dispatchEvent(new CustomEvent('ve-close', { bubbles: true, composed: true }))}>${icon('close')}</button>
          </div>

          ${this._hint ? html`<div class="hint">${this._hint}</div>` : null}

          ${this._playing ? null : html`<div class="center ${this._playing ? '' : 'pop'}" @pointerdown=${(e) => { e.stopPropagation(); this.toggle(); }}>${icon('play')}</div>`}

          ${this._menu ? this.#renderMenu() : null}

          <div class="bar">
            <button class="ic" title="播放/暂停（空格）" @click=${() => this.toggle()}>${icon(this._playing ? 'pause' : 'play')}</button>
            <div class="time">${formatTime(cur)}</div>
            <div class="progress" @pointerdown=${this._barDown} @pointermove=${this._barMove} @pointerup=${this._barUp} @pointercancel=${this._barUp} @click=${this._barClick} @pointerleave=${this._barLeave}>
              <div class="track">
                <div class="buffer" style="width:${buf}%"></div>
                <div class="played" style="width:${pct}%"></div>
                <div class="knob" style="left:${pct}%"></div>
              </div>
              ${this._hoverRatio != null && dur
                ? html`<div class="timeline" style="left:${this._hoverRatio * 100}%">${formatTime(dur * this._hoverRatio)}</div>`
                : null}
            </div>
            <div class="time">${dur ? formatTime(dur) : '--:--'}</div>
            <button class="ic" title="快退 10 秒（Z / ↓ / J）" @click=${() => this.seekBy(-10)}>${icon('back10')}</button>
            <button class="ic" title="快进 10 秒（X / ↑ / L）" @click=${() => this.seekBy(10)}>${icon('fwd10')}</button>
            <div style="position:relative;display:flex;align-items:center" @mouseenter=${() => (this._volShow = true)} @mouseleave=${() => (this._volShow = false)}>
              <button class="ic" title="静音（M）" @click=${() => this.toggleMute()}>${icon(this._muted || this._volume === 0 ? 'mute' : 'volume')}</button>
              <div class="vol ${this._volShow ? 'show' : ''}">
                <input type="range" min="0" max="1" step="0.01" .value=${this._muted ? 0 : this._volume} @input=${(e) => this.setVolume(Number(e.target.value))} />
              </div>
            </div>
            <span class="rate" title="S 减速 0.1×，D 加速 0.1×">${this._rate}×</span>
            ${this._levels?.length || this._subtitleCount()
              ? html`<button class="ic" title="清晰度 / 字幕" @click=${() => (this._menu = this._menu ? null : 'settings')}>${icon('gear')}</button>`
              : null}
            <button class="ic" title="画中画（P）" @click=${() => this.togglePip()}>${icon(this._pip ? 'pipOff' : 'pip')}</button>
            <button class="ic" title="全屏（F）" @click=${() => this.toggleFullscreen()}>${icon(this._full ? 'exitFull' : 'full')}</button>
          </div>
        </div>
      </div>
    `;
  }

  _subtitleCount() {
    try {
      return this._hls?.subtitleTracks?.length || 0;
    } catch {
      return 0;
    }
  }

  #renderMenu() {
    const tracks = [];
    try {
      for (const t of this._hls?.subtitleTracks || []) tracks.push({ label: t.name || t.lang || '字幕' });
    } catch {}
    const levels = this._levels || [];
    return html`
      <div class="menu" @pointerdown=${(e) => e.stopPropagation()}>
        ${levels.length
          ? html`
              <div class="hd">清晰度</div>
              <button class=${this._currentLevel === -1 ? 'on' : ''} @click=${() => this.#setLevel(-1)}>自动 ${this._currentLevel === -1 ? '✓' : ''}</button>
              ${levels.map((h, i) =>
                h == null
                  ? null
                  : html`<button class=${this._currentLevel === i ? 'on' : ''} @click=${() => this.#setLevel(i)}>
                      ${typeof h === 'number' && h < 64 ? `${Math.round(h / 1000)} kbps` : `${h}p`}${this._currentLevel === i ? ' ✓' : ''}
                    </button>`,
              )}`
          : null}
        ${tracks.length
          ? html`<div class="hd">字幕</div>
              <button @click=${() => this.#setSubtitle(-1)}>关闭字幕</button>
              ${tracks.map((t, i) => html`<button @click=${() => this.#setSubtitle(i)}>${t.label}</button>`)}`
          : null}
      </div>
    `;
  }

  #setLevel(i) {
    if (this._hls) {
      this._hls.currentLevel = i;
      this._currentLevel = i;
    }
    this._menu = null;
  }

  #setSubtitle(i) {
    if (this._hls) this._hls.subtitleTrack = i;
    this._menu = null;
  }

  async _copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      this._flash('已复制到剪贴板');
    } catch {
      this._flash('复制失败');
    }
  }

  playbackState() {
    const v = this._videoEl;
    if (!v) return null;
    return { paused: v.paused, currentTime: v.currentTime, duration: v.duration, src: this.src };
  }
}

function fileNameShort(src) {
  try {
    const u = new URL(src);
    const n = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    return `${hostOf(src)} ${n ? '· ' + n.slice(0, 40) : ''}`;
  } catch {
    return src;
  }
}

customElements.define('ve-video', VeVideo);
