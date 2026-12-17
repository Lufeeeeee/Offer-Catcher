package com.offercatcher.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.doublePreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "offer_catcher_prefs")

data class AppSettings(
    val baseUrl: String = DEFAULT_BASE_URL,
    val provider: String = "shared", // shared / local
    val selectedModelId: String? = null,
    val temperature: Double = 0.7,
    val autoReadQuestion: Boolean = true,
    val autoSpeak: Boolean = false,
    val ttsRate: Float = 1.0f,
    val interviewerGender: String = "female", // female / male
    val memoryEnabled: Boolean = true,
    val profileName: String = "",
    val profileTarget: String = "",
)

data class PersistedState(
    val conversations: List<Conversation> = emptyList(),
    val activeId: String? = null,
    val resumeDraft: ResumeDraft? = null,
    val resumeHistory: List<ResumeDraft> = emptyList(),
    val practice: List<PracticeRecord> = emptyList(),
    val memory: List<MemoryItem> = emptyList(),
    val models: List<ModelEntry> = emptyList(),
)

/**
 * DataStore 持久化：会话历史、简历草稿、长期记忆、模型与偏好设置。
 * 结构以 JSON 文本保存，便于版本演进与兼容旧字段。
 */
class LocalStore(private val context: Context) {
    private val gson = Gson()

    private object Keys {
        val BASE_URL = stringPreferencesKey("base_url")
        val PROVIDER = stringPreferencesKey("provider")
        val SELECTED_MODEL = stringPreferencesKey("selected_model")
        val TEMPERATURE = doublePreferencesKey("temperature")
        val AUTO_READ = booleanPreferencesKey("auto_read_question")
        val AUTO_SPEAK = booleanPreferencesKey("auto_speak")
        val TTS_RATE = stringPreferencesKey("tts_rate")
        val INTERVIEWER_GENDER = stringPreferencesKey("interviewer_gender")
        val MEMORY_ENABLED = booleanPreferencesKey("memory_enabled")
        val PROFILE_NAME = stringPreferencesKey("profile_name")
        val PROFILE_TARGET = stringPreferencesKey("profile_target")
        val CONVERSATIONS = stringPreferencesKey("conversations_json")
        val ACTIVE_ID = stringPreferencesKey("active_id")
        val RESUME_DRAFT = stringPreferencesKey("resume_draft_json")
        val RESUME_HISTORY = stringPreferencesKey("resume_history_json")
        val PRACTICE = stringPreferencesKey("practice_json")
        val MEMORY = stringPreferencesKey("memory_json")
        val MODELS = stringPreferencesKey("models_json")
        val DISMISSED_VERSION = intPreferencesKey("dismissed_version_code")
    }

    val settings: Flow<AppSettings> = context.dataStore.data.map { p ->
        AppSettings(
            baseUrl = p[Keys.BASE_URL] ?: DEFAULT_BASE_URL,
            provider = p[Keys.PROVIDER] ?: "shared",
            selectedModelId = p[Keys.SELECTED_MODEL],
            temperature = p[Keys.TEMPERATURE] ?: 0.7,
            autoReadQuestion = p[Keys.AUTO_READ] ?: true,
            autoSpeak = p[Keys.AUTO_SPEAK] ?: false,
            ttsRate = p[Keys.TTS_RATE]?.toFloatOrNull() ?: 1.0f,
            interviewerGender = if (p[Keys.INTERVIEWER_GENDER] == "male") "male" else "female",
            memoryEnabled = p[Keys.MEMORY_ENABLED] ?: true,
            profileName = p[Keys.PROFILE_NAME] ?: "",
            profileTarget = p[Keys.PROFILE_TARGET] ?: "",
        )
    }

    suspend fun currentSettings(): AppSettings = settings.first()

