// 实测档案：每一次真实下载观察的追加式归档。
//
// 现有业务表只登记体积数字：用户只凭同一个名字找到两个已发布的分片时，
// 表里分不清这两笔真实下载分别来自哪一次浏览器操作。
// 这里的每条观察都带上入口、会话、发布版本、实际字节数与文件指纹，
// 只追加、不改写——新响应永远不能替代原观察，后续可以按同一归档继续查勘。

export type ObservationKind = 'initial' | 'rerun' | 'verify'

export type Observation = {
  id: string // OBS-0001 …
  scriptPath: string // 同一脚本路径，例如 /profile.js
  entrance: string // 观察来自哪个入口页面（index.html / desk.html）
  sessionId: string // 哪一次浏览器操作
  release: string // 观察时的发布版本
  bytes: number // 实际大小（字节）
  fingerprint: string // 文件指纹（SHA-256 十六进制）
  observedAt: string // ISO 时间
  kind: ObservationKind // initial=首次观察 rerun=复跑 verify=取回旧文件后复核
  note: string
}

const STORAGE_KEY = 'chunk-station:observations'

function readStorage(): Observation[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as Observation[]) : []
  } catch {
    return []
  }
}

let cache: Observation[] | null = null

export function listObservations(): Observation[] {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

// 归档只追加：不提供修改与删除，原观察永远查得到。
export function appendObservation(observation: Observation): Observation {
  const next = [...listObservations(), observation]
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
  return observation
}

export function observationsFor(scriptPath: string): Observation[] {
  return listObservations().filter((obs) => obs.scriptPath === scriptPath)
}

// 原观察：同一路径最早归档的一条，复查时保持选择的就是它。
export function originalObservationFor(scriptPath: string): Observation | undefined {
  return observationsFor(scriptPath)[0]
}

export function latestObservationFor(scriptPath: string): Observation | undefined {
  const list = observationsFor(scriptPath)
  return list[list.length - 1]
}

export function findObservation(id: string): Observation | undefined {
  return listObservations().find((obs) => obs.id === id)
}

export function nextObservationId(): string {
  const max = Math.max(
    0,
    ...listObservations().map((obs) => Number(obs.id.replace(/^OBS-/, '')) || 0),
  )
  return `OBS-${String(max + 1).padStart(4, '0')}`
}

export function observationStorageKey(): string {
  return STORAGE_KEY
}

// 仅供脚本重放流程时清空归档；页面不提供清空入口。
export function resetObservations(): void {
  cache = []
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([]))
  }
}
