# Folio

为工科学习而做的手机笔记 App。网页版装到主屏幕后像原生 App 一样使用（PWA），数据全部保存在本机浏览器（IndexedDB）。

## 功能
- **页面**：无限层级页面树、封面、图标、收藏、移动、副本、回收站、页面历史（自动版本）
- **块编辑器**：标题、待办、列表、开关、引用、提示框、分割线、代码高亮、图片（粘贴/相册）、行内与块级 LaTeX 公式（带公式键盘）、子页面、`/` 斜杠命令、键盘工具条
- **数据库**：表格、看板、日历、画廊、时间线、列表六种视图；文本/数字/单选/多选/状态/日期/复选框/网址属性；筛选、排序、搜索、隐藏属性、多视图
- **插件 · 可视化工具**：Excalidraw 手绘白板、思维导图、函数绘图（支持 u(t)、rect、tri、sinc）、流程图（Mermaid）、信号框图（级联 + 反馈）
- **AI**：流式对话、深度思考、@ 页面作为上下文、回答存为页面或追加到页面；默认 DeepSeek V4.1 Flash，可添加任意 OpenAI 兼容模型（OpenAI、OpenRouter、通义、Kimi、硅基流动、Ollama…）
- **数据**：导入 Markdown、导出 Markdown、打印/PDF、全量备份与恢复

## 开发
```bash
npm install
npm run dev
npm run build
```
推送到 `main` 后 GitHub Actions 自动发布到 GitHub Pages。

## AI 跨域转发（可选）
`worker/proxy.js` 是一个 Cloudflare Worker，只在某些服务商不允许浏览器直连时需要。

## 署名
Tiptap、KaTeX、Excalidraw、Mermaid、Phosphor Icons（MIT）；Dexie.js（Apache-2.0）；Google Sans、Noto Serif SC（OFL）。DeepSeek 名称与标志归 DeepSeek 所有。

## 安卓 App

每次推送到 `main`，GitHub Actions（`.github/workflows/android.yml`）都会用 Capacitor 打包一个签名 APK，发布到 Releases（标签为 `v<package.json 里的版本号>`）。

- 语音识别和朗读走系统服务（`@capacitor-community/speech-recognition`、`text-to-speech`），需要麦克风权限。
- 默认用仓库里的公开测试密钥 `android/app/folio-debug.p12` 签名，保证每个版本都能覆盖升级。如果要用私有密钥，在仓库 Secrets 里配置 `FOLIO_KEYSTORE` 等环境变量即可。
