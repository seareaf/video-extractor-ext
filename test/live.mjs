// 真实站点验证：无扩展环境下按「同样的内容」验证两件事——
// A. 我们打包进 content.js 的 scanText 是否能从目标页源码里提取出 m3u8；
// B. 提取到的 m3u8 直接放进内置播放器能否播放（HLS 分片、同源/CORS）。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const [pageUrl, htmlPath] = process.argv.slice(2);
if (!pageUrl || !htmlPath) {
  console.error('用法：npm run test:live -- <网页网址> <保存的 HTML 文件>');
  process.exit(1);
}
const OUT = new URL('./output/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, ok, extra = '') => {
  results.push(ok);
  console.log(`${ok ? '✅' : '❌'} ${n}${extra ? '  — ' + extra : ''}`);
};

// 抽取构建产物里的 scanText（单独打一个测试 bundle，保证与扩展逻辑完全一致）
await import('esbuild').then(({ build }) =>
  build({
    entryPoints: ['src/lib/shared.js'],
    bundle: true,
    format: 'esm',
    outfile: 'test/output/shared.mjs',
  }),
);
const { scanText, hostOf, fileName } = await import('./output/shared.mjs?' + Date.now());

// A. 服务器端已保存的 HTML 做源码扫描（与扩展 content script 的逻辑一致）
const html = await readFile(htmlPath, 'utf8');
const found = scanText(html, pageUrl);
check('从页面源码中提取出视频源', found.length > 0, `${found.length} 条`);
for (const u of found) console.log('   ·', fileName(u), '@', hostOf(u));
const hls = found.find((u) => /\.m3u8/.test(u));

// B. 用内置播放器播放提取到的地址
const srv = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, '8765'], { stdio: 'ignore' });
await sleep(700);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://127.0.0.1:8765/');
await page.addScriptTag({ content: await readFile('dist/player.js', 'utf8') });
await page.evaluate((src) => {
  const el = document.createElement('ve-video');
  el.id = 'pv';
  el.title = '网页内嵌播放源';
  document.body.appendChild(el);
  el.load(src, { playing: true });
}, hls);
await sleep(7000);
const st = await page.evaluate(() => {
  const el = document.querySelector('#pv');
  const v = el.shadowRoot.querySelector('video');
  // 主动播放一次（headless 下 muted 才能自动播）
  v.muted = true;
  v.play().catch(() => {});
  return { d: v.duration, t: v.currentTime, paused: v.paused, ready: v.readyState, err: el._error, levels: el._levels };
});
await sleep(1500);
const st2 = await page.evaluate(() => { const v = document.querySelector('#pv').shadowRoot.querySelector('video'); return { t: v.currentTime, paused: v.paused }; });
check('提取到的 m3u8 可播放', st.d > 0, JSON.stringify(st));
check('播放进度在推进', st2.t > 0.5 && !st2.paused, JSON.stringify(st2));
// 该页面的 m3u8 是否多码率由 CDN 决定：有档位就必须能在菜单里切换，单码率则菜单不出现
const levels = await page.evaluate(() => {
  const el = document.querySelector('#pv');
  return { n: (el._levels || []).length, menu: !!el.shadowRoot.querySelector('.menu'), gear: !!el.shadowRoot.querySelector('[title="清晰度 / 字幕"]') };
});
check('清晰度菜单与档位一致', levels.n > 0 ? levels.gear : !levels.gear, JSON.stringify(levels));

if (st.d > 0) {
  const seek = await page.evaluate(() => {
    const el = document.querySelector('#pv');
    const v = el.shadowRoot.querySelector('video');
    v.currentTime = Math.min(v.duration - 20, 60);
    return new Promise((res) => setTimeout(() => res({ t: v.currentTime, ok: v.readyState >= 2 }), 4000));
  });
  check('拖动跳转后继续播放', seek.ok, JSON.stringify(seek));
  await page.evaluate(() => document.querySelector('#pv')._showUi = true);
  await sleep(300);
  await page.screenshot({ path: OUT + 'live-player.png' });
  await page.evaluate(() => document.querySelector('#pv')._menu = 'settings');
  await sleep(300);
  await page.screenshot({ path: OUT + 'live-menu.png' });
}
const real = errs.filter((e) => !/Failed to load resource|ERR_|404/i.test(e));
check('播放器无脚本异常', real.length === 0, real.slice(0, 2).join(' | '));
await browser.close();
srv.kill();
console.log(`\n${results.filter(Boolean).length}/${results.length} 通过`);
process.exit(results.every(Boolean) ? 0 : 1);
