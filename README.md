# 资源拆包站

登记模块拆包记录，核对分片前后的加载体积与下载耗时变化。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue  全部业务模块共享工作台
│   ├── src/views/ObservationsView.vue  实测档案页（/observations）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/api/observe-service.ts 真实观察：下载脚本、量体积、算指纹、出回执
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   ├── src/data/observations.ts   实测档案存储（只追加，独立于业务表）
│   ├── desk.html|desk.js|profile.js  第二入口「现场路线图册」
│   ├── scripts/observe-flow.mjs   实测档案四阶段流程脚本（npm run observe:flow）
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── archives/                 一次完整流程跑出来的实测档案（可继续查勘）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 模块登记 | `module` | 模块登记 | 模块路径、导出符号、依赖数量 |
| 拆分策略 | `split` | 拆分策略 | 策略名称、分割依据、产出数量 |
| 导入图谱 | `imports` | 导入图谱 | 源模块、目标模块、导入方式 |
| 公共抽离 | `shared` | 公共抽离 | 抽离模块、复用次数、抽离体积 |
| 供应商库 | `vendor` | 供应商库 | 库名、版号、按需状态 |
| 入口清单 | `entry` | 入口清单 | 入口路径、挂载路由、首次加载 |
| 动态导入 | `dynamic` | 动态导入 | 目标模块、导入条件、触发方式 |
| 体积统计 | `size` | 体积统计 | 分片编号、压缩前、压缩后 |
| 死码检测 | `dead` | 死码检测 | 文件路径、函数名、引用链 |
| 循环依赖 | `cycled` | 循环依赖 | 起始模块、循环路径、依赖长度 |
| CSS抽离 | `extract` | CSS抽离 | 样式文件、提取规则、生成路径 |
| 文件名哈希 | `hashes` | 文件名哈希 | 原始路径、哈希算法、指纹字符 |
| 运行时块 | `runtime` | 运行时块 | 块标识、包含清单、更新标记 |
| 异步分块 | `async_chunk` | 异步分块 | 分块名称、触发路由、预加载标记 |
| 源码映射 | `sourcemap` | 源码映射 | 源映射文件、映射类型、覆盖模块 |
| 拆包报告 | `report2` | 拆包报告 | 报告标题、分析版本、改善建议 |
| 版本对比 | `compare2` | 版本对比 | 基准版本、对比版本、体积差异 |
| 压缩实验 | `brotli` | 压缩实验 | 算法名称、原体积、压缩体积 |

## 实测档案

业务表只登记体积数字：用户只凭同一个名字找到两个已发布的分片时，表里分不清这两笔真实
下载分别来自哪一次浏览器操作。实测档案补上这一层——每次真实观察都实际下载脚本，
把入口、会话（哪次浏览器操作）、发布版本、实际字节数与 SHA-256 文件指纹归档，
**只追加不改写**：新响应永远不能替代原观察。

- 入口：侧边导航「实测档案」（`/observations`）。两个页面入口（`index.html` 工作台、
  `desk.html` 路线图册）都能做真实观察；路线图册加载剖面脚本时自动归档一条。
- 联动：归档观察可一键登记成体积统计（体积观测）与文件名哈希（原记录，附注写死观察编号）。
- 回执：「文件名哈希」的「确认哈希 / 复跑观测」按归档给出三类回执——
  **已采用旧证据**（当前响应与归档原观察一致，确认放行）/
  **需要一次能取得原内容的复跑**（当前响应已是另一版本，新响应另存为新观察，确认拦截）/
  **旧资料不能继续用于当前核对**（归档里没有可对照的原始观察）。
- 复核：后续真正取到旧文件时，在实测档案页选择文件即可按同一归档核对实际大小与指纹；
  新的观察在归档里另外查到。

一次完整的四阶段流程（双入口观察 → 完成体积观测 → 换新发布后复跑/确认 → 取回旧文件复核）
已经跑过，产物在 `archives/`（含归档本体、两版实际制品、全部回执），重跑方式：

```bash
cd frontend
npm run dev          # 终端 1
npm run observe:flow # 终端 2，重建 archives/
```

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `chunk-station:entries` 这一项，或调用 `resetModule(模块)`。
- 实测档案存在独立的 `chunk-station:observations` 里，不随业务表重置，归档只追加。
