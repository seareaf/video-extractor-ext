// 源码扫描回归：用 content.js 里同一份 scanText 扫描目标页 HTML，验证 data-config / JSON 内的地址能被提取
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';

const [htmlPath, baseUrl] = process.argv.slice(2);
if (!htmlPath || !baseUrl) {
  console.error('用法：node test/scan.mjs <保存的 HTML 文件> <网页网址>');
  process.exit(1);
}

await build({ entryPoints: ['src/lib/shared.js'], bundle: true, format: 'esm', outfile: 'test/output/shared.mjs', logLevel: 'error' });
const { scanText, fileName } = await import('./output/shared.mjs?' + Date.now());
const html = await readFile(htmlPath, 'utf8');
const urls = scanText(html, baseUrl);
const kinds = new Set(urls.map((u) => (u.match(/\.(m3u8|mp4|flv|webm|mpd)/i) || [])[1]));
console.log(urls.map((u) => fileName(u)).join('\n'));
console.log('kinds:', [...kinds]);
process.exit(urls.length >= 2 && kinds.has('m3u8') ? 0 : 1);
