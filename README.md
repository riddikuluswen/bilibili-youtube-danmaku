# B2Y - YouTube/夸克网盘 同步显示 Bilibili 弹幕

## 多维匹配派生版

此分支基于 B2Y 2.0.1，同步 iPhone 插件 0.3.6 的视频匹配规则。YouTube「新版模式」会统一标题和 UP 主名称的简繁，核对集数和片长，并结合作者、发布时间、关键词和封面找同款。标题搜索未找到可靠结果时，会按 UP 主在 YouTube 发布日前后各 30 天内补搜。同义表达和少量封面的指纹在浏览器本地比较。

自动匹配以 YouTube 片长为基准，时长差须小于 10%。B 站简介明确披露赞助或标注口播广告章节时，放宽到小于 20%。未披露的口播可能漏识别。下载前会再核对视频详情和所选分 P 的时长。多个分 P 都符合时，可粘贴带 `?p=` 的链接直接指定。相近的不同视频可在弹窗里点选。

在弹窗里点「搜索」可按标题找视频。同时填写 UP 主后，标题相关的结果里会优先列出该作者。单独点「搜 UP 主」可按作者查投稿，发布时间和片长相近的排在前面。手动选中的来源按 YouTube 视频记住，弹幕缓存过期后仍可沿用。点「恢复自动匹配」可清除这条视频的选源。

本地构建运行 `npm ci` 和 `npm run build:chrome`。在 Chrome 扩展管理页启用开发者模式，再将 `.output/chrome-mv3` 加载为未打包的扩展。扩展名称显示为「B2Y · 多维匹配」。同一个 Chrome 配置中只启用一份 B2Y，可以避免重复绘制弹幕。

### B 站插播广告与弹幕同步

