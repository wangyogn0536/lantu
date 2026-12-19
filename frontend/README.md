# 蓝图前端

这是独立的 React/Vite 前端工程。API 请求统一经过 `src/api.js`，默认使用同源 `/api`；与同事后端联调时，在 `.env.local` 设置 `VITE_API_PROXY_TARGET` 或 `VITE_API_BASE_URL`。

```bash
npm install
npm run dev
npm run build
```
