package com.horizonteminimal.pomodoro;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "Diagnostics")
public class DiagnosticsPlugin extends Plugin {
    @PluginMethod
    public void getNativeLogs(PluginCall call) {
        try {
            String report = AppCrashLogger.collectNativeReport(getContext());
            JSObject result = new JSObject();
            result.put("report", report);
            call.resolve(result);
        } catch (Throwable t) {
            JSObject result = new JSObject();
            result.put("report", "(error obteniendo logs nativos: " + t.getMessage() + ")");
            call.resolve(result);
        }
    }

    @PluginMethod
    public void exportLogs(PluginCall call) {
        String rawFilename = call.getString("filename", "simple-pomodoro-logs.txt");
        String content = call.getString("content", "");
        String safeFilename = sanitizeFilename(rawFilename);

        try {
            Context ctx = getContext();
            File outFile = new File(ctx.getCacheDir(), safeFilename);
            try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
                fos.flush();
            }

            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("text/plain");
            sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeFilename);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            sendIntent.setClipData(ClipData.newRawUri(safeFilename, uri));

            Intent chooser = Intent.createChooser(sendIntent, "Exportar logs de Simple Pomodoro");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (getActivity() != null) {
                getActivity().startActivity(chooser);
            } else {
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(chooser);
            }

            JSObject result = new JSObject();
            result.put("exported", true);
            result.put("filename", safeFilename);
            call.resolve(result);
        } catch (Throwable t) {
            AppCrashLogger.logEvent(getContext(), "DiagnosticsPlugin", "Error exportando logs: " + t.getMessage());
            call.reject("No se pudieron exportar los logs: " + t.getMessage(), t instanceof Exception ? (Exception) t : null);
        }
    }

    private static String sanitizeFilename(String input) {
        if (input == null || input.trim().isEmpty()) {
            return "simple-pomodoro-logs.txt";
        }
        String sanitized = input.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (sanitized.isEmpty() || sanitized.equals(".") || sanitized.equals("..")) {
            return "simple-pomodoro-logs.txt";
        }
        return sanitized;
    }
}
