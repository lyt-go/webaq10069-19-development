// 实测档案全流程实测脚本。
//
// 流程（对应任务描述）：
//   阶段一  从两个不同入口（index.html / desk.html）各做一次真实观察，归档同一脚本路径；
//   阶段二  把观察登记成体积统计并完成这次体积观测，工程师随后退出；
//           同一份观察再登记成文件名哈希原记录（附注写死观察编号）；
//   阶段三  退出旧入口后立刻换上新发布：同一脚本路径 /profile.js 返回不同内容；
//           复查人重新进入文件名哈希，先复跑、再保持选择旧观察实际点击确认，
//           回执应是「需要一次能取得原内容的复跑」，且新响应不替代原观察；
//   阶段四  后续真正取到旧文件，按同一归档复核实际大小与指纹（回执「已采用旧证据」），
//           旧内容重新发布后复跑能取得原内容，确认放行；新的观察另外查到。
//
// 运行前提：dev server 已在 http://127.0.0.1:5173 运行（npm run dev）。
// 用法：npm run observe:flow
import fs from 'node:fs'
import path from 'node:path'

// npm run 的 cwd 是 frontend/；直接 node 运行时也允许用 FRONTEND_ROOT 指定
const ROOT = process.env.FRONTEND_ROOT ?? process.cwd()
const ARCHIVE_DIR = process.env.ARCHIVE_DIR ?? path.resolve(ROOT, '..', 'archives')
const BASE = process.env.OBSERVE_BASE ?? 'http://127.0.0.1:5173'
const SCRIPT_PATH = '/profile.js'
const PROFILE_FILE = path.join(ROOT, 'profile.js')

// —— localStorage 落盘 shim：浏览器存储在 Node 里持久化成档案文件，与页面共用同一套代码 ——
const STORE_FILE = path.join(ARCHIVE_DIR, 'localstorage-snapshot.json')
fs.mkdirSync(ARCHIVE_DIR, { recursive: true })
const storeData = fs.existsSync(STORE_FILE)
  ? JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'))
  : {}
function persist() {
  fs.writeFileSync(STORE_FILE, JSON.stringify(storeData, null, 2))
}
globalThis.window = {
  localStorage: {
    getItem: (key) => (key in storeData ? storeData[key] : null),
    setItem: (key, value) => {
      storeData[key] = String(value)
      persist()
    },
    removeItem: (key) => {
      delete storeData[key]
      persist()
    },
  },
}

const receipts = []
function record(step, result) {
  const line = `[${step}] ${result.ok ? 'OK  ' : '拦截'} ${result.message}`
  receipts.push(line)
  console.log(line)
}
function note(line) {
  receipts.push(line)
  console.log(line)
}
function assert(condition, message) {
  if (!condition) throw new Error(`流程校验失败：${message}`)
}

// 归档重放：清掉旧观察，保证本次流程可重复执行
delete storeData['chunk-station:observations']
persist()

const { observeScript, verifyObtainedArtifact, sha256Hex } = await import('@/api/observe-service')
const { listObservations, observationsFor } = await import('@/data/observations')
const { runAction, runActionEx, registerObservationAsHash, registerObservationAsSize } = await import('@/api/local-service')
const { listRows } = await import('@/data/local-store')

// dev server 的 fetch 都走相对路径，这里补全成绝对地址
const realFetch = globalThis.fetch
globalThis.fetch = (url, init) => realFetch(new URL(url, BASE), init)

