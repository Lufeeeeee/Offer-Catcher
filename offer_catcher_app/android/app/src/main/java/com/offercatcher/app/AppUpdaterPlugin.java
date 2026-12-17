package com.offercatcher.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 应用内更新插件：读取当前版本号，下载新版 APK 到缓存目录并调起系统安装器。
 * 下载与安装在后台线程执行，进度通过 downloadProgress 事件通知前端。
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private String pendingApkPath = null;

    @PluginMethod
    public void getVersion(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
            JSObject result = new JSObject();
            result.put("versionCode", code);
            result.put("versionName", info.versionName == null ? "" : info.versionName);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("无法读取当前版本", "VERSION_UNAVAILABLE");
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
            call.reject("下载地址无效", "INVALID_URL");
            return;
        }
        final String versionName = call.getString("versionName", "update");
        call.resolve();
        executor.execute(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists()) dir.mkdirs();
                File apk = new File(dir, "OfferCatcher-" + versionName.replaceAll("[^A-Za-z0-9._-]", "_") + ".apk");
                HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.connect();
                int status = conn.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) {
                    notifyProgress(-1, "下载失败（HTTP " + status + "）");
                    return;
                }
                int total = conn.getContentLength();
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[16384];
                    long done = 0;
                    int lastPercent = -1;
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        done += read;
                        if (total > 0) {
                            int percent = (int) (done * 100 / total);
                            if (percent != lastPercent && percent % 2 == 0) {
                                lastPercent = percent;
                                notifyProgress(percent, null);
                            }
                        }
                    }
                }
                conn.disconnect();
                notifyProgress(100, null);
                pendingApkPath = apk.getAbsolutePath();
                getActivity().runOnUiThread(() -> installPending());
            } catch (Exception error) {
                notifyProgress(-1, "下载失败，请检查网络后重试");
            }
        });
    }

    private void notifyProgress(int percent, String message) {
        JSObject data = new JSObject();
        data.put("percent", percent);
        if (message != null) data.put("message", message);
        notifyListeners("downloadProgress", data);
    }

    private void installPending() {
        if (pendingApkPath == null) return;
        File apk = new File(pendingApkPath);
        if (!apk.exists()) {
            pendingApkPath = null;
            notifyProgress(-1, "安装包不存在，请重新下载");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            // 引导用户开启「安装未知应用」权限，返回后自动继续安装。
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(intent);
            JSObject data = new JSObject();
            data.put("status", "permission");
            notifyListeners("installStatus", data);
            return;
        }
        launchInstaller(apk);
    }

    private void launchInstaller(File apk) {
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
            pendingApkPath = null;
        } catch (Exception error) {
            notifyProgress(-1, "无法调起安装器，请手动下载安装");
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (pendingApkPath != null) installPending();
        JSObject data = new JSObject();
        data.put("resumedAt", System.currentTimeMillis());
        notifyListeners("resume", data);
    }
}
