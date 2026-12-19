# 蓝图：前后端分离的智能硬件方案工作台

蓝图是一个智能硬件方案工作台：输入产品想法后生成硬件方案、物料清单、接线与装配预览。

## 项目结构

```text
frontend/                 React + Vite 前端
  src/                    页面、交互、三维预览
  public/                 前端静态资源
  vite.config.mjs        独立前端开发/构建配置
backend/                  Node.js 后端
  server/                 API、账号、项目库、AI 和元件目录
  index.mjs              独立 HTTP 服务入口
shared/                   前后端共用的纯业务规则
  preview.js              外观数据校验与默认外观
  previewIntent.js       出图意图判断
  mech/model.js          装配布局规则
  taobao.js              元件型号匹配
 test/                    跨前后端集成测试
```

前端和后端已经是两个独立目录、两个独立 `package.json` 和两个独立进程。`shared/` 只放无 UI、无数据库副作用的共用逻辑，避免前后端各维护一套规则。

## 启动方式

需要 Node.js `>=22.13.0`。

### 1. 安装依赖

```bash
npm run install:frontend
npm run install:backend
```

### 2. 配置后端

```bash
cp backend/.env.example backend/.env.local
# 填写 DEEPSEEK_API_KEY、ARK_API_KEY；不要提交 .env.local
```

已有旧版根目录 `.env.local` 也会被后端兼容读取。

### 3. 分别启动两个进程

终端一：

```bash
npm run dev:backend
```

后端默认监听 `http://127.0.0.1:5174`。

终端二：

```bash
npm run dev:frontend
```

前端默认监听 `http://127.0.0.1:5173`，开发服务器会把 `/api` 代理到后端。

生产构建：

```bash
npm run build
```

若前后端部署在不同域名，复制 `frontend/.env.example` 为 `frontend/.env.local`，设置 `VITE_API_BASE_URL`；后端则配置允许的前端 Origin，并使用 HTTPS 或同站点部署会话 Cookie。

## 测试

```bash
npm test
# 或
npm --prefix backend test
```

## 数据与密钥

- `.env.local`、`frontend/.env.local`、`backend/.env.local` 不提交。
- `.blueprint-data/` 是后端本地 SQLite 数据和图片缓存，不提交。
- `node_modules/`、前端 `dist/` 不提交。
