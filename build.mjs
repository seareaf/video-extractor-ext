// 构建：把 src/ 打包成可直接「加载已解压的扩展程序」的 dist/
import { build } from 'esbuild';
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';

const out = 'dist';
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const common = { bundle: true, logLevel: 'info', target: 'chrome111', sourcemap: false };

// 1) content script（IIFE，不能是 ESM）
await build({
  ...common,
  entryPoints: ['src/content.js'],
  outfile: `${out}/content.js`,
  format: 'iife',
  minify: false,
});

// 2) 注入到页面 MAIN world 的 hook（无模块依赖，原样拷贝）
//    用 writeFile 而不是 cp：cp 会保留源文件的权限位，源文件若是 600，
//    Chrome 读取扩展脚本时可能因权限问题报「无法为脚本加载 JavaScript page-hook.js」。
await writeFile(`${out}/page-hook.js`, await readFile('src/page/page-hook.js'));

// 3) background service worker（经典脚本）
await build({
  ...common,
  entryPoints: ['src/background.js'],
  outfile: `${out}/background.js`,
  format: 'iife',
});

// 4) 扩展自己的播放器页面，包含 hls.js
await build({
  ...common,
  entryPoints: ['src/player/index.js'],
  outfile: `${out}/player.js`,
  format: 'iife',
  minify: true,
});
await writeFile(`${out}/player.html`, await readFile('src/player/index.html'));

// 5) manifest + 图标
const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
await cp('icons', `${out}/icons`, { recursive: true }).catch(async () => {
  console.warn('icons/ 缺失，先运行 node icons.mjs');
});

console.log('✅ 构建完成：扩展目录 =', out);
