# 后端交接清单

当前仓库已经只保留前端。原来的 Node/Vite 后端脚手架不再参与前端启动；后端由同事按下面的接口契约重新实现即可。旧实现只保留在 Git 历史/旧分支中作参考，不要把旧 SQLite 数据库或密钥复制到新服务。

## 1. 前端实际依赖的接口

所有请求默认使用同源 `/api`。如果后端独立域名，前端设置 `VITE_API_BASE_URL`，并允许携带 Cookie。

| 方法 | 路径 | 请求重点 | 前端期望 |
|---|---|---|---|
| GET | `/api/auth/session` | Cookie | `{user:null}` 或 `{user:{id,username}}` |
| POST | `/api/auth/register` | `{username,password}` | `{user}`，同时设置登录 Cookie |
| POST | `/api/auth/login` | `{username,password}` | `{user}`，同时设置登录 Cookie |
| POST | `/api/auth/logout` | Cookie | `{user:null}`，撤销会话 |
| POST | `/api/refine` | `{prompt,accountId}` | `{refinement:{summary,questions}}`，恰好 3 个问题、每题 3 个选项 |
| POST | `/api/plan` | `{prompt,accountId,refinement?}` | `{id,projectId,revision,plan,coverError?}` |
| POST | `/api/layout` | `{accountId,context:{summary,structure,nodes},cover?}` | `{layout}` |
| POST | `/api/chat` | `{accountId,requestId,prompt,cover?,context}` | `{reply,kind}`；`kind` 为 `answer`、`edit` 或 `image`，编辑/改图时附带 `plan` 或 `imageEdit` |
| POST | `/api/chat/stop` | `{accountId,requestId}` | `{}`，只停止当前账号的当前请求 |
| GET | `/api/projects` | Cookie | `{projects:[metadata...]}` |
| POST | `/api/projects` | `{project,reason?,id?}` | 创建项目并返回 `{project,metadata}` |
| GET | `/api/projects/:id` | Cookie | `{project,metadata,revisions}` |
| POST | `/api/projects/:id/revisions` | `{project,expectedRevision?,reason?}` | 新建不可变修订 |
| POST | `/api/projects/:id/restore` | `{revision,reason?}` | 从旧修订恢复为新修订 |
| GET | `/api/cover?id=...` | Cookie | JPEG；未完成时返回 `{status:"pending"}` 等状态 |
| GET | `/api/cover?id=...&versions=1` | Cookie | `{versions}` |
| POST | `/api/cover?id=...&view=...&source=...` | `{accountId,plan,imageEdit?}` | `{status}`，生成概览/结构图 |
| POST | `/api/taobao/search` | `{query}` | `{items}` |
| POST | `/api/taobao/catalog` | `{parts}` | `{items}`，数组长度与物料行一致 |
| GET | `/api/taobao/image?id=...` | Cookie | 商品图片二进制 |

请求失败时前端读取 JSON 的 `error` 和可选 `code` 字段；HTTP 状态码应保持有意义（401 未登录、403 来源不允许、409 冲突、429 忙、5xx 上游错误）。

## 2. 核心数据结构

`plan` 至少包含：`title`、`summary`、`features`、`assumptions`、`architecture`、`parts`、`sourcing`、`wiring`、`firmware`、`structure`、`appearance`、`tests`、`risks`、`nextSteps`。

`parts` 每行包含：`name`、`model`、`quantity`、`unitPrice`、`reason`、`alternative`。`wiring` 每行包含：`from`、`to`、`signal`、`note`。

项目快照由前端保存聊天、问答、方案、改图提案、修订号和概览图版本；后端不要丢掉未知字段，以便前端升级时兼容旧项目。

## 3. 账号、跨域和安全要求

- Cookie 名称可继续使用 `blueprint_session`，应为 HttpOnly；前端请求使用 `credentials: 'include'`。
- 独立域名部署时配置明确的前端 Origin，不要使用 `*`；HTTPS 环境开启 Secure Cookie。
- 不把模型密钥、密码、会话令牌、SQLite 文件或图片缓存提交给同事或 GitHub。
- 前端传入的 `accountId` 只能作为校验条件，真正身份以会话 Cookie 为准。

## 4. 可交给同事的参考材料

- 前端 API 调用入口：`frontend/src/api.js`、`frontend/src/plan.js`、`frontend/src/Account.jsx`、`frontend/src/OverviewImage.jsx`。
- 纯业务规则：`frontend/src/shared/preview.js`、`previewIntent.js`、`mech/model.js`、`taobao.js`、`taobaoCatalog.json`。后端可复用或按新架构重写，不要让后端反向依赖 React 页面。
- 旧后端模块的职责：账号/会话、项目修订、图片任务、模型调用、元件目录、淘宝检索、局域网校验。旧实现只用于理解行为，不是新后台的强制结构。
- 配置名称参考：`DEEPSEEK_API_KEY`、`ARK_API_KEY`、`TAOBAO_APP_KEY`、`TAOBAO_APP_SECRET`、`TAOBAO_ADZONE_ID`。只提供 `.env.example`，不要提供真实值。

## 5. 联调验收

1. 注册、登录、刷新页面后 `/api/auth/session` 能恢复用户。
2. 前端能完成需求摘要 → 三问 → 生成方案，且未登录不能调用生成接口。
3. 方案聊天、停止请求、确认改图和项目修订能按账号隔离。
4. 前端设置 `VITE_API_PROXY_TARGET` 后，所有 `/api` 请求都能走同事后端；不再依赖旧 Vite 后端中间件。
