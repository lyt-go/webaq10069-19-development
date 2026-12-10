import {
  appendObservation,
  findObservation,
  latestObservationFor,
  listObservations,
  nextObservationId,
  observationsFor,
  originalObservationFor,
  type Observation,
  type ObservationKind,
} from '@/data/observations'
import { listRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'

// ===== 会话与入口：回答「这两笔真实下载分别来自哪一次浏览器操作」 =====

const SESSION_KEY = 'chunk-station:session'
let sessionCache: string | null = null

export function currentSessionId(): string {
  if (sessionCache) {
    return sessionCache
  }
  let stored: string | null = null
  try {
    stored =
      typeof window !== 'undefined' ? window.sessionStorage?.getItem(SESSION_KEY) ?? null : null
  } catch {
    stored = null
  }
  sessionCache =
    stored ?? `SES-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage?.setItem(SESSION_KEY, sessionCache)
    }
  } catch {
    /* 会话标识只尽力持久化 */
  }
  return sessionCache
}

export function currentEntrance(): string {
  if (typeof window !== 'undefined' && window.location?.pathname) {
    return window.location.pathname.endsWith('desk.html') ? 'desk.html' : 'index.html'
  }
  return 'index.html'
}

export function currentRelease(): string {
  const flagged = (window as unknown as { __RELEASE__?: string } | undefined)?.__RELEASE__
  return flagged ?? 'dev-current'
}

// ===== 真实观察：实际下载脚本，记录真实大小与文件指纹 =====

export async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function fetchCurrent(scriptPath: string): Promise<{ bytes: number; fingerprint: string }> {
  // no-store 绕开浏览器缓存；dev server 每次按当前文件内容出响应，
  // 不加额外参数——同一脚本路径的响应字节必须只随发布内容变化。
  const res = await fetch(scriptPath, { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`无法取得 ${scriptPath}：HTTP ${res.status}`)
  }
  const buf = await res.arrayBuffer()
  return { bytes: buf.byteLength, fingerprint: await sha256Hex(buf) }
}

export type ObserveOptions = {
  scriptPath: string
  entrance?: string
  sessionId?: string
  release?: string
  kind?: ObservationKind
  note?: string
}

export async function observeScript(options: ObserveOptions): Promise<Observation> {
  const current = await fetchCurrent(options.scriptPath)
  const observation: Observation = {
    id: nextObservationId(),
    scriptPath: options.scriptPath,
    entrance: options.entrance ?? currentEntrance(),
    sessionId: options.sessionId ?? currentSessionId(),
    release: options.release ?? currentRelease(),
    bytes: current.bytes,
    fingerprint: current.fingerprint,
    observedAt: new Date().toISOString(),
    kind: options.kind ?? 'initial',
    note: options.note ?? '',
  }
  return appendObservation(observation)
}

const fp12 = (fp: string) => `${fp.slice(0, 12)}…`

// 记录附注里写「观察档案:OBS-0001」即选定该条原观察；否则取同路径最早一条归档。
function linkedOriginal(row: EntryRow): Observation | undefined {
  const note = String(row['附注'] ?? '')
  const match = note.match(/OBS-\d+/)
  if (match) {
    const linked = findObservation(match[0])
    if (linked) {
      return linked
    }
  }
  return originalObservationFor(String(row['原始路径'] ?? ''))
}

// ===== 确认哈希前的归档判定：回执三选一 =====
// 1. 已采用旧证据：当前响应与归档原观察一致，确认放行；
// 2. 需要一次能取得原内容的复跑：当前响应已是另一版本，新响应另存为新观察，原观察不被替代；
// 3. 旧资料不能继续用于当前核对：归档里没有可对照的原始观察。

export type HashVerdict = {
  ok: boolean
  verdict: 'adopted' | 'rerun-needed' | 'unusable'
  message: string
  newObservation?: Observation
}

export type ObserveContext = { sessionId?: string; release?: string }

export async function judgeHashConfirmation(
  hashId: number,
  context: ObserveContext = {},
): Promise<HashVerdict> {
  const row = listRows('hashes').find((item) => Number(item.id) === hashId)
  if (!row) {
    return { ok: false, verdict: 'unusable', message: `没有找到编号为 ${hashId} 的文件名哈希` }
  }
  const scriptPath = String(row['原始路径'] ?? '')
  const original = linkedOriginal(row)
  if (!original) {
    return {
      ok: false,
      verdict: 'unusable',
      message: `旧资料不能继续用于当前核对：实测档案中没有「${scriptPath}」的原始观察，请先做真实观察`,
    }
  }
  const claimed = String(row['指纹字符'] ?? '').trim().toLowerCase()
  if (claimed && claimed !== original.fingerprint.toLowerCase()) {
    return {
      ok: false,
      verdict: 'unusable',
      message: `旧资料不能继续用于当前核对：登记指纹 ${fp12(claimed)} 与归档原观察 ${original.id} 的指纹 ${fp12(original.fingerprint)} 对不上`,
    }
  }
  const current = await fetchCurrent(scriptPath)
  if (current.fingerprint === original.fingerprint && current.bytes === original.bytes) {
    return {
      ok: true,
      verdict: 'adopted',
      message: `已采用旧证据：当前响应与归档原观察 ${original.id} 一致（${original.bytes}B，sha256:${fp12(original.fingerprint)}）`,
    }
  }
  // 新响应不能替代原观察：只把这次响应另存为新观察
  let saved = latestObservationFor(scriptPath)
  if (!saved || saved.fingerprint !== current.fingerprint) {
    saved = appendObservation({
      id: nextObservationId(),
      scriptPath,
      entrance: currentEntrance(),
      sessionId: context.sessionId ?? currentSessionId(),
      release: context.release ?? currentRelease(),
      bytes: current.bytes,
      fingerprint: current.fingerprint,
      observedAt: new Date().toISOString(),
      kind: 'rerun',
      note: `确认哈希时取得的新响应，原观察 ${original.id} 未被替代`,
    })
  }
  return {
    ok: false,
    verdict: 'rerun-needed',
    newObservation: saved,
    message: `需要一次能取得原内容的复跑：当前响应（${current.bytes}B，sha256:${fp12(current.fingerprint)}）与旧观察 ${original.id}（${original.bytes}B，sha256:${fp12(original.fingerprint)}）不符；新响应已另存为 ${saved.id}，原观察未被替代`,
  }
}

// ===== 复跑：从文件名哈希选择原记录，重新真实观察同一脚本路径 =====

export async function rerunHashObservation(
  hashId: number,
  context: ObserveContext = {},
): Promise<ActionResult> {
  const row = listRows('hashes').find((item) => Number(item.id) === hashId)
  if (!row) {
    return { ok: false, message: `没有找到编号为 ${hashId} 的文件名哈希` }
  }
  const scriptPath = String(row['原始路径'] ?? '')
  const original = linkedOriginal(row)
  if (!original) {
    return {
      ok: false,
      message: `旧资料不能继续用于当前核对：实测档案中没有「${scriptPath}」的原始观察，无法复跑`,
    }
  }
  const observation = await observeScript({
    scriptPath,
    kind: 'rerun',
    sessionId: context.sessionId,
    release: context.release,
    note: `按原观察 ${original.id} 复跑`,
  })
  if (observation.fingerprint === original.fingerprint && observation.bytes === original.bytes) {
    return {
      ok: true,
      message: `复跑取得原内容：新观察 ${observation.id} 与原观察 ${original.id} 一致（${observation.bytes}B，sha256:${fp12(observation.fingerprint)}）`,
    }
  }
  return {
    ok: false,
    message: `需要一次能取得原内容的复跑：本次取得的是另一版本内容（已另存为 ${observation.id}，${observation.bytes}B，sha256:${fp12(observation.fingerprint)}），原观察 ${original.id} 未被替代`,
  }
}

// ===== 复核：后续真正取到旧文件时，按同一归档核对实际大小与指纹 =====

export function verifyObtainedArtifact(
  scriptPath: string,
  bytes: number,
  fingerprint: string,
  options: { entrance?: string; sessionId?: string; note?: string } = {},
): ActionResult & { observation?: Observation } {
  const original = originalObservationFor(scriptPath)
  if (!original) {
    return { ok: false, message: `旧资料不能继续用于当前核对：实测档案中没有「${scriptPath}」的原始观察` }
  }
  const normalized = fingerprint.trim().toLowerCase()
  if (bytes === original.bytes && normalized === original.fingerprint.toLowerCase()) {
    const observation = appendObservation({
      id: nextObservationId(),
      scriptPath,
      entrance: options.entrance ?? currentEntrance(),
      sessionId: options.sessionId ?? currentSessionId(),
      release: original.release,
      bytes,
      fingerprint: normalized,
      observedAt: new Date().toISOString(),
      kind: 'verify',
      note: `${options.note ?? '复核外部取得的旧文件'}，命中原观察 ${original.id}`,
    })
    return {
      ok: true,
      message: `已采用旧证据：取得文件与归档原观察 ${original.id} 的实际大小（${original.bytes}B）与指纹（sha256:${fp12(original.fingerprint)}）一致`,
      observation,
    }
  }
  return {
    ok: false,
    message: `旧资料不能继续用于当前核对：取得文件（${bytes}B，sha256:${fp12(normalized)}）与归档原观察 ${original.id}（${original.bytes}B，sha256:${fp12(original.fingerprint)}）不符`,
  }
}

export { listObservations, observationsFor }
