// 注入到页面的 MAIN world（document_start）：抓取由播放器 JS 构造、无法从 DOM 里看到的媒体地址。
// - 拦截 HTMLMediaElement.src / <source>.src 的赋值（可捕获 blob: 地址，供内部兜底播放）
// - 拦截 fetch / XHR，扫描响应体中的 m3u8/mp4 链接（常见于播放接口返回 JSON）
// 结果通过 window.postMessage 交给 content script，再转发给 background 汇总。
(() => {
  const TAG = '__VE_HOOK__';
  if (window[TAG]) return;
  window[TAG] = true;

  const MEDIA_RE = /\.(m3u8|mp4|flv|webm|ogg|mov|m4v|mkv|mpd)(?:$|[?#])/i;
  const abs = (u) => {
    try {
      return new URL(u, location.href).href;
    } catch {
      return null;
    }
  };
  const post = (url, via, extra) => {
    if (!url) return;
    const full = abs(url);
    if (!full) return;
    if (!/^(blob:|https?:)/i.test(full)) return;
    if (!full.startsWith('blob:') && !MEDIA_RE.test(full)) return;
    window.postMessage({ source: TAG, type: 'url', url: full, via, extra: extra || null }, '*');
  };

  // --- HTMLMediaElement.src ---
  try {
    const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    if (desc && desc.set) {
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set(v) {
          try {
            post(String(v), 'media-src', { tag: this.tagName?.toLowerCase(), blob: String(v).startsWith('blob:') });
          } catch {}
          return desc.set.call(this, v);
        },
      });
    }
  } catch {}

  // --- <source src> ---
  try {
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLSourceElement.prototype, 'src');
    if (srcDesc && srcDesc.set) {
      Object.defineProperty(HTMLSourceElement.prototype, 'src', {
        configurable: true,
        enumerable: srcDesc.enumerable,
        get: srcDesc.get,
        set(v) {
          post(String(v), 'source-el');
          return srcDesc.set.call(this, v);
        },
      });
    }
  } catch {}

  // --- setAttribute('src') ---
  try {
    const orig = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (typeof name === 'string' && name.toLowerCase() === 'src' && /^(video|source|audio|track)$/i.test(this.tagName || '')) {
        post(String(value), 'setAttribute');
      }
      return orig.call(this, name, value);
    };
  } catch {}

  // --- fetch（扫描 m3u8/json 响应） ---
  try {
    const origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function (...args) {
        const p = origFetch.apply(this, args);
        try {
          const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
          if (MEDIA_RE.test(reqUrl)) post(reqUrl, 'fetch');
          p.then((res) => {
            try {
              const ct = res.headers.get('content-type') || '';
              const u = res.url || reqUrl;
              if (MEDIA_RE.test(u) || /video|mpegurl|dash|json|text\/plain/i.test(ct)) {
                res
                  .clone()
                  .text()
                  .then((t) => {
                    if (!t || t.length > 3_000_000) return;
                    if (/mpegurl|json|text\/plain/i.test(ct) || MEDIA_RE.test(u)) {
                      if (MEDIA_RE.test(u)) post(u, 'fetch');
                      postInText(t, u);
                    }
                  })
                  .catch(() => {});
              }
            } catch {}
          }).catch(() => {});
        } catch {}
        return p;
      };
    }
  } catch {}

  // --- XHR ---
  try {
    const XO = XMLHttpRequest.prototype.open;
    const SS = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
    XMLHttpRequest.prototype.open = function (m, u, ...rest) {
      this.__veUrl = u;
      if (MEDIA_RE.test(String(u))) post(String(u), 'xhr');
      return XO.call(this, m, u, ...rest);
    };
    const origAdd = XMLHttpRequest.prototype.addEventListener;
    XMLHttpRequest.prototype.addEventListener = function (type, fn, ...rest) {
      if (type === 'load' && typeof fn === 'function') {
        const self = this;
        const wrapped = function (...a) {
          try {
            const t = SS && SS.get ? SS.get.call(self) : self.responseText;
            if (t && t.length < 3_000_000) postInText(t, self.responseURL || self.__veUrl || location.href);
          } catch {}
          return fn.apply(this, a);
        };
        return origAdd.call(this, type, wrapped, ...rest);
      }
      return origAdd.call(this, type, fn, ...rest);
    };
  } catch {}

  function postInText(text, base) {
    const s = String(text)
      .replace(/\\u002[fF]/g, '/')
      .replace(/\\\//g, '/');
    const re = /(?:https?:)?\/\/[^\s'"<>\\`(){}|^]+?\.(?:m3u8|mpd|mp4|flv|webm)(?:\?[^\s'"<>\\`(){}|^]*)?/gi;
    let m;
    let n = 0;
    while ((m = re.exec(s)) && n < 50) {
      const u = m[0].startsWith('//') ? location.protocol + m[0] : m[0];
      post(u, 'network-text');
      n++;
    }
    // 相对路径
    const re2 = /["']([^"'\s<>]+?\.(?:m3u8|mp4|flv|webm|mpd)(?:\?[^"'\s<>]*)?)["']/gi;
    while ((m = re2.exec(s)) && n < 100) {
      if (/^(https?:)?\/\//i.test(m[1]) || m[1].startsWith('blob:')) continue;
      post(m[1], 'network-text');
      n++;
    }
  }

  // 上报已在播放的媒体（含 blob:）
  window.addEventListener(
    'load',
    () => {
      document.querySelectorAll('video, audio, source').forEach((el) => {
        const s = el.currentSrc || el.src;
        if (s) post(s, 'existing-media', { tag: el.tagName.toLowerCase(), blob: s.startsWith('blob:') });
      });
    },
    true,
  );
})();