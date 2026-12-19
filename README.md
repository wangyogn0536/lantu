# 蓝图前端

当前仓库只保留蓝图前端，原来的后端脚手架已从工作目录移除。后端由同事维护，前端只通过 HTTP API 与它连接。

## 目录

```text
frontend/
  src/                  React 页面、交互、三维预览和 API 客户端
  src/shared/           前端需要的纯业务规则与元件目录
  public/               静态资源
  vite.config.mjs       前端独立构建配置
BACKEND_HANDOFF.md     给后端同事的接口与交接清单
```

## 启动前端

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

- `VITE_API_BASE_URL`：生产环境后端 API 根地址；留空时请求同源 `/api`。
- `VITE_API_PROXY_TARGET`：本地开发时填写同事后端地址，例如 `http://127.0.0.1:8080`，Vite 只代理 `/api`。
- 前端不再包含旧后端代码、SQLite 数据库、模型密钥或旧后端启动入口。

## 构建

```bash
cd frontend
npm run build
```
