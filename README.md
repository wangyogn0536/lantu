# 蓝图：智能硬件方案工作台

蓝图是一个基于 React/Vite 的本地智能硬件方案工作台：输入产品想法后生成硬件方案、物料清单、接线与装配预览，并由本地 API 负责账号、项目版本、元件目录和 AI 请求。

## 分支

- `main`：前后端集成基线，保留完整可运行工程。
- `frontend`：前端分支，保留 React/Vite 页面、浏览器端方案/预览逻辑和 `public/` 静态资源；服务端 API 代码不放在此分支。
- `backend`：后端分支，保留 `server/` API、SQLite 持久化、模型调用和后端依赖的共享校验/目录模块；页面与静态资源不放在此分支。

后端会复用少量 `src/` 共享纯逻辑（外观校验、预览意图、装配布局、淘宝元件匹配），这些文件在 `backend` 分支中保留，避免复制两套业务规则。

## 本地运行（`main`）

需要 Node.js `>=22.13.0`：

```bash
npm install
cp .env.example .env.local
# 在 .env.local 中填写模型密钥（不要提交该文件）
npm run dev
```

常用检查：

```bash
npm test
npm run build
```

## 配置与数据

- `.env.local` 仅放本机密钥，已被 `.gitignore` 忽略。
- `.blueprint-data/` 是本地 SQLite 数据和生成图片缓存，已被忽略，不上传到 GitHub。
- `dist/`、`node_modules/` 仅为本机构建产物和依赖，也不上传。
