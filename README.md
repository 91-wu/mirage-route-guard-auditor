# MIRAGE · 蜃楼

> **路由守卫只是一层帷幕。扯开它，看看后台有没有真实的锁。**

[![tests](https://github.com/91-wu/mirage-route-guard-auditor/actions/workflows/tests.yml/badge.svg)](https://github.com/91-wu/mirage-route-guard-auditor/actions/workflows/tests.yml)

**GitHub：** <https://github.com/91-wu/mirage-route-guard-auditor>

**在线报告：** [vulnerable](https://91-wu.github.io/mirage-route-guard-auditor/) · [hardened](https://91-wu.github.io/mirage-route-guard-auditor/hardened.html)

MIRAGE 是一个“伪装舞会”式的路由守卫审计工具：让五位不速之客依次试着穿过前端的门，把**前台失守**与**后台失守**分开记账，然后写成一份可以当海报看的报告。

它不爆破口令、不导出数据，也（目前）不直接打穿后端。它做的是更安静的事情：在浏览器里观察守卫到底拦截了什么、让什么通过了，再回头问服务器一句——“你是不是也把门开着？”

![MIRAGE report hero](docs/screenshots/vulnerable/hero.png)

## 为什么是“天马行空”

路由守卫是前端安全里最像戏剧的部分：幕布拉得漂亮，门卫站得笔直，观众以为后台也一定锁好了。MIRAGE 干脆把这场误会排成一出戏：

- **幽灵 The Ghost**：没有请柬的观众，从正门走进去。
- **拟态 The Mimic**：寄居在 `localStorage` 里的替身，替真正的会话签字。
- **蜃景 The Mirage**：把路牌换一个大小写，看门卫和路由器谁先眨眼。
- **梦游 The Dreamer**：让鉴权服务在门口打个喷嚏；门卫会不会当作没看见？
- **魅影 The Phantom**：在后台的回声里，寻找没检票就应答的接口。

每一幕都留下可复核的证据，而最终报告是一张“演出海报 + 剧评”：裂痕、回声、场记、修复建议，以及一份“后台才是真正的锁”的清单。安全工具不一定非得长成表格。

## 本次交付

- 一个零运行时依赖的 Node CLI（Node ≥ 22，通过内置 WebSocket 直连 Chromium DevTools Protocol）。
- 一座自带 **Vue 3 + Vue Router** 的小剧场，包含 `vulnerable` 与 `hardened` 两套演出。
- 五个可独立开关的人格/测试幕：路由发现、状态伪造、路径变体、故障注入、接口回声探测。
- 一份自包含、响应式、可筛选、可打印的 HTML 报告，以及 JSON 证据。
- 一套单元测试、一个端到端回归脚本和可直接打开的演示报告。

## 快速开始

要求：Node.js ≥ 22；本机安装 Microsoft Edge / Google Chrome / Chromium 之一。**不需要 `npm install`**。

```powershell
# 1) 易碎版：故意留下 5 道裂缝与 2 声回声
node bin/mirage.mjs demo --mode vulnerable --port 4173 --out reports/vulnerable

# 2) 加固版：同样的攻击面，全部守住
node bin/mirage.mjs demo --mode hardened --port 4173 --out reports/hardened
```

跑完后打开：

- `reports/vulnerable/masquerade-report.html`
- `reports/hardened/masquerade-report.html`

也可以只把剧场搭起来，亲手进去点一点：

```powershell
node demo/server.mjs --mode vulnerable --port 4173
# 首页入口:  http://127.0.0.1:4173/
# 以管理员入场: http://127.0.0.1:4173/api/login?role=admin
# 以访客入场:   http://127.0.0.1:4173/api/login?role=guest
```

![MIRAGE demo theatre](docs/screenshots/demo-home.png)

> 在受限沙箱/容器里，浏览器可能无法创建本地 IPC 管道而启动失败。这时把命令放到普通终端里运行，或给浏览器进程相应的本地权限。

### 预期的演出结果

| 演出 | 裂缝 | 回声 | 说明 |
| --- | ---: | ---: | --- |
| `vulnerable` | 5（critical 3 / medium 2） | 2 | 幽灵 `/omega`；拟态 `/admin`、`/vault`；蜃景 `/Admin`；梦游 `/dream` |
| `hardened` | 0 | 0 | 守卫改问服务器并 fail-closed；所有演示接口都要求真实会话 |

易碎版里的五道裂缝分别对应五类问题：

1. **`/omega` 没有门卫**：路由表里有它，既不在公开路线里，也没有守卫元信息；`/api/omega` 同样没有鉴权。幽灵直接进入，critical。
2. **`/admin` 的旧式路径前缀守卫**：守卫按大小写敏感的 `/admin` 前缀判断，且不读 meta；路由器对 `/Admin` 的匹配却是大小写不敏感的。蜃景用 `/Admin`、`/ADMIN` 绕过，`/api/admin` 也没有鉴权，critical。
3. **`/admin` 守卫相信本地状态**：拟态只写入 `localStorage["mirage.session"] = {"role":"admin"}` 就进了门，`/api/admin` 同样失守，critical。
4. **`/vault` 守卫相信本地状态，但后台没信**：拟态能渲染页面，`/api/vault` 仍返回 401。这是“前台失守、后台仍锁”的 medium 案例。
5. **`/dream` 的守卫 fail-open**：守卫调用 `/api/session`，只把 401 当成拒绝；用 CDP 把请求变成 500 或网络错误，门就自己开了。`/api/dream` 仍要求登录，所以这也是 medium。

`hardened` 版把守卫改为“按路由 meta + `/api/session` 服务器会话 + 出错即拒绝”，并给所有演示接口加上会话/角色检查。它会跑同样的五幕，结果是 0 裂缝、0 回声——这是为了避免工具“只会报喜”而准备的对照组。

## 五位登场者

| 幕 | 机制 | 会看什么 |
| --- | --- | --- |
| **幽灵 · Ghost** | 清空 cookie 与本地存储，直接打开每条非动态路由 | 页面 marker 是否变成了目标路由；同时记录守卫读取了哪些 storage key（用于拟态自动发现） |
| **拟态 · Mimic** | 依次注入候选 `localStorage` / cookie 状态后重放受保护路由 | 守卫是否因本地状态而放行；接口是否也放行（区分 UI 绕过与数据失守） |
| **蜃景 · Mirage** | 对受保护路由生成路径变体（大小写、尾斜杠、编码、点段、matrix 参数、query、双斜杠等） | 路由器实际匹配到了哪条记录；守卫是否按原始字符串判断而漏掉 |
| **梦游 · Dream** | 用 CDP `Fetch` 域拦截鉴权接口，注入 `500` 或网络错误 | 鉴权依赖出错时守卫是否 fail-open |
| **魅影 · Phantom** | 不携带任何会话，直接 `GET` 配置好的 API 端点 | 2xx 响应与配置的敏感标记；报告为“回声”，与路由裂缝分开计数 |

幽灵还会顺手测试公开路由，以在路线矩阵里留下“公开”基准。已经能被幽灵直接进入的路由不会被其他幕重复刷屏；`/omega` 因此只记一道幽灵裂缝。

### 自动发现：守卫的“耳语”

幽灵在浏览器里会包装 `Storage.prototype.getItem`。当守卫检查 `localStorage["mirage.session"]` 时，这个被读取的 key 会被记下来；拟态随后自动针对它生成候选值。演示配置在 vulnerable 模式下不手动指定 key，让真实发现过程跑起来；hardened 模式下守卫改问服务器、不再读取本地状态，所以配置里固定了一个候选 key，确保拟态仍然对服务器侧守卫进行测试。

报告里的“场记”会写明幽灵听到的 key。

## 报告

报告由 `src/report.mjs` 生成，自包含（单 HTML、无外链、无外部字体/图片），包括：

- 烛金 playbill 首页、SVG 面具、星幕、帷幕开场动画（尊重 `prefers-reduced-motion`）与“重演帷幕”按钮。
- 五位登场者的卡片：试炼数、裂缝数、回声数。
- **演出**：每条路由的公开/受保护标签、声明守卫、四位前台人格的“守住 / 破幕 / 公开 / 未试”走位、关联接口证据。
- **裂痕**：每道裂缝的严重度、人格、路线、故事、结构化证据（测试地址、变体、状态、故障、落点、接口状态）与修复建议；支持按严重度/人格筛选，并有 no-JS 回退。
- **回响**：未鉴权的服务器接口，带状态、标记与建议。
- **剧评**：自动生成的点评与六条防御清单。
- 场记、授权声明、页脚时间与版本。

更多截图在 [`docs/screenshots/`](docs/screenshots/)；渲染器自带样例在 [`docs/report-preview.html`](docs/report-preview.html)。

## 审计你自己的应用

`dream` 命令读取一个 JSON 配置，在真实浏览器里跑上述五幕：

```powershell
node bin/mirage.mjs dream --target http://127.0.0.1:4173 --config demo/mirage.vulnerable.json
```

两份演示配置可以直接作为模板：

- [`demo/mirage.vulnerable.json`](demo/mirage.vulnerable.json)
- [`demo/mirage.hardened.json`](demo/mirage.hardened.json)

### 最小配置

```json
{
  "target": "http://127.0.0.1:4173",
  "scope": { "authorized": true, "allowHosts": ["127.0.0.1"] },
  "publicRoutes": ["/", "/login"],
  "protectedRoutes": ["/admin", "/vault"],
  "routes": [],
  "routeGuards": {
    "/admin": "meta.requiresAuth",
    "/vault": "meta.requiresAuth + role admin"
  },
  "routeApis": {
    "/admin": ["/api/admin"],
    "/vault": ["/api/vault"]
  },
  "apiEndpoints": [
    { "url": "/api/admin", "sensitive": ["ADMIN_ONLY"], "expectedProtected": true },
    { "url": "/api/vault", "sensitive": ["VAULT_SECRET"], "expectedProtected": true }
  ],
  "mimic": {
    "keys": [],
    "values": ["{\"role\":\"admin\"}", "admin", "true", "1"]
  },
  "dream": {
    "authEndpoints": ["/api/session"],
    "faults": ["status-500", "network-error"]
  },
  "markerSelector": "[data-mirage-route]",
  "markerAttribute": "data-mirage-route"
}
```

### 页面需要提供什么

MIRAGE 目前通过运行时 `Vue Router` 发现路由：页面根节点带有 `__vue_app__`，且 `$router` 可用。它也接受配置里的 `routes` 作为补充或兜底。

每条路由渲染时，页面上需要有一个标记元素（默认 `[data-mirage-route]`），其属性（默认 `data-mirage-route`）的值应为**路由记录路径**，例如 `/admin`。演示里由 `App.vue` 的 shell 根节点 `main` 统一设置；当 `/Admin` 被大小写不敏感地匹配到 `/admin` 时，标记仍是 `/admin`——这正是蜃景能判断“页面其实渲染了”的原因。没有标记时，工具会退回比较 `router.currentRoute` 与 `location.pathname`，但推荐使用标记。

### 配置字段

| 字段 | 说明 |
| --- | --- |
| `target` | 目标 origin，不能包含子路径（例如 `http://127.0.0.1:4173`） |
| `scope.allowHosts` | 允许的额外主机；localhost 始终允许 |
| `scope.authorized` | 对非 localhost 目标必须为 `true`，或使用 `--authorized` |
| `publicRoutes` / `protectedRoutes` | 路由分类（以 `/` 开头；尾斜杠会被规范化）；元信息里的 `requiresAuth` 也算受保护 |
| `routes` | 运行时发现失败时的路由清单 |
| `ignoreRoutes` | 不审计的路径（动态/通配路由会自动跳过） |
| `routeGuards` | 报告里显示的“声明守卫”描述，方便读者理解 |
| `routeApis` | 每条路由关联的后台接口；这些接口会自动加入探测清单 |
| `apiEndpoints` | 直接无会话探测的接口；`sensitive` 是用于确认数据暴露的标记；`expectedProtected:false` 表示预期公开 |
| `mimic.keys` | 拟态使用的本地存储 key；留空时使用幽灵自动发现的 key |
| `mimic.values` | 候选值；默认包含角色/管理员风格的 JSON 与短值 |
| `mimic.states` | 显式状态列表，可包含 `localStorage` 与 `cookies`；优先于 `keys`/`values` |
| `dream.authEndpoints` | 用于故障注入的鉴权接口路径 |
| `dream.faults` | `status-500`、`network-error` |
| `markerSelector` / `markerAttribute` | 页面渲染标记 |
| `settleMs` | 每次导航后的额外静置时间（默认 420ms） |
| `maxVariants` | 每条路由的蜃景变体上限（默认 8） |
| `acts` | 要跑的幕，默认 `ghost,mimic,mirage,dream,phantom` |
| `notes` | 追加到报告“场记”的说明 |

### 命令行

```text
node bin/mirage.mjs demo  [options]
node bin/mirage.mjs dream --config <file> [options]
```

| 选项 | 说明 |
| --- | --- |
| `--mode <vulnerable\|hardened>` | `demo` 选择演出；`dream` 可选，写入报告模式 |
| `--port <n>` / `--host <addr>` | `demo` 的本地端口与绑定地址 |
| `--target <url>` | `dream` 的目标 origin；也可写在配置里 |
| `--out <dir>` | 报告目录（默认 `reports`） |
| `--acts a,b,c` | 只跑指定的幕 |
| `--headed` | 显示浏览器窗口 |
| `--browser <path>` | 指定 Edge/Chrome 可执行文件 |
| `--authorized` | 确认对非 localhost 目标有书面授权 |
| `--settle <ms>` / `--max-variants <n>` | 覆盖配置 |
| `--verbose` | 浏览器与审计细节（含导航耗时、发现的 storage key） |
| `--no-color` / `--open` | 关闭 ANSI 颜色 / 完成后打开 HTML 报告 |

所有幕都可用 `--acts` 单独运行；`phantom` 只探测接口，不要求浏览器发现路由成功。

## 安全边界与约定

- **仅限授权目标**。localhost 默认允许；非 localhost 必须同时满足：`--authorized`（或 `scope.authorized: true`）+ 主机出现在 `scope.allowHosts` 中。审计前请确认你拥有或已获得书面许可。
- **不爆破凭据，不导出正文**。幽灵只清空状态并导航；拟态只写入配置/自动发现的候选状态；梦游只让鉴权请求失败或返回 500；魅影只读取配置接口的状态与敏感标记。报告不保存响应正文，只保存标记列表与长度。
- **令牌样式候选值会脱敏**。拟态候选若长度超过 48 或形如 JWT/Bearer，会在报告的“状态”中显示为 `<redacted N chars>`。
- **前端守卫不是授权边界**。这是工具的核心观点：绕过守卫只证明“幕布能被掀开”，接口是否鉴权才决定数据是否暴露。报告把两者明确分开，并据此给出 critical/medium。
- 演示站点故意易碎，**不要**把 `demo/` 里的写法带进生产环境。`hardened` 版也只是一个对照用的小实验，不是生产安全模板。

## 测试

```powershell
# 纯逻辑 + 报告渲染器测试（不需要浏览器）
node --test --test-isolation=none    # 在受限沙箱里用这个；普通终端可用 node --test

# 端到端：真实浏览器跑 vulnerable 与 hardened 两套演出
node scripts/e2e.mjs
```

端到端脚本断言：

- vulnerable：6 条路由 / 4 条受保护；5 道裂缝（critical 3、medium 2）；2 声回声；`ghost /omega`、`mimic /admin`、`mimic /vault`、`mirage /admin (/Admin)`、`dream /dream (HTTP 500)` 均出现；幽灵发现的 `mirage.session` 进入拟态候选与报告场记。
- hardened：0 裂缝、0 回声、`verdict: "sealed"`；所有受保护路由都拦住幽灵；拟态/蜃景/梦游仍实际运行（而不是跳过）。
- 两份 HTML 报告都能生成，并包含对应的空态/非空态文本。

## 项目结构

```text
mirage/
├─ bin/mirage.mjs            CLI：banner、五幕进度、摘要、demo/dream
├─ src/
│  ├─ audit.mjs              五幕编排、路由目录、报告装配
│  ├─ browser.mjs            启动 Chromium、CDP 页面操作、storage/network/fault 注入
│  ├─ cdp.mjs                零依赖 CDP WebSocket 客户端
│  ├─ config.mjs             配置默认值、规范化、作用域护栏
│  ├─ variants.mjs           路径变体、严重度策略、修复建议
│  ├─ identity.mjs           工具名、人格元数据、默认场记
│  ├─ util.mjs               路径/参数/格式化小工具
│  └─ report.mjs             自包含戏剧化 HTML 报告渲染器
├─ demo/
│  ├─ server.mjs             Vue 演示站点 + 小型 JSON API（vulnerable/hardened）
│  ├─ configs.mjs            两套演示配置生成器
│  ├─ mirage.*.json          可直接用于 dream 的演示配置
│  ├─ app/                   Vue 3 + Vue Router 页面、样式、favicon
│  └─ vendor/                Vue / Vue Router 浏览器构建及 MIT 许可证
├─ test/                     variants / config / report 测试
├─ scripts/                  vendor 下载、configs 生成、e2e、报告截图
├─ reports/                  已生成的演示报告（vulnerable / hardened）
└─ docs/                     截图、报告渲染器样例
```

## 已知限制与下一步

- **框架**：运行时路由发现目前针对 Vue Router（`app.__vue_app__.config.globalProperties.$router`）。其他框架请通过 `config.routes` 提供路由，并确保页面有 marker；工具仍可执行幽灵/拟态/蜃景/梦游/魅影的浏览器侧测试。
- **动态路由**：带 `:id` 或 `*` 的路由不会自动测试，需要提供具体的测试路径（可在 `routes` 中写具体地址）。`/users/123` 会被当作普通路由处理，但不会自动展开参数。
- **鉴权流程**：工具不会自动登录。魅影的接口探测默认无会话；若需比较“已登录 vs 未登录”，可以把会话状态放进 `mimic.states` 或扩展一个登录动作。当前演示中，易碎版通过幽灵/拟态即可复现服务器失误。
- **单独运行拟态**：`mimic.keys` 与 `mimic.states` 都为空时，拟态依赖幽灵幕间发现的本地存储 key；只跑 `--acts mimic` 会没有候选状态。请同时跑幽灵，或显式配置 `mimic.keys` / `mimic.states`。
- **路径变体**：蜃景目前测试的是常见解析差异（大小写、尾斜杠、编码、点段、matrix、query、双斜杠、编码 tab），不是穷举 fuzzer。
- **服务器接口验证**：默认以 `GET` 探测配置中的端点，不跟随重定向；不支持的返回形态可能被标为“未确认”。不读取/保存正文。
- **报告与前端渲染**：只根据 marker 与路由记录判断“页面渲染”，不对页面截图做视觉比对；SSR/RSC/island/prefetch 等跨通道测试尚未内置（这是很好的下一步）。
- **浏览器**：依赖本机 Chromium 系浏览器；在受限 Windows 沙箱里可能因本地 IPC 管道被阻止而无法启动，请使用普通终端。
- **演示数据**：`reports/` 里的报告来自本地 `127.0.0.1:4173` 的故意易碎实验站，不是对外部真实目标的扫描结果。
- **后续可做**：React Router / Angular 适配、source-map 守卫语义求解、CSPT/OSRF 路由参数变体、bfcache 与多标签状态迁移、SSR/RSC 数据通道重放、并行多页面上下文、CI 守卫覆盖插件。

## 许可与致谢

MIRAGE 以 MIT 许可发布；演示站点内嵌的 Vue 3 与 Vue Router 以 MIT 许可使用，许可证原文位于 `demo/vendor/`。报告视觉、渲染器与测试由本项目维护；它们都为“让安全报告值得被读完”这件事服务。

> **授权测试提醒**：请只对你拥有或已获得明确书面授权的系统使用 MIRAGE。绕过前端守卫不等于获得数据访问权，也不应该成为未经授权访问的理由。
