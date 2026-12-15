# 视频源提取 + 内置播放器

Chrome / Edge 扩展。扫描当前网页以及内嵌 iframe 中的视频，使用独立标签页播放 HLS（`m3u8`）、MP4、WebM 和浏览器支持的其他直链。也可以在网页中展开已有的原生视频，适用于只能由原网页播放的 Blob 视频。

## 下载和安装

1. [下载最新版安装包 `video-extractor-ext.zip`](https://github.com/seareaf/video-extractor-ext/releases/latest/download/video-extractor-ext.zip)。
2. 解压 ZIP，把解压后的 **`video-extractor-ext`** 文件夹放到打算长期保留的位置。
3. 在 Chrome 地址栏打开 `chrome://extensions`（Edge 使用 `edge://extensions`），开启「开发者模式」。
4. 点击「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的 **`video-extractor-ext`** 文件夹。
5. 刷新视频网页。在浏览器工具栏的扩展菜单中点击「视频源提取 + 内置播放器」，即可扫描当前网页。可以将图标固定到工具栏。

安装包已构建好，无需安装 Node.js。也可以在 [GitHub 发布页](https://github.com/seareaf/video-extractor-ext/releases/latest)的 Assets 中选取 `video-extractor-ext.zip`。同一页的两个 Source code 压缩包用于查看和构建源码。

更新时，下载新版本并将解压后的文件覆盖到原扩展文件夹。然后在扩展管理页点「重新加载」，再刷新视频网页。安装和更新操作可参照 [Chrome 官方文档](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)。

## 使用

1. 打开视频网页。打开工具栏上的扩展图标，或者按已分配的 `Alt+Shift+V`。
2. 在「网络与页面中发现的视频」里点「播放」。独立标签页保留进度、倍速、全屏和画中画控件；关闭标签页即可返回网页。
3. 在「网页播放器」里点「接管」可以展开当前原生视频，保留原网页的媒体连接。对于 iframe 内的视频，接管界面使用该 iframe 的可用面积。按 `Esc` 或点击「关闭」恢复网页播放器。
4. 如果面板为空，先在网页上播放视频，再点「重新扫描」。

| 操作 | 效果 |
| --- | --- |
| 空格 / `K` | 播放 / 暂停 |
| `←` / `→` | 快退 / 快进 5 秒 |
| `Z` / `X`（也可用 `↓` / `↑` 或 `J` / `L`） | 快退 / 快进 10 秒 |
| `S` / `D` | 每次减速 / 加速 0.1×，范围 0.5× 至 3× |
| `F` | 全屏 / 退出全屏 |
| `M` / `P` | 静音 / 画中画 |
| `0` 至 `9` | 跳到 0% 至 90% |

方向键、`Z` / `X` 和 `S` / `D` 在接管网页播放器时也可用。

独立播放器能识别 DASH（`mpd`）与 FLV 的地址。播放这些格式或依赖网页登录状态、DRM 的视频时，可以尝试使用网页播放器。签名链接过期后，请在网页上重新播放并扫描。Chrome 内置页面与扩展商店不支持注入。

## 开发与测试

后台通过 `webRequest` 识别媒体响应，并通过 Chrome 扩展消息向各个 iframe 收集视频元素和页面直链。独立播放器由扩展页面直接加载本地打包的 hls.js。

从源码构建时，运行 `npm ci` 和 `npm run build`，然后在扩展管理页加载生成的 `dist` 目录。运行 `npm run package` 可生成 `release/video-extractor-ext.zip`，打包需要系统提供 `zip` 命令。

先安装 FFmpeg 和 Playwright 的 Chromium，运行本地端到端测试：

```sh
npx playwright-core install chromium --no-shell
npm test
```

测试用独立的浏览器配置加载 `dist`，并使用本地生成的 HLS、MP4 和 Blob 视频验证扫描、播放和接管流程。
