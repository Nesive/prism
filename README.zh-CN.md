# Prism

[English](./README.md)

基于 Cloudflare Workers 构建的自托管身份认证平台，适用于使用 OAuth 2.0、OpenID Connect 或 SAML 2.0 的应用。无需服务器，几分钟内即可全球部署。

## 功能特性

- **OAuth 2.0 + OpenID Connect** — 授权码 + PKCE、RS256 ID Token、令牌内省 / 撤销、UserInfo、Discovery、JWKS
- **SAML 2.0 身份提供方** — 登录仅支持 SAML 的应用：元数据、签名断言、按应用配置 ACS URL 与 NameID
- **步骤提升 2FA** — 服务端发起、行动钉死的二次确认；为高风险操作提供 sudo 宽限期
- **社交与联邦登录** — GitHub、Google、Microsoft、Discord、Telegram、X、Cloudflare，Generic OIDC、Generic OAuth 2 — 同一类型可多源
- **多因素认证** — 单账号多 TOTP 认证器、Passkey（WebAuthn）、GPG 公钥（含 ML-DSA）、备用码
- **团队** — 应用与域名的共享所有权；角色、邀请、所有权转移、站点级加入门槛
- **应用注册** — 用户自助创建应用（OAuth 与 SAML）；管理员可验证；支持跨应用 scope
- **域名验证** — 每个域名可在 DNS TXT、HTML meta、`.well-known` 中任选一种，自动重新核验
- **机器人防护** — Cloudflare Turnstile、hCaptcha、reCAPTCHA v3、极验或 Cap（工作量证明）；同时可门禁 2FA
- **Webhook 与通知** — 用户 + 管理员 webhook、应用事件流（webhook / SSE / WebSocket）、邮件 + Telegram 通知，规则引擎做精细路由
- **公开资料** — 可选启用 `/u/<username>` 与 `/t/<team-id>`，按字段控制可见性，支持 GPG 公钥与 GitHub README 同步
- **数据库加密** — AES-GCM 信封 + keyed HMAC，根植于 Cloudflare Secrets Store 绑定
- **管理面板** — 用户/应用/团队审核、审计日志、登录错误、完整站点配置
- **高度可定制** — 站点名称、图标、主题色、自定义 CSS、邮件 / 验证码 provider
- **边缘原生 + SSR** — Cloudflare Workers + D1 + KV + R2，React 19 服务端渲染，零服务器

## 技术栈

| 层级        | 技术                           |
| ----------- | ------------------------------ |
| 运行时      | Cloudflare Workers             |
| 路由框架    | Hono v4                        |
| 数据库      | Cloudflare D1（SQLite）        |
| 缓存 / 会话 | Cloudflare KV                  |
| 文件存储    | Cloudflare R2                  |
| 前端        | React 19 + FluentUI v9         |
| 前端路由    | React Router v7                |
| 状态管理    | Zustand v5 + TanStack Query v5 |

## 快速开始

