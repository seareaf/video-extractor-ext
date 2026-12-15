// 在普通网页中加载同一份播放器组件，验证内置播放器的键盘和鼠标控件。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';

const BASE = 'http://127.0.0.1:8765';
const OUT = new URL('./output/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const srv = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, '8765'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(700);

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? '  — ' + extra : ''}`);
};

const bundle = await readFile('dist/player.js', 'utf8');
const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.goto(BASE + '/');
await page.addScriptTag({ content: bundle });

const player = async () => {
  await page.waitForSelector('ve-video', { timeout: 10000 });
  return page.evaluate(() => {
    const el = document.querySelector('ve-video');
    const v = el.shadowRoot.querySelector('video');
    return { t: v.currentTime, d: v.duration || 0, paused: v.paused, rate: v.playbackRate };
  });
};

// 1. 播放 HLS（静音 + 用户手势内 load，满足自动播放策略）
await page.evaluate(() => {
  const el = document.createElement('ve-video');
  el.id = 'pv';
  document.body.appendChild(el);
  el.load('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', { playing: true });
});
await sleep(200);
await page.evaluate(() => {
  const v = document.querySelector('#pv').shadowRoot.querySelector('video');
  v.muted = true;
  v.play().catch(() => {});
});
await sleep(6000);
const st = await player();
check('HLS 播放（hls.js）', st.d > 0 && !st.paused, JSON.stringify(st));
await page.screenshot({ path: OUT + 'u1-player.png' });


await page.keyboard.press('Space');
await sleep(300);
check('空格暂停', (await player()).paused);
await page.locator('video').evaluate((video) => { video.currentTime = 10; });
for (const [key, seconds] of [['ArrowRight', 5], ['ArrowLeft', -5], ['ArrowUp', 10], ['ArrowDown', -10], ['x', 10], ['z', -10]]) {
  const before = (await player()).t;
  await page.keyboard.press(key);
  await sleep(200);
  const after = (await player()).t;
  check(key + ' 跳转 ' + seconds + ' 秒', Math.abs(after - before - seconds) < 0.5);
}
for (const [key, rate] of [['d', 1.1], ['d', 1.2], ['s', 1.1], ['s', 1]]) {
  await page.keyboard.press(key);
  check(key + ' 调整到 ' + rate + '×', (await player()).rate === rate);
}
await page.keyboard.press('Space');
await sleep(300);
check('空格继续', !(await player()).paused);

// 7. 进度条悬停 + 点击
const bar = await page.locator('ve-video').evaluate((el) => {
  const r = el.shadowRoot.querySelector('.progress').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.mouse.move(bar.x + bar.w * 0.35, bar.y + bar.h / 2);
await sleep(200);
const timeline = await page.evaluate(() => document.querySelector('ve-video').shadowRoot.querySelector('.timeline')?.textContent?.trim());
await page.screenshot({ path: OUT + 'u4-bar.png' });
check('进度条悬停显示时间', !!timeline, timeline);
await page.mouse.click(bar.x + bar.w * 0.35, bar.y + bar.h / 2);
await sleep(600);
const r3 = await page.evaluate(() => {
  const v = document.querySelector('ve-video').shadowRoot.querySelector('video');
  return v.currentTime / v.duration;
});
check('点击进度条跳转', Math.abs(r3 - 0.35) < 0.08, r3.toFixed(2));

// 8. 全屏
await page.keyboard.press('f');
await sleep(800);
const fs = await page.evaluate(() => !!document.fullscreenElement);
check('F 进入全屏', fs);
await page.screenshot({ path: OUT + 'u5-fullscreen.png' });
if (fs) {
  await page.keyboard.press('f');
  await sleep(400);
}

await page.locator('ve-video').evaluate((element) => element.remove());

// 10. MP4 直链（同样静音，避免被自动播放策略拦截）
await page.evaluate(() => {
  const el = document.createElement('ve-video');
  el.id = 'pv2';
  document.body.appendChild(el);
  el.load('https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', { playing: true });
});
await sleep(200);
await page.evaluate(() => {
  const v = document.querySelector('#pv2').shadowRoot.querySelector('video');
  v.muted = true;
  v.play().catch(() => {});
});
await sleep(4000);
const mp4 = await page.evaluate(() => {
  const v = document.querySelector('#pv2').shadowRoot.querySelector('video');
  return { d: v.duration, paused: v.paused, err: document.querySelector('#pv2')._error };
});
check('MP4 直链播放', mp4.d > 0, JSON.stringify(mp4));
await page.screenshot({ path: OUT + 'u7-mp4.png' });

const real = errs.filter((e) => !/Failed to load resource|ERR_|404/i.test(e));
check('无脚本异常', real.length === 0, real.slice(0, 2).join(' | '));

await browser.close();
srv.kill();
const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
