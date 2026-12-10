<template>
  <section class="page" data-module="observations">
    <header class="page-head">
      <div>
        <h2>实测档案</h2>
        <p class="page-desc">
          每一次真实下载观察都带入口、会话、发布版本、实际大小与文件指纹归档；只追加不改写，
          同名分片的两笔下载能分清各自来自哪一次浏览器操作，后续可按同一归档复核。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn" data-testid="export-archive" type="button" @click="exportArchive">
          导出归档JSON
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card">
        <span class="stat-label">归档观察总数</span>
        <strong class="stat-value">{{ observations.length }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">涉及脚本路径</span>
        <strong class="stat-value">{{ uniqueValues('scriptPath') }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">涉及浏览器操作</span>
        <strong class="stat-value">{{ uniqueValues('sessionId') }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">涉及发布版本</span>
        <strong class="stat-value">{{ uniqueValues('release') }}</strong>
      </article>
    </div>

    <form class="filter-bar" @submit.prevent="submitObserve">
      <label class="filter-item">
        <span>脚本路径</span>
        <input v-model="observeForm.scriptPath" data-testid="observe-path" placeholder="/profile.js" required />
      </label>
      <label class="filter-item">
        <span>入口</span>
        <select v-model="observeForm.entrance" data-testid="observe-entrance">
          <option value="index.html">index.html（工作台）</option>
          <option value="desk.html">desk.html（路线图册）</option>
        </select>
      </label>
      <label class="filter-item">
        <span>发布版本</span>
        <input v-model="observeForm.release" data-testid="observe-release" placeholder="r1" />
      </label>
      <label class="filter-item">
        <span>备注</span>
        <input v-model="observeForm.note" data-testid="observe-note" placeholder="本次观察说明" />
      </label>
      <button class="btn primary" data-testid="observe-submit" type="submit" :disabled="observing">
        {{ observing ? '观察中…' : '立即真实观察' }}
      </button>
    </form>

    <form class="filter-bar" @submit.prevent>
      <label class="filter-item">
        <span>复核脚本路径</span>
        <input v-model="verifyPath" data-testid="verify-path" placeholder="/profile.js" />
      </label>
      <label class="filter-item">
        <span>取到的旧文件</span>
        <input type="file" data-testid="verify-file" @change="onVerifyFile" />
      </label>
      <span class="page-desc">真正取到旧文件时选择它，按同一归档复核实际大小与指纹。</span>
    </form>

    <form class="filter-bar" @submit.prevent="reload">
      <label class="filter-item">
        <span>按脚本路径筛选</span>
        <input v-model="pathFilter" data-testid="filter-path" placeholder="/profile.js" @input="reload" />
      </label>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th>观察编号</th>
          <th>脚本路径</th>
          <th>入口</th>
          <th>浏览器操作</th>
          <th>发布版本</th>
          <th>实际大小</th>
          <th>文件指纹</th>
          <th>类型</th>
          <th>观察时间</th>
          <th>备注</th>
          <th>联动登记</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="obs in filtered" :key="obs.id" :data-testid="`obs-${obs.id}`">
          <td>{{ obs.id }}</td>
          <td>{{ obs.scriptPath }}</td>
          <td>{{ obs.entrance }}</td>
          <td>{{ obs.sessionId }}</td>
          <td>{{ obs.release }}</td>
          <td>{{ obs.bytes }}B</td>
          <td :title="obs.fingerprint">{{ obs.fingerprint.slice(0, 12) }}…</td>
          <td>{{ kindLabel(obs.kind) }}</td>
          <td>{{ obs.observedAt }}</td>
          <td>{{ obs.note || '—' }}</td>
          <td class="row-actions">
            <button class="link" type="button" :data-testid="`reg-size-${obs.id}`" @click="registerSize(obs)">
              登记到体积统计
            </button>
            <button class="link" type="button" :data-testid="`reg-hash-${obs.id}`" @click="registerHash(obs)">
              登记到文件名哈希
            </button>
          </td>
        </tr>
        <tr v-if="!filtered.length">
          <td colspan="11" class="empty-state">暂无实测观察，可先用上方表单做一次真实观察</td>
        </tr>
      </tbody>
    </table></div>

    <footer class="page-foot">
      <span>共 {{ filtered.length }} 条实测观察（归档只追加，新响应不会替代原观察）</span>
      <span v-if="receipt" class="receipt" :data-ok="receiptOk">{{ receipt }}</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  listObservations,
  observeScript,
  sha256Hex,
  verifyObtainedArtifact,
} from '@/api/observe-service'
import { registerObservationAsHash, registerObservationAsSize } from '@/api/local-service'
import type { Observation, ObservationKind } from '@/data/observations'

const observations = ref<Observation[]>([])
const pathFilter = ref('')
const receipt = ref('')
const receiptOk = ref(true)
const errorMessage = ref('')
const observing = ref(false)
const verifyPath = ref('/profile.js')

const observeForm = ref({
  scriptPath: '/profile.js',
  entrance: 'index.html',
  release: 'r1',
  note: '',
})

const filtered = computed(() => {
  const keyword = pathFilter.value.trim()
  const list = [...observations.value].reverse()
  return keyword ? list.filter((obs) => obs.scriptPath.includes(keyword)) : list
})

function uniqueValues(field: 'scriptPath' | 'sessionId' | 'release'): number {
  return new Set(observations.value.map((obs) => obs[field])).size
}

function kindLabel(kind: ObservationKind): string {
  return kind === 'initial' ? '首次观察' : kind === 'rerun' ? '复跑' : '复核'
}

function reload() {
  observations.value = [...listObservations()]
}

function showReceipt(ok: boolean, message: string) {
  receiptOk.value = ok
  receipt.value = message
  errorMessage.value = ''
}

async function submitObserve() {
  observing.value = true
  errorMessage.value = ''
  receipt.value = ''
  try {
    const obs = await observeScript({
      scriptPath: observeForm.value.scriptPath.trim(),
      entrance: observeForm.value.entrance,
      release: observeForm.value.release.trim() || undefined,
      note: observeForm.value.note.trim(),
    })
    showReceipt(true, `已归档真实观察 ${obs.id}：${obs.scriptPath}（${obs.bytes}B，sha256:${obs.fingerprint.slice(0, 12)}…）`)
    reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '真实观察失败'
  } finally {
    observing.value = false
  }
}

async function onVerifyFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  errorMessage.value = ''
  receipt.value = ''
  try {
    const buf = await file.arrayBuffer()
    const fingerprint = await sha256Hex(buf)
    const result = verifyObtainedArtifact(verifyPath.value.trim() || '/profile.js', buf.byteLength, fingerprint, {
      note: `复核取回的文件 ${file.name}`,
    })
    showReceipt(result.ok, result.message)
    reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '复核失败'
  } finally {
    input.value = ''
  }
}

function registerSize(obs: Observation) {
  const result = registerObservationAsSize(obs)
  showReceipt(result.ok, result.ok ? `${result.message}（体积观测，可到体积统计完成）` : result.message)
}

function registerHash(obs: Observation) {
  const result = registerObservationAsHash(obs)
  showReceipt(result.ok, result.ok ? `${result.message}（原记录，可到文件名哈希复跑或确认）` : result.message)
}

function exportArchive() {
  const content = JSON.stringify(listObservations(), null, 2)
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'observation-archive.json'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

onMounted(reload)
</script>

<style scoped>
.receipt {
  font-size: 12px;
}
.receipt[data-ok='true'] {
  color: #175849;
}
.receipt[data-ok='false'] {
  color: #b42318;
}
.filter-item select {
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
}
</style>
