import test from 'node:test'
import assert from 'node:assert/strict'
import { MODEL_CATALOG_KEY, MODEL_CATALOG_LIMIT, addModel, readModels, removeModel } from '../src/lib/modelCatalog.js'

function memoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, String(value)) },
  }
}

test('缺失/损坏/版本不符→空；存储被禁→unavailable', () => {
  const store = memoryStorage()
  assert.deepEqual(readModels(store), [])
  store.setItem(MODEL_CATALOG_KEY, '{broken')
  assert.deepEqual(readModels(store), [])
  assert.equal(addModel({ name: 'Kimi-K3' }, store).ok, true)
  const future = JSON.stringify({ version: 99, models: [] })
  store.setItem(MODEL_CATALOG_KEY, future)
  assert.deepEqual(readModels(store), [])
  assert.equal(addModel({ name: 'X' }, store).reason, 'unsupported-version')
  assert.equal(store.getItem(MODEL_CATALOG_KEY), future)
  const blocked = { getItem() { throw new DOMException('blocked', 'SecurityError') } }
  assert.deepEqual(readModels(blocked), [])
  assert.equal(addModel({ name: 'X' }, blocked).reason, 'unavailable')
})

test('添加模型默认倍率 1x；同名更新倍率并置顶；非法名称拒绝', () => {
  const store = memoryStorage()
  assert.equal(addModel({ name: '  ' }, store).reason, 'invalid')
  addModel({ name: 'Qwen3-Max' }, store)
  addModel({ name: 'Kimi-K3', rate: '0.5x' }, store)
  let models = readModels(store)
  assert.deepEqual(models.map((m) => m.name), ['Kimi-K3', 'Qwen3-Max'])
  assert.equal(models[1].rate, '1x')
  addModel({ name: 'Qwen3-Max', rate: '0.8x' }, store)
  models = readModels(store)
  assert.deepEqual(models.map((m) => m.name), ['Qwen3-Max', 'Kimi-K3'])
  assert.equal(models[0].rate, '0.8x')
  assert.equal(models.length, 2)
})

test('携带完整连接配置的模型 round-trip，配置独立保存', () => {
  const store = memoryStorage()
  addModel({ name: 'Kimi-K3', rate: '0.5x', baseURL: 'https://api.moonshot.cn/v1', apiKey: 'sk-k', model: 'kimi-k3' }, store)
  const model = readModels(store)[0]
  assert.equal(model.baseURL, 'https://api.moonshot.cn/v1')
  assert.equal(model.apiKey, 'sk-k')
  assert.equal(model.model, 'kimi-k3')
  assert.equal(model.rate, '0.5x')
})

test('上限裁剪最旧；删除幂等', () => {
  const store = memoryStorage()
  for (let i = 0; i <= MODEL_CATALOG_LIMIT; i += 1) addModel({ name: `m-${i}` }, store)
  const models = readModels(store)
  assert.equal(models.length, MODEL_CATALOG_LIMIT)
  assert.equal(models[0].name, `m-${MODEL_CATALOG_LIMIT}`)
  assert.equal(models.some((m) => m.name === 'm-0'), false)
  assert.equal(removeModel('m-1', store).ok, true)
  assert.equal(removeModel('m-1', store).ok, true)
  assert.equal(readModels(store).some((m) => m.name === 'm-1'), false)
})
