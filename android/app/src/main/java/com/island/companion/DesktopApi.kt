package com.island.companion

import okhttp3.Dns
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.net.InetAddress
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

private const val CERT_HOST = "island-sync.invalid"

data class Desktop(val address: String, val port: Int, val fingerprint: String, val token: String? = null) {
    init {
        require(address.split(".").let { parts ->
            parts.size == 4 && parts.all { part -> part.toIntOrNull()?.let { it in 0..255 && it.toString() == part } == true }
        })
        require(port in 1..65535 && fingerprint.matches(Regex("[a-f0-9]{64}")))
    }

    fun json() = JSONObject().put("address", address).put("port", port).put("fingerprint", fingerprint)
        .put("token", token ?: JSONObject.NULL)

    companion object {
        fun read(value: JSONObject) = Desktop(
            value.getString("address"), value.getInt("port"), value.getString("fingerprint"),
            value.optionalString("token")
        )
    }
}

class DesktopApi(private val desktop: Desktop) {
    private val trust = object : X509TrustManager {
        override fun getAcceptedIssuers() = emptyArray<X509Certificate>()

        override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String) {
            throw CertificateException("Client certificates are unsupported")
        }

        override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String) {
            val certificate = chain.singleOrNull() ?: throw CertificateException("Unrecognized Island identity")
            certificate.checkValidity()
            if (sha256(certificate.encoded) != desktop.fingerprint) {
                throw CertificateException("Island identity changed")
            }
        }
    }

    private val client = OkHttpClient.Builder()
        .sslSocketFactory(SSLContext.getInstance("TLS").apply {
            init(null, arrayOf(trust), null)
        }.socketFactory, trust)
        .dns(object : Dns {
            override fun lookup(hostname: String): List<InetAddress> {
                if (hostname != CERT_HOST) throw java.net.UnknownHostException(hostname)
                val address = desktop.address.split(".").map { it.toInt().toByte() }.toByteArray()
                return listOf(InetAddress.getByAddress(address))
            }
        })
        .proxy(java.net.Proxy.NO_PROXY)
        .followRedirects(false)
        .connectTimeout(4, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()

    fun json(method: String, route: String, body: JSONObject? = null): Reply =
        request(method, route, body?.toString()?.toRequestBody("application/json".toMediaType()), 16 * 1024 * 1024)

    fun putPhoto(id: String, bytes: ByteArray) =
        request("PUT", "/v1/photos/$id", bytes.toRequestBody("image/jpeg".toMediaType()), 1024)

    fun photo(date: String, id: String) = request("GET", "/v1/diary/$date/photos/$id", null, 8 * 1024 * 1024)

    private fun request(method: String, route: String, body: RequestBody?, limit: Int): Reply {
        val query = Request.Builder().url("https://$CERT_HOST:${desktop.port}$route")
            .method(method, body).apply {
                desktop.token?.let { header("Authorization", "Bearer $it") }
            }.build()
        client.newCall(query).execute().use { response ->
            val source = response.body?.source()
            if (source != null && source.request(limit.toLong() + 1)) throw IOException("Sync response too large")
            return Reply(response.code, source?.readByteArray() ?: ByteArray(0))
        }
    }
}

data class Reply(val code: Int, val bytes: ByteArray) {
    fun json() = JSONObject(bytes.decodeToString())
    fun check(): Reply {
        if (code !in 200..299) throw SyncResponse(code)
        return this
    }
}

class SyncResponse(val status: Int) : IOException("Island sync: $status")
