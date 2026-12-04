package com.astraforge.testapp;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import com.astraforge.engine.core.AstraProjectBootstrap;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.Window;
import android.view.WindowManager;
import com.astraforge.engine.sandbox.AstraTestSandboxView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Unified Android & Chromebook/PC Launcher Activity for AstraForge 3D Engine (v2.1.0 ⇄ v3.0.0).
 * Supports picking custom .OBJ, .FBX, and .JSON 3D models via Storage Access Framework.
 */
public final class MainActivity extends Activity {
    private static final int REQ_PICK_3D_MODEL = 4031;
    private AstraTestSandboxView sandboxView;
    private boolean resumed;

    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        if(AstraProjectBootstrap.scriptsPresent()) {
            new AlertDialog.Builder(this).setTitle("AstraForge script warning")
                .setMessage("This scene contains JavaScript. It is not an OS security sandbox. Run only code you trust. Continue?")
                .setCancelable(false).setPositiveButton("Run",new DialogInterface.OnClickListener(){
                    public void onClick(DialogInterface dialog,int which) {openSandbox();}
                }).setNegativeButton("Cancel",new DialogInterface.OnClickListener(){
                    public void onClick(DialogInterface dialog,int which) {finish();}
                }).show();
        } else openSandbox();
    }

    private void openSandbox() {
        if(isFinishing() || sandboxView!=null)return;
        sandboxView = new AstraTestSandboxView(this);
        sandboxView.filePickerListener = new AstraTestSandboxView.ExternalFilePickerListener() {
            public void onRequestPick3DModelFile() {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    startActivityForResult(intent, REQ_PICK_3D_MODEL);
                } catch (Throwable ignored) {}
            }
        };
        setContentView(sandboxView);
        if(resumed)sandboxView.onResume();
    }

    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_3D_MODEL && resultCode == Activity.RESULT_OK && data != null) {
            Uri uri = data.getData();
            if (uri != null && sandboxView != null) {
                try {
                    String name = queryDisplayName(uri);
                    InputStream in = getContentResolver().openInputStream(uri);
                    if (in != null) {
                        ByteArrayOutputStream bos = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384];
                        int r;
                        while ((r = in.read(buf)) > 0) {
                            bos.write(buf, 0, r);
                        }
                        in.close();
                        sandboxView.loadExternalModelBytes(name, bos.toByteArray());
                    }
                } catch (Throwable ignored) {}
            }
        }
    }

    private String queryDisplayName(Uri uri) {
        String fallback = uri.getLastPathSegment();
        if (fallback == null) fallback = "CustomModel.obj";
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String n = c.getString(idx);
                    if (n != null && n.length() > 0) return n;
                }
            }
        } catch (Throwable ignored) {
        } finally {
            if (c != null) c.close();
        }
        return fallback;
    }

    protected void onResume() {
        super.onResume();
        resumed=true;
        if (sandboxView != null) sandboxView.onResume();
    }

    protected void onPause() {
        resumed=false;
        if (sandboxView != null) sandboxView.onPause();
        super.onPause();
    }
}
