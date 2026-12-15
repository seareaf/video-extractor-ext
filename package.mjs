import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const name = 'video-extractor-ext';
const output = resolve('release');
await mkdir(output, { recursive: true });
const staging = await mkdtemp(join(output, '.package-'));

try {
  const folder = join(staging, name);
  await cp('dist', folder, { recursive: true });
  await cp('LICENSE', join(folder, 'LICENSE'));
  const licenses = join(folder, 'licenses');
  await mkdir(licenses);
  await cp('licenses/Apache-2.0.txt', join(licenses, 'Apache-2.0.txt'));
  for (const pkg of ['hls.js', 'lit', 'lit-element', 'lit-html', '@lit/reactive-element']) {
    await cp(join('node_modules', pkg, 'LICENSE'), join(licenses, pkg.replace('@lit/', 'lit-') + '.txt'));
  }

  const archive = name + '.zip';
  execFileSync('zip', ['-Xqr', archive, name], { cwd: staging });
  await rename(join(staging, archive), join(output, archive));
  console.log('安装包已生成：', join(output, archive));
} finally {
  await rm(staging, { recursive: true, force: true });
}
