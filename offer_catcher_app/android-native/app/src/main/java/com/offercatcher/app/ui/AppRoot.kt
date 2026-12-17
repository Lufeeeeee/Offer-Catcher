package com.offercatcher.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import com.offercatcher.app.MainActivity
import com.offercatcher.app.data.ChatViewModel

enum class Screen { CHAT, RESUMES, PRACTICE, MEMORY, SETTINGS, PROFILE }

@Composable
fun AppRoot(viewModel: ChatViewModel, onRequestVoice: () -> Unit) {
    val state by viewModel.state.collectAsState()
    var screen by remember { mutableStateOf(Screen.CHAT) }
    var leftOpen by remember { mutableStateOf(false) }
    var rightOpen by remember { mutableStateOf(false) }
    val activity = androidx.compose.ui.platform.LocalContext.current as MainActivity
    val shareFile: (String, String, String) -> Unit = { path, mime, title -> activity.shareFile(path, mime, title) }

    // 启动后自动检查更新一次
    LaunchedEffect(Unit) {
        viewModel.checkUpdate(manual = false)
    }
    // 对话里发起「完整模拟面试 / 直接进入主题」→ 跳到独立面试页
    val interviewLaunch = state.interviewLaunch
    if (interviewLaunch != null) {
        InterviewScreen(viewModel, state, interviewLaunch, onExit = {
            viewModel.clearInterviewLaunch()
            screen = Screen.CHAT
        })
        return
    }

    val focusManager = LocalFocusManager.current
    BackHandler(enabled = leftOpen || rightOpen || screen != Screen.CHAT) {
        focusManager.clearFocus()
        when {
            leftOpen -> leftOpen = false
            rightOpen -> rightOpen = false
            else -> screen = Screen.CHAT
        }
    }

    Box(Modifier.fillMaxSize()) {
        when (screen) {
            Screen.CHAT -> ChatScreen(
                vm = viewModel,
                state = state,
                onOpenLeft = { leftOpen = true },
                onOpenRight = { rightOpen = true },
                onRequestVoice = onRequestVoice,
                onOpenSettings = { screen = Screen.SETTINGS },
                onOpenProfile = { screen = Screen.PROFILE },
                onShareFile = shareFile,
            )
            Screen.RESUMES -> TemplateLibraryScreen(viewModel, state, onBack = { screen = Screen.CHAT })
            Screen.PRACTICE -> PracticeScreen(viewModel, state, onBack = { screen = Screen.CHAT })
            Screen.MEMORY -> MemoryScreen(viewModel, state, onBack = { screen = Screen.CHAT })
            Screen.SETTINGS -> SettingsScreen(viewModel, state, onBack = { screen = Screen.CHAT })
            Screen.PROFILE -> ProfileScreen(
                viewModel, state, onBack = { screen = Screen.CHAT },
                onOpenSettings = { screen = Screen.SETTINGS },
                onOpenResumes = { screen = Screen.RESUMES },
                onOpenPractice = { screen = Screen.PRACTICE },
                onOpenMemory = { screen = Screen.MEMORY },
            )
        }
        if (leftOpen) {
            LeftDrawer(
                vm = viewModel, state = state, onClose = { leftOpen = false },
                onOpenSettings = { screen = Screen.SETTINGS },
                onOpenProfile = { screen = Screen.PROFILE },
                onOpenResumes = { screen = Screen.RESUMES },
                onOpenPractice = { screen = Screen.PRACTICE },
                onOpenMemory = { screen = Screen.MEMORY },
            )
        }
        if (rightOpen) {
            RightDrawer(viewModel, state, onClose = { rightOpen = false })
        }
        UpdateDialog(state, onDismiss = { viewModel.dismissUpdatePrompt() }, onInstall = { viewModel.downloadAndInstallUpdate() })
        NoticeHost(state, onDismiss = { viewModel.clearNotice() })
    }
}
