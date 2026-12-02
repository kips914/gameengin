package com.astraforge.testapp;

import android.app.Activity;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import com.astraforge.engine.sandbox.AstraTestSandboxView;

/**
 * Android Launcher Activity mounting AstraForge 3D Engine's built-in Test Sandbox.
 */
public final class MainActivity extends Activity {
    private AstraTestSandboxView sandboxView;

    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        sandboxView = new AstraTestSandboxView(this);
        setContentView(sandboxView);
    }

    protected void onResume() {
        super.onResume();
        if (sandboxView != null) sandboxView.onResume();
    }

    protected void onPause() {
        if (sandboxView != null) sandboxView.onPause();
        super.onPause();
    }
}
