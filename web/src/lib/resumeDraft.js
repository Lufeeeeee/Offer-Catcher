import { MAX_PHOTO_BYTES } from './photo.js'
import { RESUME_INTAKE_TEMPLATE } from './resumeAgent.js'

export const RESUME_DRAFT_KEY = 'offer-catcher-resume-draft-v1'
const VERSION = 1
const PHASES = new Set(['chat', 'photo-choice', 'photo-file', 'polish', 'template', 'original', 'preview', 'edit'])
const FIELDS = ['name', 'age', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw', 'phone', 'email']
const MAX_TEXT = 128_000
const MAX_PHOTO_URL = 22 + Math.ceil(MAX_PHOTO_BYTES / 3) * 4
const MAX_RECORD = MAX_TEXT * 6 + MAX_PHOTO_URL + 2048

export const isResumeDraftPhase = (phase) => PHASES.has(phase)

export function hasResumeDraft(draft) {
  return !!draft && [draft.input === RESUME_INTAKE_TEMPLATE ? '' : draft.input, draft.editInput, draft.info?.photoData, ...FIELDS.map((key) => draft.info?.[key])]
    .some((value) => typeof value === 'string' && value.trim())
}

function normalizeDraft(value, savedAt) {
  if (!value || !isResumeDraftPhase(value.phase) || (value.step != null && (!Number.isSafeInteger(value.step) || value.step < 0))
    || !Number.isFinite(savedAt) || savedAt <= 0 || savedAt > 8.64e15) return null
  const info = {}
  const input = typeof value.input === 'string' ? value.input : ''
  const editInput = typeof value.editInput === 'string' ? value.editInput : ''
  let length = input.length + editInput.length
  for (const key of FIELDS) {
    const text = value.info?.[key]
    if (typeof text !== 'string') continue
    info[key] = text
    length += text.length
  }
  if (length > MAX_TEXT) return null
  const photo = value.info?.photoData
  if (typeof photo === 'string' && photo.length <= MAX_PHOTO_URL && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)) {
    info.photoData = photo
    info.photoMime = 'image/png'
  }
  const templateId = typeof value.templateId === 'string' && /^单页\d{1,4}$/.test(value.templateId) ? value.templateId : null
  const phase = ['original', 'preview', 'edit'].includes(value.phase) && !templateId ? 'template' : value.phase
  return { info, phase, ...(value.step == null ? {} : { step: value.step }), input, editInput, templateId, groundedDraft: value.groundedDraft === true, savedAt }
}

export function readResumeDraft(storage) {
  try {
    const raw = (storage ?? globalThis.localStorage).getItem(RESUME_DRAFT_KEY)
    if (raw === null) return { draft: null }
    if (raw.length > MAX_RECORD) return { draft: null, status: 'invalid' }
    const value = JSON.parse(raw)
    const draft = value?.version === VERSION ? normalizeDraft(value, value.savedAt) : null
    return hasResumeDraft(draft)
      ? { draft: value.photoOmitted === true ? { ...draft, photoOmitted: true } : draft }
      : { draft: null, status: 'invalid' }
  } catch (error) {
    return { draft: null, status: error instanceof SyntaxError ? 'invalid' : 'unavailable' }
  }
}

export function saveResumeDraft(snapshot, storage, now = Date.now()) {
  const draft = normalizeDraft(snapshot, now)
  if (!hasResumeDraft(draft)) return { status: 'unavailable' }
  const write = (value) => (storage ?? globalThis.localStorage).setItem(RESUME_DRAFT_KEY, JSON.stringify({ version: VERSION, ...value }))
  try {
    const photoOmitted = !!snapshot.info?.photoData && !draft.info.photoData
    write(photoOmitted ? { ...draft, photoOmitted } : draft)
    return { status: photoOmitted ? 'text-only' : 'saved', savedAt: now }
  } catch {
    const { photoData, photoMime, ...text } = draft.info
    const textDraft = { ...draft, info: text, photoOmitted: true }
    if (!photoData || !hasResumeDraft(textDraft)) return { status: 'unavailable' }
    try {
      write(textDraft)
      return { status: 'text-only', savedAt: now }
    } catch {
      return { status: 'unavailable' }
    }
  }
}

export function clearResumeDraft(storage) {
  try {
    (storage ?? globalThis.localStorage).removeItem(RESUME_DRAFT_KEY)
    return true
  } catch {
    return false
  }
}
