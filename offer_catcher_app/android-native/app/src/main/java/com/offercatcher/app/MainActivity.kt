package com.offercatcher.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.offercatcher.app.data.ChatViewModel
import com.offercatcher.app.ui.AppRoot
import com.offercatcher.app.ui.theme.OfferCatcherTheme
import java.io.File

class MainActivity : ComponentActivity() {
    private val viewModel: ChatViewModel by viewModels()

    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) viewModel.toggleListening()
        else viewModel.notify("未授予录音权限，无法使用语音输入。可以继续用文字输入。", error = true)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            OfferCatcherTheme {
                AppRoot(
                    viewModel = viewModel,
                    onRequestVoice = {
                        val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                        if (granted) viewModel.toggleListening() else micPermission.launch(Manifest.permission.RECORD_AUDIO)
                    },
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.onResume()
    }

    fun shareFile(path: String, mime: String, title: String) {
        try {
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", File(path))
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = mime
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, title)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(intent, "保存或分享：$title"))
        } catch (e: Exception) {
            viewModel.notify("无法打开分享：${e.message ?: "未知错误"}", error = true)
        }
    }
}