// 实际下载一次脚本，返回响应字节——制品留存以真实下载到的内容为准
async function downloadArtifact() {
  const res = await realFetch(new URL(SCRIPT_PATH, BASE), { cache: 'no-store' })
  if (!res.ok) throw new Error(`无法取得 ${SCRIPT_PATH}：HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// dev server 的文件监听失效是异步的：发布切换后轮询，直到同一脚本路径返回新内容
async function waitForServed(expected, label) {
  const expectedFp = await sha256Hex(expected)
  for (let attempt = 0; attempt < 100; attempt++) {
    const served = await downloadArtifact()
    if ((await sha256Hex(served)) === expectedFp) {
      note(`发布内容已生效（${label}，${served.byteLength}B，sha256:${expectedFp.slice(0, 12)}…）`)
      return served
    }
    await sleep(100)
  }
  throw new Error(`等待 ${label} 生效超时`)
}

async function waitForServedChange(previous, label) {
  const previousFp = await sha256Hex(previous)
  for (let attempt = 0; attempt < 100; attempt++) {
    const served = await downloadArtifact()
    if ((await sha256Hex(served)) !== previousFp) {
      note(`发布切换已生效（${label}，${served.byteLength}B，与上一发布不同）`)
      return served
    }
    await sleep(100)
  }
  throw new Error(`等待 ${label} 生效超时`)
}

// 开跑前等服务内容稳定（上一轮流程的恢复可能还在监听失效窗口里）
async function settleServed() {
  let last = await downloadArtifact()
  for (let attempt = 0; attempt < 20; attempt++) {
    await sleep(300)
    const now = await downloadArtifact()
    if ((await sha256Hex(now)) === (await sha256Hex(last))) {
      return now
    }
    last = now
  }
  throw new Error('dev server 内容长时间不稳定')
}

const originalContent = fs.readFileSync(PROFILE_FILE)

note(`实测档案流程开始：目标 ${BASE}${SCRIPT_PATH}`)

try {
  // 先等服务内容稳定，并留存 r1 实际制品（真实下载到的响应体）
  const r1Served = await settleServed()
  fs.mkdirSync(path.join(ARCHIVE_DIR, 'releases', 'r1'), { recursive: true })
  fs.writeFileSync(path.join(ARCHIVE_DIR, 'releases', 'r1', 'profile.js'), r1Served)

  // —— 阶段一：两个不同入口各做一次真实观察（同一脚本路径，发布 r1）——
  const obsIndex = await observeScript({
    scriptPath: SCRIPT_PATH,
    entrance: 'index.html',
    sessionId: 'SES-20261210-A',
    release: 'r1',
    kind: 'initial',
    note: '入口 index.html 的首次真实观察',
  })
  const obsDesk = await observeScript({
    scriptPath: SCRIPT_PATH,
    entrance: 'desk.html',
    sessionId: 'SES-20261210-B',
    release: 'r1',
    kind: 'initial',
    note: '入口 desk.html 的首次真实观察',
  })
  note(`阶段一：${obsIndex.id} ${obsIndex.entrance}/${obsIndex.sessionId} ${obsIndex.bytes}B sha256:${obsIndex.fingerprint.slice(0, 12)}…`)
  note(`阶段一：${obsDesk.id} ${obsDesk.entrance}/${obsDesk.sessionId} ${obsDesk.bytes}B sha256:${obsDesk.fingerprint.slice(0, 12)}…`)
  assert(obsIndex.fingerprint === obsDesk.fingerprint, '同一发布的两次观察指纹应一致')
  assert(obsIndex.entrance !== obsDesk.entrance && obsIndex.sessionId !== obsDesk.sessionId, '两笔下载应能分清入口与浏览器操作')
  assert(obsIndex.fingerprint === (await sha256Hex(r1Served)), '观察指纹应与留存制品一致')

  // —— 阶段二：完成体积观测并退出；同一份观察登记成文件名哈希原记录 ——
  const sizeReg = registerObservationAsSize(obsIndex)
  record('登记体积统计', sizeReg)
  const sizeId = Number(sizeReg.entry.id)
  record('完成体积观测（记录统计）', runAction('size', sizeId, '记录统计'))
  note('阶段二：体积观测已完成，工程师退出')

  const hashReg = registerObservationAsHash(obsIndex)
  record('登记文件名哈希（原记录）', hashReg)
  const hashId = Number(hashReg.entry.id)

  // —— 阶段三：换上新发布，同一脚本路径返回不同内容 ——
  const r2Content = Buffer.from(
    originalContent
      .toString()
      .replace("['东谷', 351, 127]", "['东谷', 351, 154], ['南麓', 154, 96]"),
  )
  assert(r2Content.toString() !== originalContent.toString(), 'r2 内容应与 r1 不同')
  fs.writeFileSync(PROFILE_FILE, r2Content)
  // 等 dev server 感知发布切换，并留存 r2 实际制品（真实下载到的响应体）
  const r2Served = await waitForServedChange(r1Served, 'r2')
  fs.mkdirSync(path.join(ARCHIVE_DIR, 'releases', 'r2'), { recursive: true })
  fs.writeFileSync(path.join(ARCHIVE_DIR, 'releases', 'r2', 'profile.js'), r2Served)
  note('阶段三：已换上新发布 r2，同一脚本路径 /profile.js 返回不同内容')

  // 复查人重新进入文件名哈希：先复跑，再保持选择旧观察实际点击确认
  record('复跑观测（新发布响应）', await runActionEx('hashes', hashId, '复跑观测', { sessionId: 'SES-20261210-C', release: 'r2' }))
  const confirmBlocked = await runActionEx('hashes', hashId, '确认哈希', { sessionId: 'SES-20261210-C', release: 'r2' })
  record('确认哈希（新发布响应）', confirmBlocked)
  assert(!confirmBlocked.ok, '新发布内容不应通过旧证据确认')
  assert(confirmBlocked.message.includes('需要一次能取得原内容的复跑'), '回执应说明需要复跑')
  const rowAfterBlock = listRows('hashes').find((row) => Number(row.id) === hashId)
  note(`确认被拦截，记录状态保持「${rowAfterBlock.status}」`)

  // 新响应不能替代原观察
  const keptOriginal = observationsFor(SCRIPT_PATH).find((obs) => obs.id === obsIndex.id)
  assert(keptOriginal && keptOriginal.fingerprint === obsIndex.fingerprint, '原观察不应被新响应替代')
  note('校验：新响应只另存为新观察，原观察未被替代')

  // —— 阶段四：真正取到旧文件，按同一归档复核实际大小与指纹 ——
  const obtained = fs.readFileSync(path.join(ARCHIVE_DIR, 'releases', 'r1', 'profile.js'))
  const obtainedFingerprint = await sha256Hex(obtained)
  record(
    '复核取回的旧文件',
    verifyObtainedArtifact(SCRIPT_PATH, obtained.byteLength, obtainedFingerprint, {
      entrance: 'index.html',
      sessionId: 'SES-20261210-D',
      note: '从 releases/r1 取回旧文件复核',
    }),
  )

  // 旧内容重新发布回同一路径：这次复跑能取得原内容，确认采用旧证据
  fs.writeFileSync(PROFILE_FILE, originalContent)
  await waitForServed(r1Served, '旧内容重新发布')
  note('阶段四：旧文件已取回并重新发布到同一脚本路径')
  const rerunOk = await runActionEx('hashes', hashId, '复跑观测', { sessionId: 'SES-20261210-D', release: 'r1' })
  record('复跑观测（取得原内容）', rerunOk)
  assert(rerunOk.ok, '取回原内容后复跑应成功')
  const confirmAdopted = await runActionEx('hashes', hashId, '确认哈希', { sessionId: 'SES-20261210-D', release: 'r1' })
  record('确认哈希（采用旧证据）', confirmAdopted)
  assert(confirmAdopted.ok && confirmAdopted.message.includes('已采用旧证据'), '回执应说明已采用旧证据')

  // 新的观察应另外查到
  note(`归档中「${SCRIPT_PATH}」的全部观察（新的观察另外查到）：`)
  for (const obs of observationsFor(SCRIPT_PATH)) {
    note(`  ${obs.id} ${obs.kind} ${obs.entrance}/${obs.sessionId} ${obs.release} ${obs.bytes}B sha256:${obs.fingerprint.slice(0, 12)}…`)
  }
  const kinds = new Set(observationsFor(SCRIPT_PATH).map((obs) => obs.kind))
  assert(kinds.has('initial') && kinds.has('rerun') && kinds.has('verify'), '归档应同时含首次观察、复跑与复核')

  // 落盘：实测档案与回执
  fs.writeFileSync(path.join(ARCHIVE_DIR, 'observations.json'), JSON.stringify(listObservations(), null, 2))
  note(`实测档案已写入 ${path.join(ARCHIVE_DIR, 'observations.json')}，共 ${listObservations().length} 条观察`)
  note('实测档案流程完成')
} finally {
  // 仓库里的脚本恢复为原内容；新发布制品保留在 archives/releases/r2/
  fs.writeFileSync(PROFILE_FILE, originalContent)
}
fs.writeFileSync(path.join(ARCHIVE_DIR, 'receipts.txt'), `${receipts.join('\n')}\n`)
