package com.qingcheng.physics.data.network

import androidx.compose.runtime.Immutable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import java.util.concurrent.TimeUnit

data class AiMessage(
    val role: String,
    val content: String,
    val imageBase64: String? = null
)

@Immutable
data class GradeStepResult(
    val score: Double,
    val maxScore: Double,
    val summary: String,
    val steps: List<String>,
    val firstErrorStep: String,
    val pathologyKey: String
)

class OkHttpAiClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    fun normalizeUrl(raw: String): String {
        val t = raw.trim().ifEmpty { "https://api.deepseek.com/chat/completions" }
        return when {
            t.endsWith("/chat/completions") -> t
            t.endsWith("/v1") -> "$t/chat/completions"
            t.endsWith("/") -> "${t}chat/completions"
            !t.contains("/chat") -> "$t/chat/completions"
            else -> t
        }
    }

    private fun isAllowedHttpsUrl(urlStr: String): Boolean = runCatching {
        URL(urlStr).protocol.equals("https", ignoreCase = true)
    }.getOrDefault(false)

    suspend fun chat(
        apiUrl: String,
        apiKey: String,
        model: String,
        messages: List<AiMessage>,
        temperature: Double = 0.5,
        maxTokens: Int = 1800
    ): Result<String> = withContext(Dispatchers.IO) {
        if (apiKey.isBlank()) return@withContext Result.failure(IllegalStateException("请先配置 API 密钥"))
        val url = normalizeUrl(apiUrl)
        if (!isAllowedHttpsUrl(url)) {
            return@withContext Result.failure(IllegalArgumentException("仅支持安全 HTTPS 接口地址"))
        }

        val jsonMsgs = JSONArray()
        for (m in messages) {
            val obj = JSONObject().put("role", m.role)
            if (m.imageBase64 != null) {
                val contentArr = JSONArray()
                contentArr.put(JSONObject().put("type", "text").put("text", m.content))
                val urlObj = JSONObject().put("url", m.imageBase64)
                contentArr.put(JSONObject().put("type", "image_url").put("image_url", urlObj))
                obj.put("content", contentArr)
            } else {
                obj.put("content", m.content)
            }
            jsonMsgs.put(obj)
        }

        val payload = JSONObject()
            .put("model", model.ifBlank { "deepseek-chat" })
            .put("messages", jsonMsgs)
            .put("temperature", temperature)
            .put("stream", false)
            .put("max_tokens", maxTokens)
            .toString()

        val req = Request.Builder()
            .url(url)
            .addHeader("Authorization", "Bearer ${apiKey.trim()}")
            .addHeader("Content-Type", "application/json; charset=utf-8")
            .addHeader("Accept", "application/json")
            .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        runCatching {
            client.newCall(req).execute().use { resp ->
                if (resp.code in 300..399) {
                    error("接口返回重定向（HTTP ${resp.code}），请填写最终 HTTPS 地址")
                }
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val snippet = body.take(280)
                    error("HTTP ${resp.code}：$snippet")
                }
                if (body.isBlank()) error("模型返回空响应")
                extractContent(body)
            }
        }
    }

    fun extractContent(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.startsWith("data:")) {
            val sb = StringBuilder()
            for (line in trimmed.lines()) {
                val l = line.trim()
                if (!l.startsWith("data:")) continue
                val payload = l.removePrefix("data:").trim()
                if (payload == "[DONE]" || payload.isEmpty()) continue
                runCatching {
                    val obj = JSONObject(payload)
                    val choices = obj.optJSONArray("choices") ?: return@runCatching
                    val first = choices.optJSONObject(0) ?: return@runCatching
                    val delta = first.optJSONObject("delta") ?: first.optJSONObject("message")
                    val c = delta?.optString("content", "") ?: ""
                    if (c.isNotEmpty()) sb.append(c)
                }
            }
            if (sb.isNotEmpty()) return sb.toString()
        }
        val obj = JSONObject(trimmed)
        val choices = obj.optJSONArray("choices") ?: error("响应缺少 choices 字段")
        val msg = choices.optJSONObject(0)?.optJSONObject("message")
        val text = msg?.optString("content", "")?.takeIf { it.isNotEmpty() }
            ?: choices.optJSONObject(0)?.optString("text", "")
            ?: ""
        if (text.isBlank()) error("模型未返回文本内容")
        return text
    }

    fun parseGradeJson(raw: String): GradeStepResult {
        val cleaned = raw
            .replace(Regex("```json\\s*|```", RegexOption.IGNORE_CASE), "")
            .trim()
        val objMatch = Regex("\\{[\\s\\S]*\\}").find(cleaned)
        if (objMatch != null) {
            runCatching {
                val j = JSONObject(objMatch.value)
                val stepList = mutableListOf<String>()
                val arr = j.optJSONArray("steps")
                if (arr != null) {
                    for (i in 0 until arr.length()) stepList += arr.optString(i, "")
                }
                return GradeStepResult(
                    score = j.optDouble("score", 0.0),
                    maxScore = j.optDouble("maxScore", 10.0),
                    summary = j.optString("summary", j.optString("comment", cleaned)),
                    steps = stepList.filter { it.isNotBlank() },
                    firstErrorStep = j.optString("firstErrorStep", ""),
                    pathologyKey = j.optString("pathology", j.optString("cause", ""))
                )
            }
        }
        return GradeStepResult(
            score = 0.0,
            maxScore = 10.0,
            summary = raw.trim(),
            steps = emptyList(),
            firstErrorStep = "",
            pathologyKey = ""
        )
    }

    companion object {
        const val MATH_FORMAT_RULE =
            "公式排版要求：所有数学公式必须使用 LaTeX，行内公式用 \\( ... \\)，独立公式用 \\[ ... \\]；不要用 $$；除法分式统一用 \\frac{分子}{分母}。"
    }
}