    suspend fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val cur = currentSettings()
        val next = transform(cur)
        context.dataStore.edit { p ->
            p[Keys.BASE_URL] = next.baseUrl
            p[Keys.PROVIDER] = next.provider
            next.selectedModelId?.let { p[Keys.SELECTED_MODEL] = it } ?: p.remove(Keys.SELECTED_MODEL)
            p[Keys.TEMPERATURE] = next.temperature
            p[Keys.AUTO_READ] = next.autoReadQuestion
            p[Keys.AUTO_SPEAK] = next.autoSpeak
            p[Keys.TTS_RATE] = next.ttsRate.toString()
            p[Keys.INTERVIEWER_GENDER] = if (next.interviewerGender == "male") "male" else "female"
            p[Keys.MEMORY_ENABLED] = next.memoryEnabled
            p[Keys.PROFILE_NAME] = next.profileName
            p[Keys.PROFILE_TARGET] = next.profileTarget
        }
    }

    val state: Flow<PersistedState> = context.dataStore.data.map { p ->
        PersistedState(
            conversations = p[Keys.CONVERSATIONS]?.let { decodeConversations(it) } ?: emptyList(),
            activeId = p[Keys.ACTIVE_ID],
            resumeDraft = p[Keys.RESUME_DRAFT]?.let { runCatching { gson.fromJson(it, ResumeDraft::class.java) }.getOrNull() },
            resumeHistory = p[Keys.RESUME_HISTORY]?.let { decodeResumes(it) } ?: emptyList(),
            practice = p[Keys.PRACTICE]?.let { decodePractice(it) } ?: emptyList(),
            memory = p[Keys.MEMORY]?.let { decodeMemory(it) } ?: emptyList(),
            models = p[Keys.MODELS]?.let { decodeModels(it) } ?: emptyList(),
        )
    }

    suspend fun currentState(): PersistedState = state.first()

    suspend fun saveConversations(list: List<Conversation>, activeId: String?) {
        val trimmed = list.take(40)
        context.dataStore.edit { p ->
            p[Keys.CONVERSATIONS] = gson.toJson(trimmed)
            if (activeId != null) p[Keys.ACTIVE_ID] = activeId else p.remove(Keys.ACTIVE_ID)
        }
    }

    suspend fun saveResumeDraft(draft: ResumeDraft?) {
        context.dataStore.edit { p ->
            if (draft != null) p[Keys.RESUME_DRAFT] = gson.toJson(draft) else p.remove(Keys.RESUME_DRAFT)
        }
    }

    suspend fun saveResumeHistory(list: List<ResumeDraft>) {
        context.dataStore.edit { p -> p[Keys.RESUME_HISTORY] = gson.toJson(list.take(20)) }
    }

    suspend fun savePractice(list: List<PracticeRecord>) {
        context.dataStore.edit { p -> p[Keys.PRACTICE] = gson.toJson(list.take(100)) }
    }

    suspend fun saveMemory(list: List<MemoryItem>) {
        context.dataStore.edit { p -> p[Keys.MEMORY] = gson.toJson(list.take(100)) }
    }

    suspend fun saveModels(list: List<ModelEntry>) {
        context.dataStore.edit { p -> p[Keys.MODELS] = gson.toJson(list.take(30)) }
    }

    suspend fun dismissedVersion(): Int = context.dataStore.data.first()[Keys.DISMISSED_VERSION] ?: 0
    suspend fun setDismissedVersion(code: Int) {
        context.dataStore.edit { p -> p[Keys.DISMISSED_VERSION] = code }
    }

    private fun decodeResumes(json: String): List<ResumeDraft> = runCatching {
        gson.fromJson<List<ResumeDraft>>(json, object : TypeToken<List<ResumeDraft>>() {}.type) ?: emptyList()
    }.getOrDefault(emptyList())

    private fun decodePractice(json: String): List<PracticeRecord> = runCatching {
        gson.fromJson<List<PracticeRecord>>(json, object : TypeToken<List<PracticeRecord>>() {}.type) ?: emptyList()
    }.getOrDefault(emptyList())

    private fun decodeMemory(json: String): List<MemoryItem> = runCatching {
        gson.fromJson<List<MemoryItem>>(json, object : TypeToken<List<MemoryItem>>() {}.type) ?: emptyList()
    }.getOrDefault(emptyList())

    private fun decodeModels(json: String): List<ModelEntry> = runCatching {
        gson.fromJson<List<ModelEntry>>(json, object : TypeToken<List<ModelEntry>>() {}.type) ?: emptyList()
    }.getOrDefault(emptyList())

    private fun decodeConversations(json: String): List<Conversation> = runCatching {
        val type = object : TypeToken<List<Conversation>>() {}.type
        gson.fromJson<List<Conversation>>(json, type) ?: emptyList()
    }.getOrDefault(emptyList())
}
