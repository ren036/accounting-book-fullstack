package com.ren036.accountingbook;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "BackupFiles")
public class BackupFilesPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType");
        if (fileName == null || mimeType == null || call.getString("base64") == null) {
            call.reject("备份文件信息不完整。");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mimeType)
            .putExtra(Intent.EXTRA_TITLE, fileName);
        try {
            startActivityForResult(call, intent, "onDocumentCreated");
        } catch (ActivityNotFoundException exception) {
            call.reject("此设备无法打开文件保存界面。", exception);
        }
    }

    @ActivityCallback
    private void onDocumentCreated(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }

        Intent data = result.getData();
        Uri destination = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || destination == null) {
            call.reject("无法取得备份文件的保存位置。");
            return;
        }

        getBridge().execute(() -> writeBackup(call, destination));
    }

    private void writeBackup(PluginCall call, Uri destination) {
        try {
            byte[] bytes = Base64.decode(call.getString("base64"), Base64.DEFAULT);
            try (OutputStream output = getContext().getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException("The document provider did not open an output stream");
                output.write(bytes);
            }
            call.resolve(new JSObject().put("saved", true));
        } catch (IOException | IllegalArgumentException | SecurityException exception) {
            call.reject("无法保存备份，请换一个位置重试。", exception);
        }
    }
}