自动匹配和手动选源后，若 B 站当前分 P 比 YouTube 长超过 2 秒，扩展会查找赞助广告区间。参考 [BiliSponsorSkip](https://github.com/makabaka11/BiliSponsorSkip) 的查询方式，仅向 `bsb.prts.cc`（故障备用 `bsb.mugendaimewtype.com`）发送 BV 号 SHA-256 的前四位十六进制字符，不带账号 Cookie、完整 BV 号、CID 或 YouTube 链接。扩展在本地核对 BV 号、分 P 的 CID、片长和标注类型。单 P 视频还可使用简介中明确的广告章节，例如 `01:00 口播广告` 后接 `01:30 正片继续`。

每段广告向后多跳 2 秒，上例会略过 B 站 1:00 到 1:32 之前的弹幕，1:32 的弹幕接在 YouTube 1:00。重叠区间只算一次，多个区间累计生效。YouTube 播放进度保持不变。弹窗的匹配卡片会显示跳过的段数和总时长，鼠标停在提示上可查看 B 站区间。

YouTube 播放片头广告时，插件会忽略广告播放器报告的时长，优先使用对应视频的公开片长。无法确认正片时长、没有可靠区间、两端时长接近，或调整后片长差没有缩小时，保留原时间轴。社区标注可能缺失或不准确。只有赞助声明或时长差无法推断广告位置。旧缓存首次使用时按需刷新，保留手动选源。

匹配与广告区间测试可运行 `node --test tests/*.test.mjs`，构建后运行 `python tests/chrome-match-smoke.py` 可用 Playwright 验证打包后的扩展。

## 上游项目

本项目原先由 GitHub 账号 ahaduoduoduo 发布。该账号被停用后，项目转到当前账号 aha-duoduoduo 继续维护。

> B2Y - 自动将Bilibili的弹幕同步显示在YouTube视频上，同时支持夸克网盘视频播放

🍻关注的 UP 在 Youtube 和 B 站都有投稿，想在 Youtube 看更好的画质又想看弹幕🤔？

让 YouTube 视频也能拥有 B 站的弹幕氛围！
关联 B 站 UP 主或手动输入视频链接，同步弹幕到 YouTube 播放页面～

## ✅ 支持功能

- ✨ YouTube 新版模式按标题、UP 主、发布时间、片长和封面自动匹配。
- ✨ 同一视频的多个候选可以按弹幕数量择优。版本难以区分时，可在弹窗中手动选择。
- ✨ 支持时间轴偏移校准
- ✨ 支持调整弹幕字体大小、透明度、滚动速度、垂直间距
- ✨ 支持设置弹幕显示区域范围
- ✨ 支持智能弹幕过滤
- ✨ 支持弹幕搜索和跳转时间轴
- ✨ 支持广告片段弹幕智能跳过
- ✨ 支持 “哔哩哔哩动画” 频道内番剧正片自动获取弹幕
- ✨ 也可以手动输入 B 站原视频链接。
- ✨ 弹幕将在播放时自动显示在视频上方
- ✨ 可根据需要调节字体大小、透明度、轨道间距、滚动速度等显示参数

### 夸克网盘 (新增)
- ✨ 支持夸克网盘在线视频播放
- ✨ **智能搜索**：自动根据视频标题搜索 B 站相关视频
- ✨ **悬浮弹窗**：在"播放历史"旁添加"B站弹幕"按钮，悬浮显示搜索结果
- ✨ **自定义搜索**：支持修改搜索关键词重新搜索
- ✨ 手动输入 B 站视频链接下载弹幕
- ✨ 支持弹幕设置（透明度、字体、速度、时间偏移）
- ✨ 支持全屏模式和倍速播放

## 🧩 使用方法

### YouTube
0. 安装本插件,并确保您已登录 B 站
1. 打开你在 YouTube 上观看的对应视频
2. 新版模式会自动搜索 B 站，用多项信息确认同款后加载弹幕。
3. 标题匹配度适用于仅能依据标题的情况。版本难以区分时会交给你选择。
4. 如果您习惯 2.0 之前的匹配逻辑，可在 Popup 的“识别模式”中切换到“旧版模式”，继续使用 UP 关联和 B 站空间搜索。
5. 也可以手动输入 B 站原视频链接。
6. 弹幕将在播放时自动显示在视频上方
7. 可根据需要调节字体大小、透明度、轨道间距、滚动速度等显示参数

### 夸克网盘
**方式一：悬浮搜索（推荐）**
1. 在夸克网盘打开需要观看的视频
2. 无需任何设置，插件会自动按视频标题搜索 B 站结果，并根据标题匹配度自动加载弹幕。
3. 当多个结果高于匹配度时，默认选择“弹幕最多”的结果，也可设置为“弹出选择”，在结果中手动选择。
4. 也可以手动输入 B 站原视频链接。
5. 弹幕将在播放时自动显示在视频上方
6. 可根据需要调节字体大小、透明度、轨道间距、滚动速度等显示参数

## ✨ 特色功能

- **自动匹配：** 无需任何设置，插件会自动按视频标题搜索 B 站结果，并根据标题匹配度自动加载弹幕。
- **多匹配处理：** 当多个结果高于匹配度时，默认选择“弹幕最多”的结果，也可设置为“弹出选择”，在结果中手动选择。
- **番剧支持：** “哔哩哔哩动画Anime Made By Bilibili ” 频道下的番剧正片，可自动获取弹幕（无需配置）

## 🌐 浏览器支持

本扩展基于现代化的 **WXT 框架** 构建，支持多浏览器部署：

- ✅ **Chrome** 
- ✅ **Firefox** 
- ✅ **Edge** 
- ✅ **Safari** 
- ❓**其他 Chromium 内核浏览器** (Opera 及国内多数浏览器等) - 理论支持

## 📦 安装方式

### Chrome 应用商店版本（推荐）

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/dmkbhbnbpfijhgpnfahfioedledohfja.svg)](https://chromewebstore.google.com/detail/b2y-youtube-%E5%90%8C%E6%AD%A5%E6%98%BE%E7%A4%BA-bilibili/dmkbhbnbpfijhgpnfahfioedledohfja)

**[🚀 点击前往 Chrome 应用商店安装](https://chromewebstore.google.com/detail/b2y-youtube-%E5%90%8C%E6%AD%A5%E6%98%BE%E7%A4%BA-bilibili/dmkbhbnbpfijhgpnfahfioedledohfja)**

1. 打开上方链接
2. 点击"添加至 Chrome"按钮
3. 确认安装即可使用

### Firefox 商店版本

[![Firefox Addons](https://img.shields.io/amo/v/b2y-youtube-同步显示-bilibili-弹幕.svg)](https://addons.mozilla.org/zh-CN/firefox/addon/b2y-youtube-%E5%90%8C%E6%AD%A5%E6%98%BE%E7%A4%BA-bilibili-%E5%BC%B9%E5%B9%95/)

**[🦊 点击前往 Firefox 附加组件商店安装](https://addons.mozilla.org/zh-CN/firefox/addon/b2y-youtube-%E5%90%8C%E6%AD%A5%E6%98%BE%E7%A4%BA-bilibili-%E5%BC%B9%E5%B9%95/)**

1. 打开上方链接
2. 点击"添加到 Firefox"按钮
3. 确认安装即可使用

### Edge 

建议安装Chrome 商店版本

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/dmkbhbnbpfijhgpnfahfioedledohfja.svg)](https://chromewebstore.google.com/detail/b2y-youtube-%E5%90%8C%E6%AD%A5%E6%98%BE%E7%A4%BA-bilibili/dmkbhbnbpfijhgpnfahfioedledohfja)

**[🚀 点击前往 Chrome 应用商店安装](https://chromewebstore.google.com/detail/b2y-youtube-%E5%90%8C%E6%AD%A5%E6%98%BE%E7%A4%BA-bilibili/dmkbhbnbpfijhgpnfahfioedledohfja)**

### Safari

暂未上架，目前仍需手动安装


### 手动安装（支持多浏览器）

> 💡 **注意：** 优先推荐使用应用商店版本，仅在无法访问时才使用手动安装。

1. 前往本项目的 [Release 页面](https://github.com/aha-duoduoduo/bilibili-youtube-danmaku/releases) 下载最新版本对应的文件。

#### 🌐 Chrome 浏览器
- 下载 `B2Y-YouTube-Bilibili-Danmaku-vX.X.X-chrome.zip`
- 解压到本地文件夹
- 打开 `chrome://extensions/`
- 开启"开发者模式"
- 点击"加载已解压的扩展程序"，选择解压后的文件夹

#### 🦊 Firefox 浏览器
- 下载 `B2Y-YouTube-Bilibili-Danmaku-vX.X.X-firefox.zip`
- 打开 `about:debugging`
- 点击"此 Firefox"
- 点击"临时载入附加组件"
- 选择下载的 ZIP 文件
- ❗️ 注意，当前 Friefox 下仍存在性能问题，目前仍有卡顿问题
- ❗️ 注意，当前 Friefox 重启需要重新加载插件

#### 🌊 Edge 浏览器
- 下载 `B2Y-YouTube-Bilibili-Danmaku-vX.X.X-edge.zip`
- 解压到本地文件夹
- 打开 `edge://extensions/`
- 开启"开发人员模式"
- 点击"加载解压缩的扩展"，选择解压后的文件夹

#### 🧭 Safari 浏览器
- 下载 `B2Y-YouTube-Bilibili-Danmaku-vX.X.X-safari.zip`
- 打开 Safari 浏览器，进入"开发" > "开发者设置" > "允许未签名的拓展"
- 点击"添加临时扩展"
- 选择下载的 ZIP 文件
- 在使用前点击插件图标，允许扩展访问网页内容(如果提示)
- ❗️ 注意，当前 Safari 重启需要重新加载插件

## 🛠 开发者指南

本项目采用现代化的 **WXT 框架**，提供优秀的开发体验：

### 技术栈
- 🎯 **WXT Framework** - 现代化浏览器扩展开发框架
- 🚀 **ES6 模块化** - 使用 import/export 语法
- ⚡ **热重载** - 开发时自动刷新扩展
- 🔄 **代码分割** - 自动优化资源加载
- 🌐 **跨浏览器** - 一套代码支持多浏览器

### 开发环境

```bash
# 安装依赖
npm install

# Chrome 开发模式（支持热重载）
npm run dev

# Firefox 开发模式
npm run dev:firefox

# 生产构建
npm run build

# Firefox 构建
npm run build:firefox

# 打包扩展文件
npm run zip
npm run zip:firefox
```

#### 开发环境配置

为了方便开发，项目已配置持久化浏览器数据目录，这样可以保存登录状态和Cookie，避免每次启动开发环境都需要重新登录B站。

配置文件：`web-ext.config.js`

**Chrome/Edge 浏览器：**
- 浏览器数据将保存在 `.wxt/chrome-data/` 目录下
- 该目录已在 `.gitignore` 中被忽略，不会被提交到版本控制
- 首次运行 `npm run dev` 后，登录B站的状态会被保存
- 后续开发时无需重复登录

**Firefox 浏览器：**
- 支持通过自定义配置文件实现持久化（需要额外步骤）
- **设置步骤**：
  1. 在Firefox中输入 `about:profiles`
  2. 创建新配置文件 `wxt-dev-profile` (可为任意名称，但需要在`web-ext.config.js`文件中填写对应的Profile名称)
  3. 点击 "Launch profile in new browser"
  4. 在新窗口中登录B站并保存状态
  5. 关闭窗口，运行 `npm run dev:firefox`
- ⚠️ **重要**：直接在开发模式窗口中的登录不会被保存，必须先在正常Firefox窗口中建立登录状态

### 项目结构
```
bilibili-youtube-danmaku/
├── entrypoints/          # 扩展入口点
│   ├── background/       # 后台脚本
│   ├── content/          # YouTube 内容脚本
│   ├── quark.content/    # 夸克网盘 内容脚本
│   └── popup/            # 弹窗界面
├── utils/                # 工具模块  
├── public/               # 静态资源
└── wxt.config.js         # WXT 配置文件
```


## 📝 更新日志

### 2026-11-25
2.0.1
- ✨ 项目转到 GitHub 账号 aha-duoduoduo 继续维护，公共匹配库和弹窗中的社交链接改为从新仓库读取。
- ⚙️ 修复弹幕列表中含有 `<`、`>` 等字符的弹幕显示不完整的问题。

### 2026-05-15
2.0.0
  更新：
- ✨ 无需任何设置，插件会自动按视频标题搜索 B 站结果，并根据标题匹配度自动加载弹幕。
- ✨ YouTube 默认使用新版标题搜索识别，不再要求先关联 UP 主。
- ✨ 夸克网盘支持自动按视频标题搜索 B 站结果，并根据标题匹配度自动加载弹幕。
- ✨ 当多个结果高于匹配度时，默认选择“弹幕最多”的结果，也可设置为“弹出选择”，在结果中手动选择。
- ✨ YouTube 保留旧版识别模式，可在 Popup 的“识别模式”中切换。

  修复：
- ⚙️ 修复 YouTube 支持 SPA 页面导致无法匹配弹幕的问题（重大历史遗留问题🤣，需使用新版匹配模式）。
- ⚙️ 修复部分搜索关键词导致 B 站搜索请求失败的问题。
- ⚙️ B 站接口签名参数增加 6 小时缓存，减少重复请求和启动等待。

### 2026-01-19
1.2.0
- ✨ 新增夸克网盘视频播放页弹幕支持
- ✨ 智能搜索：自动根据视频标题搜索 B 站匹配视频
- ✨ 悬浮弹窗：鼠标悬浮「B站弹幕」按钮即可选择匹配视频
- ✨ 自定义搜索：支持手动修改搜索关键词重新搜索
- ✨ 一键加载：点击搜索结果直接下载并显示弹幕

### 2025-08-19
1.1.5
- ✨ 优化了标题匹配功能
- ✨ 优化了智能搜索时的关键词
- ✨ 增加了广告片段弹幕自动跳过功能，感谢 @[BilibiliSponsorBlock项目](https://github.com/hanydd/BilibiliSponsorBlock) 

### 2025-08-19
1.1.3
- ✨ 修复了部分浏览器下的弹幕闪烁问题
- ✨ 提升了部分浏览器的性能

### 2025-08-18
1.1.2
- ✨ 更换了 Web Animations API 以实现 Safari 和 Firefox 的兼容
- ✨ 支持四个主流浏览器完整版本构建：Chrome、Firefox、Edge、Safari
- ✨ 优化了动画性能，提供更流畅的弹幕显示体验

### 2025-08-17
1.1.1 
- ✨WXT 框架迁移，感谢 @[lemonteaau](https://github.com/lemonteaau) ）
- ✨修复了弹幕 Z-index 问题，感谢 @[lemonteaau](https://github.com/lemonteaau) ）
- ✨增加了 10% 的弹幕覆盖范围

### 2025-08-08
1.1.0
- ✨ 添加智能搜索 up 主 功能，没有绑定 UP 主时可以快速搜索 UP 主（感谢 @[luoling8192](https://github.com/luoling8192) ）
- ✨ 时间轴偏移功能优化，可以手动输入时间（有朋友反馈部分视频偏移长达五分钟）

### 2025-08-06
1.0.9
- ✨ 优化了视频标题匹配模式
- ✨ 提供了公共匹配库

### 2025-08-05
1.0.8
- ✨ 添加多语言标题自动匹配功能（感谢 @[lemonteaau](https://github.com/lemonteaau) ）

1.0.7
- ✨ 支持 “哔哩哔哩动画Anime Made By Bilibili ” 频道自动获取原创番剧弹幕

### 2025-08-04
1.0.6
- ✨ 优化了视频标题匹配模式
- ⚡ 提高了弹幕帧率

### [☕️支持我～](https://github.com/aha-duoduoduo/bilibili-youtube-danmaku/blob/main/DONATE.md)
