// 在独立 Chromium 配置中加载真实扩展。测试资源由本机生成，不依赖外部网站。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const temp = await mkdtemp(join(tmpdir(), 'vidsrc-e2e-'));
const extension = process.env.VIDSRC_EXTENSION_DIR || fileURLToPath(new URL('../dist', import.meta.url));
const servers = [];
let context;

async function serve(handler) {
  const server = createServer(handler);
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}

try {
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', 'testsrc2=size=320x180:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '24',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-movflags', '+faststart', join(temp, 'clip.mp4'),
  ]);
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-i', join(temp, 'clip.mp4'), '-c', 'copy',
    '-hls_time', '2', '-hls_list_size', '0', join(temp, 'clip.m3u8'),
  ]);

  const media = await serve(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/box') {
      response.writeHead(200, { 'Content-Type': 'text/html' });
      return response.end('<video muted style="width:160px" src=""></video><script src="/box.js"></script>');
    }
    if (path === '/box.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' });
      return response.end(`
        const video = document.querySelector('video');
        window.originalVideo = video;
        fetch('/clip.mp4').then(r => r.blob()).then(blob => {
          video.src = URL.createObjectURL(blob);
          video.play();
        });
      `);
    }

    const file = path === '/stream' ? 'clip.m3u8' : path.slice(1);
    const type = { mp4: 'video/mp4', m3u8: 'application/vnd.apple.mpegurl', ts: 'video/mp2t' }[file.split('.').pop()];
    if (type && /^clip\d*\.(mp4|m3u8|ts)$/.test(file)) {
      const content = await readFile(join(temp, file));
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Math.min(Number(range[2]), content.length - 1) : content.length - 1;
        response.writeHead(206, {
          'Content-Type': type,
          'Content-Range': `bytes ${start}-${end}/${content.length}`,
        });
        return response.end(content.subarray(start, end + 1));
      }
      response.writeHead(200, { 'Content-Type': type });
      return response.end(content);
    }
    response.writeHead(404);
    response.end();
  });

  const origin = await serve((request, response) => {
    if (request.url !== '/') {
      response.writeHead(404);
      return response.end();
    }
    response.writeHead(200, {
      'Content-Type': 'text/html',
      'Content-Security-Policy': "default-src 'none'; frame-src " + media,
    });
    response.end(`<h1>Test page</h1>
      <div data-config='{"video":"${media}/clip.mp4?origin=markup"}'></div>
      <div data-video="${media}/missing.mp4"></div>
      <iframe src="${media}/box" width="640" height="360"></iframe>`);
  });

  context = await chromium.launchPersistentContext(join(temp, 'profile'), {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers().find((service) => service.url().endsWith('/background.js'))
    || await context.waitForEvent('serviceworker', { timeout: 8000 });
  const page = context.pages()[0];
  await page.goto(origin);
  const iframe = page.frames().find((frame) => frame.url() === media + '/box');
  await iframe.waitForFunction(() => document.querySelector('video').currentTime > 0);

  const panel = page.locator('#__vidsrc_ui__');
  const togglePanel = () => worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return chrome.tabs.sendMessage(tab.id, { type: 've:toggle' }, { frameId: 0 });
  });
  await togglePanel();
  await panel.locator('.item').filter({ hasText: '接管' }).waitFor();
  await panel.locator(`[title="${media}/clip.mp4?origin=markup"]`).waitFor();
  await iframe.evaluate(async () => { await (await fetch('/stream')).text(); });
  await panel.locator(`[title="${media}/stream"]`).waitFor();
  assert.match(await panel.locator(`[title="${media}/stream"]`).innerText(), /HLS/);
  console.log('通过：扩展注入、页面扫描、任意名称的跨域 iframe 检测、无扩展名的 HLS 探测');

  await panel.getByRole('button', { name: /接管/ }).click();
  await iframe.waitForFunction(() => {
    const video = document.querySelector('video');
    return video === window.originalVideo && video.matches(':popover-open')
      && video.controls && video.getBoundingClientRect().width === window.innerWidth;
  });
  const nativeTime = await iframe.locator('video').evaluate((video) => video.currentTime);
  await iframe.waitForFunction((time) => document.querySelector('video').currentTime > time, nativeTime);
  await iframe.locator('video').evaluate((video) => { video.pause(); video.currentTime = 3; });
  await page.keyboard.press('x');
  assert.ok(Math.abs(await iframe.locator('video').evaluate((video) => video.currentTime) - 13) < 0.1);
  await page.keyboard.press('z');
  assert.ok(Math.abs(await iframe.locator('video').evaluate((video) => video.currentTime) - 3) < 0.1);
  await page.keyboard.press('d');
  assert.equal(await iframe.locator('video').evaluate((video) => video.playbackRate), 1.1);
  await page.keyboard.press('s');
  assert.equal(await iframe.locator('video').evaluate((video) => video.playbackRate), 1);
  await page.keyboard.press('Escape');
  await iframe.waitForFunction(() => {
    const video = document.querySelector('video');
    return !video.matches(':popover-open') && !video.controls && video.style.width === '160px';
  });
  console.log('通过：接管显示原来的 Blob 视频，关闭后恢复原播放器');

  async function openPlayer(path) {
    await page.bringToFront();
    await togglePanel();
    const opened = context.waitForEvent('page');
    await panel.locator(`[title="${media + path}"]`).click();
    const player = await opened;
    await player.locator('ve-video video').waitFor();
    assert.match(player.url(), /^chrome-extension:\/\/[^/]+\/player\.html$/);
    return player;
  }

  const hls = await openPlayer('/stream');
  const video = hls.locator('ve-video video');
  await hls.waitForFunction(() => document.querySelector('ve-video').shadowRoot.querySelector('video').readyState >= 2);
  if (await video.evaluate((element) => element.paused)) await hls.keyboard.press('Space');
  await hls.waitForFunction(() => document.querySelector('ve-video').shadowRoot.querySelector('video').currentTime > 0.3);
  assert.match(await hls.locator('.chip').innerText(), /HLS/);
  await hls.keyboard.press('Space');
  await video.evaluate((element) => { element.currentTime = 8; });
  for (const [key, time] of [['ArrowRight', 13], ['ArrowLeft', 8], ['ArrowUp', 18], ['ArrowDown', 8], ['x', 18], ['Shift+Z', 8]]) {
    await hls.keyboard.press(key);
    assert.ok(Math.abs(await video.evaluate((element) => element.currentTime) - time) < 0.1, key);
  }
  for (const [key, rate] of [['d', 1.1], ['Shift+D', 1.2], ['s', 1.1], ['s', 1], ['s', 0.9], [',', 0.9], ['.', 0.9]]) {
    await hls.keyboard.press(key);
    assert.equal(await video.evaluate((element) => element.playbackRate), rate, key);
  }
  assert.equal(await hls.locator('ve-video .gestures').count(), 0);
  const hlsClosed = hls.waitForEvent('close');
  await hls.keyboard.press('Escape').catch((error) => {
    if (!hls.isClosed()) throw error;
  });
  await hlsClosed;
  console.log('通过：跨域 HLS 独立播放，方向键和 Z/X 跳转，S/D 每次调整 0.1×');

  const mp4 = await openPlayer('/clip.mp4?origin=markup');
  await mp4.waitForFunction(() => document.querySelector('ve-video').shadowRoot.querySelector('video').readyState >= 2);
  if (await mp4.locator('video').evaluate((element) => element.paused)) await mp4.keyboard.press('Space');
  await mp4.waitForFunction(() => document.querySelector('ve-video').shadowRoot.querySelector('video').currentTime > 0.3);
  await mp4.reload();
  await mp4.waitForFunction(() => document.querySelector('ve-video').shadowRoot.querySelector('video').readyState >= 2);
  await mp4.close();
  console.log('通过：严格网页 CSP 下识别并独立播放 MP4，刷新播放器后仍可加载');

  const missing = await openPlayer('/missing.mp4');
  await missing.getByRole('heading', { name: '无法播放' }).waitFor();
  console.log('通过：失效直链显示错误和重试入口');
} finally {
  await context?.close();
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  await rm(temp, { recursive: true, force: true });
}
