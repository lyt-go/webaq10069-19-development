# 实测档案（2026-12-10 流程实测）

同名分片 `/profile.js` 两次发布的真实下载档案。现有业务表只登记体积数字，分不清两笔真实
下载分别来自哪一次浏览器操作；这份归档补上这一层：每条观察都带入口、会话、发布版本、
实际大小与文件指纹，只追加不改写，可以反复查勘。

## 文件

| 文件 | 内容 |
| --- | --- |
| `observations.json` | 实测档案本体，5 条观察（OBS-0001～OBS-0005），与应用内「实测档案」页共用同一份结构 |
| `releases/r1/profile.js` | 发布 r1 的实际制品（真实下载到的响应体，2329B） |
| `releases/r2/profile.js` | 发布 r2 的实际制品（同一脚本路径，不同内容，2470B） |
| `receipts.txt` | 流程中每一次登记 / 动作的回执原文 |
| `localstorage-snapshot.json` | 流程结束时浏览器 localStorage 快照（业务表 + 实测档案） |

## 时间线（对应 receipts.txt）

1. 两个入口各做一次真实观察：`OBS-0001`（index.html / SES-20261210-A）、
   `OBS-0002`（desk.html / SES-20261210-B），同为 r1 内容，指纹一致。
2. 观察登记成体积统计并完成体积观测（`SIZE-0006` 已确认），工程师退出；
   同一份观察登记成文件名哈希原记录（`HASH-0006`，附注 `观察档案:OBS-0001`）。
3. 换上新发布 r2：同一脚本路径返回不同内容。复查人重新进入文件名哈希，
   保持选择旧观察（OBS-0001）先复跑再确认，回执均为
   「需要一次能取得原内容的复跑」，确认被拦截，记录保持「草稿」；
   新响应只另存为 `OBS-0003`，原观察未被替代。
4. 取回旧文件（`releases/r1/profile.js`）按同一归档复核，回执「已采用旧证据」（`OBS-0004`）；
   旧内容重新发布后复跑取得原内容（`OBS-0005`），确认放行，`HASH-0006` 状态「已确认」。

## 复核方法

不依赖应用，直接用系统工具核对实际大小与指纹：

```bash
sha256sum releases/r1/profile.js releases/r2/profile.js
wc -c releases/r1/profile.js releases/r2/profile.js
```

结果应与 `observations.json` 中对应观察的 `fingerprint` / `bytes` 一致：

- r1：`0b6f77bb880f0bcbe9d7b3840a6d07fd253fd931c86bd56724aeb886536c3304`，2329 字节
- r2：`ff39b97cad255a677ac1e7468d7ac7b8405174b2f23e102e77f9b1b8f85b2308`，2470 字节

## 重跑整个流程

```bash
cd frontend
npm run dev          # 终端 1：起 dev server
npm run observe:flow # 终端 2：重放四阶段流程，重建本归档
```

应用内入口：侧边导航「实测档案」（`/observations`）可查看归档、做新的真实观察、
复核取回的文件；「文件名哈希」模块的「确认哈希 / 复跑观测」会按归档给出三类回执：
已采用旧证据 / 需要一次能取得原内容的复跑 / 旧资料不能继续用于当前核对。
