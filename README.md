# 生日许愿室 · The Wish Room

一座由星光做成的三层生日蛋糕。页面加载后，粒子会自动聚成蛋糕；轻触任意处就能开启音乐。许个愿、吹灭蜡烛，烟花过后就能读到祝福。用手指拖动可以旋转蛋糕，双指捏合可以缩放。

## 做一份专属生日礼物

在页面链接后加上参数，不用改代码：

```text
https://你的用户名.github.io/你的仓库名/?name=小满&age=8&from=阿宁
```

| 参数 | 效果 |
| --- | --- |
| `name` | 收件人昵称。不填则显示「亲爱的你」。 |
| `age` | 正整数。1–9 岁显示相同数量的蜡烛，超过 9 岁显示 9 支；未填或无效时显示 5 支。 |
| `from` | 祝福卡片上的落款。若网址和配置都没填写，则不显示。 |

昵称和落款最多显示 32 个字符。如果名字里有 `&`、`#` 或 `+`，把它们分别写成 `%26`、`%23` 或 `%2B`，避免被当成网址符号。

要改**祝福正文**或默认值，修改 `main.js` 顶部的 `CONFIG`。在 `message` 数组里每行放一条祝福，建议 4–6 条，卡片会按顺序逐字显示。`name`、`age`、`sender` 则是没有传入对应网址参数时的默认值。

## 在本机预览

在项目根目录运行：

```sh
python3 -m http.server 8000
```

打开 `http://localhost:8000/`。请用 HTTP 地址访问，不要直接双击 `index.html`。首次加载需要连接 jsDelivr 获取 Three.js；Google Fonts 连不上时会使用系统字体。点击「🎤 用吹的」才会请求麦克风权限（需要 HTTPS 或 localhost），声音只在当前设备上检测。浏览器不给权限时，直接点击蛋糕或「吹蜡烛」即可。

## 发布到 GitHub Pages

1. 把根目录的 `index.html`、`style.css`、`main.js`、`audio.js`、`README.md` 和空的 `.nojekyll` 一起上传到 GitHub 仓库的 `main` 分支。
2. 打开仓库的 **Settings → Pages**。在 **Build and deployment** 中，选择 **Deploy from a branch**；分支选 **main**，目录选 **/(root)**，然后保存。
3. 发布完成后，从 Pages 设置页复制站点地址。带上需要的参数，再把链接发给寿星。

不需要安装 npm 依赖或运行构建命令。参见 [GitHub Pages 官方发布指南](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

如果收件人看到「星光还没连上」，可以重新加载，或改用 Safari / Chrome 打开。若你的访客网络无法访问 jsDelivr，也可将 `index.html` 中 importmap 的两个地址一起切换到 unpkg：

```text
https://unpkg.com/three@0.160.0/build/three.module.js
https://unpkg.com/three@0.160.0/examples/jsm/
```

如需照顾旧版 iOS Safari，也可把同页的兼容脚本地址换成 `https://unpkg.com/es-module-shims@1.10.0/dist/es-module-shims.js`。
