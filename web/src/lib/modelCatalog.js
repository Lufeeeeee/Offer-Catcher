// 模型目录：用户维护的可选模型列表（名称 + 倍率），供输入框模型选择下拉使用。
// 倍率为聚合接口计费等参考信息，由用户自填；选中某模型即把自定义引擎的 model 设为该名称。
// 镜像 practiceHistory 的 envelope + normalize + cap 模式，接受可选 storage 便于 node --test。

export const MODEL_CATALOG_KEY = 'offer-catcher:model-catalog:v1'
export const MODEL_CATALOG_LIMIT = 30
const VERSION = 1

const array = (value) => Array.isArray(value) ? value : []
const text = (value) => typeof value === 'string' ? value : ''

function normalizeModel(value) {
  const name = text(value?.name).trim().slice(0, 80)
  if (!name) return null
  const rate = text(value?.rate).trim().slice(0, 12) || '1x'
  const model = { id: name, name, rate }
  // 完整连接配置（可选）：携带后选中该模型即加载其独立接口/密钥/模型标识，兼容任意 OpenAI 兼容接口。
  const baseURL = text(value?.baseURL).trim().slice(0, 300)
  const apiKey = text(value?.apiKey).trim().slice(0, 300)
  const modelId = text(value?.model).trim().slice(0, 120)
  if (baseURL) model.baseURL = baseURL
  if (apiKey) model.apiKey = apiKey
  if (modelId) model.model = modelId
  return model
}

function readSnapshot(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return { models: [], reason: 'unavailable' }
    const raw = store.getItem(MODEL_CATALOG_KEY)
    if (!raw) return { store, models: [] }
    let envelope
    try { envelope = JSON.parse(raw) } catch { return { store, models: [] } }
    if (typeof envelope?.version === 'number' && envelope.version !== VERSION) {
      return { models: [], reason: 'unsupported-version' }
    }
    const models = new Map()
    for (const candidate of array(envelope?.models).slice(0, MODEL_CATALOG_LIMIT)) {
      const model = normalizeModel(candidate)
      if (model && !models.has(model.id)) models.set(model.id, model)
    }
    return { store, models: [...models.values()] }
  } catch {
    return { models: [], reason: 'unavailable' }
  }
}

export function readModels(storage) {
  return readSnapshot(storage).models
}

function writeSnapshot(store, models, previous) {
  try {
    store.setItem(MODEL_CATALOG_KEY, JSON.stringify({ version: VERSION, models }))
    return { ok: true, models }
  } catch (error) {
    const quota = ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error?.name) || error?.code === 22 || error?.code === 1014
    return { ok: false, models: previous, reason: quota ? 'quota' : 'unavailable' }
  }
}

// 同名模型视为更新（刷新倍率），新模型置顶；超出上限裁剪最旧。
export function addModel(value, storage) {
  const { store, models, reason } = readSnapshot(storage)
  const next = normalizeModel(value)
  if (!next) return { ok: false, models, reason: 'invalid' }
  if (!store) return { ok: false, models, reason }
  const merged = [next, ...models.filter((m) => m.id !== next.id)].slice(0, MODEL_CATALOG_LIMIT)
  return writeSnapshot(store, merged, models)
}

export function removeModel(id, storage) {
  const { store, models, reason } = readSnapshot(storage)
  if (!store) return { ok: false, models, reason }
  const next = models.filter((m) => m.id !== id)
  if (next.length === models.length) return { ok: true, models }
  return writeSnapshot(store, next, models)
}
