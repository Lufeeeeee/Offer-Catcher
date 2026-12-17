package com.offercatcher.app.data

import okhttp3.OkHttpClient
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Streaming
import retrofit2.http.Url
import java.util.concurrent.TimeUnit

interface OfferCatcherApi {
    @GET("api/health")
    suspend fun health(): HealthDto

    @GET("api/ai-config")
    suspend fun aiConfig(): AiConfigDto

    @POST("api/ai/chat")
    suspend fun chat(@Body body: ChatRequest): ChatResponse

    @GET("api/templates")
    suspend fun templates(): List<TemplateDto>

    @POST("api/generate")
    suspend fun generate(@Header("X-Resume-Owner") owner: String, @Body body: GenerateRequest): Response<ResponseBody>

    @POST("api/render-resume")
    suspend fun renderResume(@Body body: GenerateRequest): RenderResumeDto

    @GET("api/app-version")
    suspend fun appVersion(): AppVersionDto

    @Streaming
    @GET
    suspend fun download(@Url url: String): Response<ResponseBody>
}

object ApiClient {
    val http: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .callTimeout(120, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .followRedirects(true)
            .build()
    }

    fun create(baseUrl: String): OfferCatcherApi {
        val normalized = if (baseUrl.endsWith("/")) baseUrl else "$baseUrl/"
        return Retrofit.Builder()
            .baseUrl(normalized)
            .client(http)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(OfferCatcherApi::class.java)
    }
}

class ApiException(val status: Int, val code: String, override val message: String) : Exception(message)

fun friendlyError(t: Throwable): String {
    return when (t) {
        is ApiException -> t.message
        is java.net.UnknownHostException -> "无法解析服务器地址，请检查网络"
        is java.net.SocketTimeoutException -> "请求超时，请稍后重试"
        is java.net.ConnectException -> "无法连接服务器，请检查网络或服务状态"
        is javax.net.ssl.SSLException -> "安全连接失败，请检查系统时间与网络环境"
        else -> t.message?.takeIf { it.isNotBlank() } ?: "请求失败，请稍后重试"
    }
}
