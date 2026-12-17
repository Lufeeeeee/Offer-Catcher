import { assessPracticeAnswer, comparePracticeAnswers, PRACTICE_RUBRIC_VERSION } from './practiceRubric.js'

export const PRACTICE_HISTORY_KEY = 'offer-catcher:practice-history:v1'
export const PRACTICE_HISTORY_LIMIT = 12
const HISTORY_VERSION = 1
const MAX_SERIALIZED_LENGTH = 1_000_000
const MAX_ROUNDS = 30
const MAX_REQUIREMENTS = 24
const SCORE_DIMENSIONS = ['technical', 'expression', 'resilience', 'quantification', 'structure']
const READINESS_STATUSES = new Set(['ready', 'repeat', 'insufficient', 'highest'])

const array = (value) => Array.isArray(value) ? value : []
const text = (value) => typeof value === 'string' ? value : ''
const shortText = (value, limit = 1200) => text(value).slice(0, limit)
const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0
const tierValue = (value) => [1, 2, 3, 4].includes(value) ? value : null
const timestamp = (value) => (typeof value === 'string' && Number.isFinite(Date.parse(value))) || Number.isFinite(value) ? value : null
const ms = (value) => typeof value === 'string' ? Date.parse(value) : value

function normalizeRound(round) {
  const q = text(round?.q)
  const rubricVersion = positiveInteger(round?.practice?.rubricVersion) ? round.practice.rubricVersion : PRACTICE_RUBRIC_VERSION
  const { type } = assessPracticeAnswer({ question: q, type: round?.practice?.type, rubricVersion })
  return {
    q, a: text(round?.a), tier: tierValue(round?.tier),
    id: shortText(round?.id, 200), requirementId: shortText(round?.requirementId, 200),
    practice: { type, rubricVersion },
    ...(round?.assisted === true ? { assisted: true } : {}),
  }
}

const isScore = (value) => Number.isFinite(value) && value >= 0 && value <= 100

function normalizeReadiness(value, rounds, finalTier) {
  if (!READINESS_STATUSES.has(value?.status) || !text(value.reason).trim()) return null
  const nextTier = tierValue(value.nextTier)
  if (value.status === 'ready' && (!finalTier || nextTier !== finalTier + 1)) return null
  const round = positiveInteger(value.round) && rounds[value.round - 1] && !rounds[value.round - 1].assisted ? value.round : null
  const quote = shortText(value.quote, 180)
  return {
    status: value.status, currentTier: finalTier, reason: shortText(value.reason, 300),
    ...(value.status === 'ready' ? { nextTier } : {}),
    ...(round ? { round } : {}),
    ...(round && quote && rounds[round - 1].a.includes(quote) ? { quote } : {}),
  }
}

function normalizeReport(report, rounds) {
  const notes = (items) => array(items).slice(0, MAX_ROUNDS).filter((item) => text(item?.text).trim()).map((item) => ({
    text: shortText(item.text), round: positiveInteger(item.round) && item.round <= rounds.length ? item.round : null,
  }))
  const evidence = Object.fromEntries(['technical', 'expression', 'resilience'].flatMap((key) => {
    const item = report.evidence?.[key]
    return positiveInteger(item?.round) && text(item.a).trim()
      ? [[key, { q: text(item.q), a: text(item.a), round: item.round }]]
      : []
  }))
  const star = positiveInteger(report.star?.round) && report.star.round <= rounds.length ? {
    round: report.star.round,
    question: text(report.star.question),
    S: shortText(report.star.S), T: shortText(report.star.T), A: shortText(report.star.A), R: shortText(report.star.R),
  } : null
  const finalTier = tierValue(report.overview?.finalTier)
  const readiness = normalizeReadiness(report.readiness, rounds, finalTier)
  const scores = SCORE_DIMENSIONS.every((key) => isScore(report.scores?.[key]))
    ? Object.fromEntries(SCORE_DIMENSIONS.map((key) => [key, report.scores[key]])) : null
  const { avgQuality, semanticRounds, roundScores, topics } = report.overview || {}
  const assistedRounds = rounds.filter(({ assisted }) => assisted).length
  return {
    insufficient: false,
    ...(scores ? { scores } : {}),
    ...(readiness ? { readiness } : {}),
    overview: {
      finalTier, rounds: rounds.filter((round) => round.a.trim()).length,
      ...(isScore(avgQuality) ? { avgQuality } : {}),
      ...(positiveInteger(semanticRounds) && semanticRounds <= rounds.length ? { semanticRounds } : {}),
      ...(assistedRounds ? { assistedRounds } : {}),
      ...(Array.isArray(roundScores) && roundScores.length === rounds.length && roundScores.every(isScore) ? { roundScores } : {}),
      ...(Array.isArray(topics) ? { topics: topics.slice(0, 32).map((topic) => shortText(topic, 80)).filter(Boolean) } : {}),
    },
    evidence,
    highlights: notes(report.highlights),
    improvements: notes(report.improvements),
    star,
    suggestions: array(report.suggestions).slice(0, MAX_ROUNDS).map((item) => shortText(item)).filter(Boolean),
  }
}

function normalizeCoverage(coverage, rounds) {
  return array(coverage).slice(0, MAX_REQUIREMENTS).flatMap((item) => {
    const id = shortText(item?.id, 200)
    const label = shortText(item?.text)
    if (!id || !label.trim()) return []
    const roundNumbers = [...new Set(array(item.roundNumbers).filter((n) => positiveInteger(n) && rounds[n - 1]?.requirementId === id))]
    const answerExcerpt = text(item.answerExcerpt)
    const answered = roundNumbers.some((n) => rounds[n - 1].a.trim())
    return [{
      id, text: label, source: shortText(item.source), excerpt: shortText(item.excerpt),
      covered: answered, status: answered ? 'answered' : item.status === 'unasked' ? 'unasked' : 'unanswered',
      roundNumbers,
      answerExcerpt: answerExcerpt.trim() && roundNumbers.some((n) => rounds[n - 1].a.includes(answerExcerpt)) ? answerExcerpt : '',
    }]
  })
}