你需要 [Bun](https://bun.sh) 和一个 Cloudflare 账号（免费套餐即可）。

```bash
git clone https://github.com/siiway/prism
cd prism/app
bun install
bun run setup
```

setup 会登录你的 Cloudflare 账号、询问你的 URL、创建数据库和存储，然后部署。打开你的 URL 创建管理员账号。详见[快速开始](https://docs.siiway.org/zh-CN/prism/getting-started)。

更新：在 `app/` 中运行 `git pull`、`bun install`、`bun run deploy`。

参与 Prism 开发请参阅 [CONTRIBUTING.md](./.github/CONTRIBUTING.md)。

## 文档

- [快速开始](https://docs.siiway.org/zh-CN/prism/getting-started) — 完整配置流程
- [配置说明](https://docs.siiway.org/zh-CN/prism/configuration) — 所有站点配置项 + Wrangler 绑定
- [管理员指南](https://docs.siiway.org/zh-CN/prism/admin) — 用户、应用、团队与配置管理
- [API 参考](https://docs.siiway.org/zh-CN/prism/api) — REST API 文档
- [OAuth / OIDC 指南](https://docs.siiway.org/zh-CN/prism/oauth) — 将 Prism 作为身份提供商集成
- [SAML 指南](https://docs.siiway.org/zh-CN/prism/saml) — 登录使用 SAML 2.0 的应用
- [团队](https://docs.siiway.org/zh-CN/prism/teams) — 共享应用与域名的所有权
- [通知](https://docs.siiway.org/zh-CN/prism/notifications) — 邮件与 Telegram 通知规则
- [审计日志](https://docs.siiway.org/zh-CN/prism/audit-logs) 与 [应用通知](https://docs.siiway.org/zh-CN/prism/app-notifications) — 审计 Webhook 与应用事件流
- [跨应用权限](https://docs.siiway.org/zh-CN/prism/app-permissions) — 把 scope 暴露给其他应用
- [个人访问令牌](https://docs.siiway.org/zh-CN/prism/personal-access-tokens) 与 [公开资料](https://docs.siiway.org/zh-CN/prism/public-profile)

## 许可证

GNU 通用公共许可证 3.0，详见 [LICENSE](./LICENSE)。第三方许可证见 [NOTICE.md](./NOTICE.md)。

## 关于此 fork

本仓库是 [siiway/prism](https://github.com/siiway/prism) 的 fork
（GPL-3.0；上游署名见 [LICENSE](./LICENSE) 与 [NOTICE.md](./NOTICE.md)），
基于上游提交 `6d29eb6`。平台本身来自上游；此 fork 在其上叠加私有部署的
加固与呈现，拆成小而可独立审查的提交，以便继续合并上游更新：

- 棱镜折射主题登录 / 二次验证页面，密码最短 12 位。
- OAuth 授权决定单飞守卫（绝不重复提交），Telegram 审计通知中文化。
- KV 中的签名材料（RS256 私钥、ML-DSA 种子、会话 JWT 密钥、Cap RSW 因子）
  用 `SECRETS_KEY` 信封加密；管理员可触发 RS256 轮换，宽限期内 JWKS 双钥。
- 密码哈希加 `SECRETS_KEY` 派生 HMAC pepper（`pbkdf2p1:`），旧哈希登录时
  透明升级。
- 管理员签发一次性密码重置链接（30 分钟、只存哈希、无邮件依赖）；使用后
  撤销全部会话与刷新令牌。
- 后端通道登出逐客户端审计，且每次凭据撤销都发送，不只登出时。
- 安全默认开关：SAML、公开资料、用户自建团队（含子团队）默认关闭，
  管理员逐项开启；社交登录无预置来源。
- 依 OSV 审计升级依赖，`overrides` 钉住传递依赖修复版。

### 部署此 fork

`app/wrangler.jsonc` 含账号专属资源 ID，已被 gitignore。复制模板并填入
你自己的 Cloudflare 资源（D1 数据库、两个 KV 命名空间、Secrets Store
密钥、域名）：

```bash
cp app/wrangler.example.jsonc app/wrangler.jsonc
# 编辑 app/wrangler.jsonc：database_id、KV id、store_id、APP_URL、routes
cd app
bun install
bun run db:migrate:prod   # 对远程数据库应用 D1 迁移
bun run deploy
```

首次使用前先绑定 `SECRETS_KEY`（Secrets Store 中的 32 字节 base64url
密钥）：没有它，密钥与签名材料会回落明文存储，密码哈希也不加 pepper。
请备份该密钥——丢失后加密值与 pepper 密码哈希都无法恢复。部署后立即创建
首个管理员（或预先创建），私有实例请在**管理 → 设置**中关闭公开注册。

登录场景的展示字体（ZhuZiAWan）从同源路径
`/fonts/zhuziwan/ZhuZiAWan-<n>.woff2` 加载。字体切片由部署方提供并已被
gitignore（`app/public/fonts/`）：构建前放入该目录，或由自己的资产主机在
该路径提供。没有字体文件时登录页回落系统字体栈。