function normalizeRedos(redos, rounds) {
  return Object.fromEntries(rounds.flatMap((original, index) => {
    const round = index + 1
    const saved = redos?.[round]
    const answer = text(saved?.answer)
    if (!answer.trim()) return []
    // Older entries may only have the redo text. If a saved comparison has an
    // anchor, never attach it to a different question or silently switch rules.
    const anchor = saved.comparison
    if (anchor && (anchor.question !== original.q || anchor.rubricVersion !== original.practice.rubricVersion || anchor.type !== original.practice.type)) return []
    return [[round, {
      round, answer,
      comparison: comparePracticeAnswers({ question: original.q, originalAnswer: original.a, redoAnswer: answer, round, ...original.practice }),
    }]]
  }))
}

function normalizeEntry(entry) {
  const id = text(entry?.id)
  if (!id.trim() || id.length > 200 || !entry.report || entry.report.insufficient || entry.settings?.demo) return null
  const createdAt = timestamp(entry.createdAt)
  const completedAt = timestamp(entry.completedAt) ?? createdAt
  if (createdAt === null || !entry.report || typeof entry.report !== 'object' || !Array.isArray(entry.rounds) || entry.rounds.length > MAX_ROUNDS) return null
  const rounds = entry.rounds.map(normalizeRound)
  if (!rounds.some((round) => round.q.trim() && round.a.trim())) return null
  const settings = {
    role: shortText(entry.settings?.role, 160), company: shortText(entry.settings?.company, 160),
    companyMode: entry.settings?.companyMode === 'company' ? 'company' : 'general',
    difficulty: typeof entry.settings?.difficulty === 'number' ? entry.settings.difficulty : shortText(entry.settings?.difficulty, 80),
  }
  return {
    id, eligible: true, createdAt, completedAt, settings, rounds,
    report: normalizeReport(entry.report, rounds),
    requirementCoverage: normalizeCoverage(entry.requirementCoverage, rounds),
    redos: normalizeRedos(entry.redos, rounds),
  }
}

function readSnapshot(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return { entries: [], reason: 'unavailable' }
    const raw = store.getItem(PRACTICE_HISTORY_KEY)
    if (!raw) return { store, entries: [] }
    let envelope
    try { envelope = JSON.parse(raw) } catch { return { store, entries: [] } }
    if (typeof envelope?.version === 'number' && envelope.version !== HISTORY_VERSION) {
      return { entries: [], reason: 'unsupported-version' }
    }
    const entries = new Map()
    for (const candidate of array(envelope?.entries).slice(0, PRACTICE_HISTORY_LIMIT)) {
      const entry = candidate?.eligible === true && normalizeEntry(candidate)
      if (entry && !entries.has(entry.id)) entries.set(entry.id, entry)
    }
    return { store, entries: [...entries.values()] }
  } catch {
    return { entries: [], reason: 'unavailable' }
  }
}

export function readPracticeHistory(storage) {
  return readSnapshot(storage).entries
}

function writeSnapshot(store, entries, previous) {
  try {
    store.setItem(PRACTICE_HISTORY_KEY, JSON.stringify({ version: HISTORY_VERSION, entries }))
    return { ok: true, entries }
  } catch (error) {
    const quota = ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error?.name) || error?.code === 22 || error?.code === 1014
    return { ok: false, entries: previous, reason: quota ? 'quota' : 'unavailable' }
  }
}

// The caller supplies an explicit completion marker; just opening a report is not an archive event.
export function upsertPracticeHistory(entry, storage) {
  const { store, entries, reason } = readSnapshot(storage)
  const next = entry?.eligible === true ? normalizeEntry(entry) : null
  if (!next) return { ok: false, entries, reason: 'ineligible' }
  if (!store) return { ok: false, entries, reason }
  const previous = entries.find((item) => item.id === next.id)
  if (previous) {
    next.createdAt = previous.createdAt
    next.completedAt = previous.completedAt
  }
  const sorted = [next, ...entries.filter((item) => item.id !== next.id)]
    .sort((a, b) => ms(b.completedAt) - ms(a.completedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let bounded = sorted.slice(0, PRACTICE_HISTORY_LIMIT)
  if (!bounded.includes(next)) return { ok: false, entries, reason: 'history-full' }
  while (true) {
    const fits = JSON.stringify({ version: HISTORY_VERSION, entries: bounded }).length <= MAX_SERIALIZED_LENGTH
    const result = fits ? writeSnapshot(store, bounded, entries) : { ok: false, entries, reason: 'too-large' }
    if (result.ok || !['quota', 'too-large'].includes(result.reason)) return result
    // Prune only the oldest other item on retry. If all attempts fail, the stored value is untouched.
    if (bounded.length === 1) return result
    const last = bounded.length - 1
    const oldest = bounded[last] === next ? last - 1 : last
    bounded = bounded.filter((_, index) => index !== oldest)
  }
}

export function deletePracticeHistory(id, storage) {
  const { store, entries, reason } = readSnapshot(storage)
  if (!store) return { ok: false, entries, reason }
  const next = entries.filter((entry) => entry.id !== id)
  if (next.length === entries.length) return { ok: true, entries }
  return writeSnapshot(store, next, entries)
}
