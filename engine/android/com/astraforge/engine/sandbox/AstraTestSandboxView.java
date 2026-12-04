package com.astraforge.engine.sandbox;

import android.app.AlertDialog;
import android.content.Context;
import android.content.ClipboardManager;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.EffectsLibrary;
import com.astraforge.engine.graphics.HighResTextureManager;
import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.Mesh;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.math.Vec3;
import com.astraforge.engine.physics.RigidBody;
import com.astraforge.engine.tech.AstraSRTech;
import com.astraforge.engine.tools.EngineProfiler;
import com.astraforge.engine.tools.ProfilerReport;
import com.astraforge.engine.tools.ModelAssetLoader;
import com.astraforge.engine.tools.TouchOrbitController;
import com.astraforge.engine.world.WorldMapManager;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Unified AstraForge 3D Engine Sandbox UI (v2.1.0 ⇄ v3.0.0) adapted for both Smartphones & Tablets/PCs:
 *  - Live Engine Version Selector (v2.1.0 Classic ⇄ v3.0.0 Next-Gen) right in Top HUD
 *  - Adaptive Phone (bottom dock) & Widescreen PC/Tablet (side inspector) layout
 *  - OBJ / FBX / JSON 3D Models + File Picker hook + AnimGraph™ Animations
 *  - 1080p / 2K / 4K / 8K High-Res GPU Textures + Distinct Non-Mirror PBR Materials
 *  - AstraSR™ (DLSS Analogue) + ChronoFrame™ (2x/3x Frame Generation) + HyperOpt™ 3.0 Frustum Culling
 *  - FluxPhys™ Multi-Parameter Physics + EchoWave™ 3D Spatial Audio
 */
public final class AstraTestSandboxView extends FrameLayout {
    public interface ExternalFilePickerListener {
        void onRequestPick3DModelFile();
    }

    public final AstraGLSurfaceView glView;
    public ExternalFilePickerListener filePickerListener = null;

    private TextView fpsBadgeText;
    private TextView telemetryDetailsText;
    private TextView dlssTitleLabel;
    private Button versionToggleBtn;
    private Button topDlssGenBtn;
    private LinearLayout topQuickRow;
    private LinearLayout bottomDock;
    private ScrollView dockScroll;
    private Button toggleUiBtn;

    private final List<View> v3OnlySections = new ArrayList<View>();
    private final List<Button> tabButtons = new ArrayList<Button>();
    private final List<View> tabPanels = new ArrayList<View>();
    private final List<Button> dlssGenButtons = new ArrayList<Button>();

    private final List<Button> shapeButtons = new ArrayList<Button>();
    private final List<Button> modelButtons = new ArrayList<Button>();
    private final List<Button> animButtons = new ArrayList<Button>();
    private final List<Button> materialButtons = new ArrayList<Button>();
    private final List<Button> texStyleButtons = new ArrayList<Button>();
    private final List<Button> texResButtons = new ArrayList<Button>();
    private final List<Button> expButtons = new ArrayList<Button>();
    private final List<Button> vfxAmbientButtons = new ArrayList<Button>();
    private final List<Button> mapButtons = new ArrayList<Button>();
    private final List<Button> trafficButtons = new ArrayList<Button>();
    private final List<Button> presetButtons = new ArrayList<Button>();
    private final List<Button> srButtons = new ArrayList<Button>();
    private final List<Button> fgButtons = new ArrayList<Button>();
    private final List<Button> weightPresetButtons = new ArrayList<Button>();

    private SeekBar roughnessSeek;
    private SeekBar transmissionSeek;
    private SeekBar metallicSeek;
    private SeekBar weightSeek;
    private TextView weightLabel;
    private SeekBar scaleResolutionSeek;
    private TextView scaleResolutionLabel;

    private Button gravBtn;
    private Button waterBtn;
    private Button windBtn;
    private Button audioBtn;
    private Button btnLiteRay;
    private Button btnHyperOpt;
    private Button btnNanoGI;
    private Button btnMicroShadow;
    private Button btnWireframe;

    private boolean uiVisible = true;
    private boolean isVersion3State = true;
    private boolean autoRotateState = false;
    private boolean gravityState = false;
    private boolean springState = false;
    private boolean buoyancyState = false;
    private boolean vortexState = false;
    private boolean windState = false;
    private boolean fluxState = true;
    private boolean audioState = true;
    private int selectedExpType = 0;
    private boolean bloomState = true;
    private boolean flareState = true;
    private boolean dispersionState = true;
    private boolean camShakeState = true;
    private int activeDlssGen = AstraSRTech.GEN_DLSS_1_5;

    private boolean liteRayState = true;
    private boolean hyperOptState = true;
    private boolean nanoGIState = true;
    private boolean microShadowState = true;
    private boolean wireframeState = false;

    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private final Runnable telemetryUpdater = new Runnable() {
        public void run() {
            updateTelemetryHud();
            uiHandler.postDelayed(this, 250L);
        }
    };

    public AstraTestSandboxView(Context context) {
        super(context);
        setBackgroundColor(Color.rgb(10, 14, 24));

        // 1. Hardware OpenGL ES 3.0 3D Engine Surface
        glView = new AstraGLSurfaceView(context);
        addView(glView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // 2. Top Live FPS + Engine Version Selector (v2.1.0 ⇄ v3.0.0) + Quick DLSS 1.5 + Hide UI
        final LinearLayout topHud = buildTopTelemetryBar(context);
        final FrameLayout.LayoutParams topLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.TOP
        );
        topLp.setMargins(dp(8), dp(8), dp(8), 0);
        addView(topHud, topLp);

        // 3. Adaptive Phone / PC Control Dock
        bottomDock = buildBottomControlDock(context);
        addView(bottomDock);
        applyAdaptiveDockLayout(getResources().getConfiguration());

        // Safe-Area Inset Handling for Android 14/15/16 Punch-Hole Cameras, Status Bars & Gesture Bars!
        setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (insets == null) return null;
                int insetTop = insets.getSystemWindowInsetTop();
                int insetBottom = insets.getSystemWindowInsetBottom();
                int insetLeft = insets.getSystemWindowInsetLeft();
                int insetRight = insets.getSystemWindowInsetRight();

                topLp.setMargins(
                    dp(8) + insetLeft,
                    Math.max(dp(8), insetTop + dp(4)),
                    dp(8) + insetRight,
                    0
                );
                topHud.setLayoutParams(topLp);

                if (bottomDock != null && bottomDock.getLayoutParams() instanceof FrameLayout.LayoutParams) {
                    FrameLayout.LayoutParams bLp = (FrameLayout.LayoutParams) bottomDock.getLayoutParams();
                    bLp.leftMargin = dp(8) + insetLeft;
                    bLp.rightMargin = dp(8) + insetRight;
                    bLp.bottomMargin = Math.max(dp(8), insetBottom + dp(6));
                    bottomDock.setLayoutParams(bLp);
                }
                return insets;
            }
        });

        selectTab(0);
        highlightGroupButton(shapeButtons, 0);
        highlightGroupButton(animButtons, 0);
        highlightGroupButton(materialButtons, 0);
        highlightGroupButton(texStyleButtons, 0);
        highlightGroupButton(texResButtons, 1);
        highlightGroupButton(mapButtons, 0);
        highlightGroupButton(trafficButtons, 1);
        highlightGroupButton(presetButtons, 2);
        highlightGroupButton(srButtons, 2);
        highlightGroupButton(fgButtons, 1);
        highlightGroupButton(weightPresetButtons, 1);
    }

    protected void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyAdaptiveDockLayout(newConfig);
    }

    private void applyAdaptiveDockLayout(Configuration cfg) {
        if (bottomDock == null || dockScroll == null) return;
        boolean widePcOrLandscape = (cfg != null) &&
            (cfg.orientation == Configuration.ORIENTATION_LANDSCAPE || cfg.screenWidthDp >= 640);
        if (widePcOrLandscape) {
            FrameLayout.LayoutParams sideLp = new FrameLayout.LayoutParams(
                dp(Math.min(410, Math.max(320, cfg.screenWidthDp / 2))),
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.END
            );
            sideLp.setMargins(dp(8), dp(54), dp(8), dp(8));
            bottomDock.setLayoutParams(sideLp);
            LinearLayout.LayoutParams sLp = (LinearLayout.LayoutParams) dockScroll.getLayoutParams();
            sLp.height = dp(215);
            dockScroll.setLayoutParams(sLp);
        } else {
            FrameLayout.LayoutParams botLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            );
            botLp.setMargins(dp(8), 0, dp(8), dp(8));
            bottomDock.setLayoutParams(botLp);
            LinearLayout.LayoutParams sLp = (LinearLayout.LayoutParams) dockScroll.getLayoutParams();
            sLp.height = dp(186);
            dockScroll.setLayoutParams(sLp);
        }
    }

    // Called on the UI thread with a CPU-prepared mesh. Scene changes stay on
    // the renderer thread; the selection is highlighted only after success.
    public void applyExternalModel(final String fileName, final Mesh mesh) {
        if (mesh == null) return;
        glView.queueEvent(new Runnable() {
            public void run() {
                try {
                    glView.engine.applyCustomHeroMesh(mesh, fileName);
                    post(new Runnable() { public void run() {
                        if (!isAttachedToWindow()) return;
                        highlightGroupButton(shapeButtons, -1);
                        highlightGroupButton(modelButtons, 3);
                        Toast.makeText(getContext(), "Model imported", Toast.LENGTH_SHORT).show();
                    }});
                } catch (final RuntimeException ex) {
                    post(new Runnable() { public void run() {
                        if (isAttachedToWindow()) Toast.makeText(getContext(), "Model could not be applied", Toast.LENGTH_LONG).show();
                    }});
                }
            }
        });
    }

    // Preserve the existing public API for hosts supplying model bytes.
    public void loadExternalModelBytes(final String fileName, final byte[] bytes) {
        if (bytes == null || bytes.length == 0) return;
        glView.queueEvent(new Runnable() {
            public void run() {
                try {
                    final Mesh mesh = ModelAssetLoader.loadFromBytes(fileName, bytes);
                    glView.engine.applyCustomHeroMesh(mesh, fileName);
                    post(new Runnable() { public void run() {
                        if (!isAttachedToWindow()) return;
                        highlightGroupButton(shapeButtons, -1); highlightGroupButton(modelButtons, 3);
                    }});
                } catch (Exception ex) {
                    post(new Runnable() { public void run() {
                        if (isAttachedToWindow()) Toast.makeText(getContext(), "Model import failed", Toast.LENGTH_LONG).show();
                    }});
                }
            }
        });
    }

    public void onResume() {
        glView.onResume();
        glView.engine.audioEngine.start();
        uiHandler.post(telemetryUpdater);
    }

    public void onPause() {
        uiHandler.removeCallbacks(telemetryUpdater);
        glView.engine.audioEngine.stop();
        glView.onPause();
    }

    private LinearLayout buildTopTelemetryBar(Context ctx) {
        LinearLayout outer = new LinearLayout(ctx);
        outer.setOrientation(LinearLayout.VERTICAL);
        outer.setPadding(dp(8), dp(6), dp(8), dp(6));
        outer.setBackground(makeRoundedBg(Color.argb(222, 11, 17, 30), Color.argb(145, 56, 189, 248), dp(14)));

        // ROW 1: [FPS Pill] + [Single-Line Telemetry] + [v3.0 ⇄] + [Скрыть] — NEVER wraps or stretches!
        LinearLayout row1 = new LinearLayout(ctx);
        row1.setOrientation(LinearLayout.HORIZONTAL);
        row1.setGravity(Gravity.CENTER_VERTICAL);

        fpsBadgeText = new TextView(ctx);
        fpsBadgeText.setText("— FPS");
        fpsBadgeText.setSingleLine(true);
        fpsBadgeText.setMaxLines(1);
        fpsBadgeText.setIncludeFontPadding(false);
        fpsBadgeText.setTextColor(Color.rgb(52, 211, 153));
        fpsBadgeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        fpsBadgeText.setTypeface(Typeface.SANS_SERIF, Typeface.BOLD);
        fpsBadgeText.setPadding(dp(7), dp(4), dp(7), dp(4));
        fpsBadgeText.setBackground(makeRoundedBg(Color.argb(195, 6, 46, 38), Color.argb(150, 52, 211, 153), dp(8)));
        row1.addView(fpsBadgeText);
        fpsBadgeText.setContentDescription("Открыть снимок профайлера");
        fpsBadgeText.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { showProfilerSnapshot(); }
        });

        telemetryDetailsText = new TextView(ctx);
        telemetryDetailsText.setText("Профайлер: нажмите FPS");
        telemetryDetailsText.setSingleLine(true);
        telemetryDetailsText.setMaxLines(1);
        telemetryDetailsText.setEllipsize(TextUtils.TruncateAt.END);
        telemetryDetailsText.setIncludeFontPadding(false);
        telemetryDetailsText.setTextColor(Color.rgb(203, 213, 225));
        telemetryDetailsText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.0f);
        telemetryDetailsText.setPadding(dp(7), 0, dp(5), 0);
        LinearLayout.LayoutParams midLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.0f);
        row1.addView(telemetryDetailsText, midLp);

        versionToggleBtn = makeCompactButton("v3.0", true);
        LinearLayout.LayoutParams verLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, dp(28)
        );
        verLp.rightMargin = dp(4);
        versionToggleBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                isVersion3State = !isVersion3State;
                final String ver = isVersion3State ? AstraEngine.VERSION_3_0_0 : AstraEngine.VERSION_2_1_0;
                versionToggleBtn.setText(isVersion3State ? "v3.0" : "v2.1");
                applyButtonAppearance(versionToggleBtn, isVersion3State);
                for (int i = 0; i < v3OnlySections.size(); i++) {
                    v3OnlySections.get(i).setVisibility(isVersion3State ? View.VISIBLE : View.GONE);
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.setEngineVersion(ver);
                    }
                });
            }
        });
        row1.addView(versionToggleBtn, verLp);

        toggleUiBtn = makeCompactButton("Скрыть", false);
        LinearLayout.LayoutParams hideLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, dp(28)
        );
        toggleUiBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                uiVisible = !uiVisible;
                bottomDock.setVisibility(uiVisible ? View.VISIBLE : View.GONE);
                if (topQuickRow != null) {
                    topQuickRow.setVisibility(uiVisible ? View.VISIBLE : View.GONE);
                }
                toggleUiBtn.setText(uiVisible ? "Скрыть" : "Меню");
            }
        });
        row1.addView(toggleUiBtn, hideLp);
        outer.addView(row1);

        // ROW 2: 5 Symmetrical Equal-Width Quick Buttons (DLSS 1.5 | Зеркало | Стекло | Взрыв | Центр)
        topQuickRow = new LinearLayout(ctx);
        topQuickRow.setOrientation(LinearLayout.HORIZONTAL);
        topQuickRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams qRowLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        qRowLp.topMargin = dp(5);

        topDlssGenBtn = makeCompactButton("⚡ DLSS 1.5", true);
        topDlssGenBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                int nextGen = (activeDlssGen == AstraSRTech.GEN_DLSS_1_5)
                    ? AstraSRTech.GEN_DLSS_2_0
                    : AstraSRTech.GEN_DLSS_1_5;
                applyDlssGenerationFromUi(nextGen);
            }
        });

        Button qMirrorBtn = makeCompactButton("🪞 Зеркало", false);
        qMirrorBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                applyQuickHeroMaterial(0);
            }
        });

        Button qGlassBtn = makeCompactButton("💎 Стекло", false);
        qGlassBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                applyQuickHeroMaterial(1);
            }
        });

        Button topBlastBtn = makeCompactButton("💥 Взрыв", true);
        topBlastBtn.setBackground(makeRoundedBg(Color.rgb(220, 38, 38), Color.rgb(251, 146, 60), dp(9)));
        topBlastBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                if (!gravityState) {
                    gravityState = true;
                    if (gravBtn != null) styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.triggerRealisticExplosion(selectedExpType);
                    }
                });
            }
        });

        Button topCenterBtn = makeCompactButton("Центр", false);
        topCenterBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                triggerReturnHeroToCenter();
            }
        });

        Button[] qBtns = new Button[] { topDlssGenBtn, qMirrorBtn, qGlassBtn, topBlastBtn, topCenterBtn };
        for (int i = 0; i < qBtns.length; i++) {
            qBtns[i].setPadding(dp(3), 0, dp(3), 0);
            qBtns[i].setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.8f);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(28), 1.0f);
            if (i > 0) lp.leftMargin = dp(4);
            topQuickRow.addView(qBtns[i], lp);
        }

        outer.addView(topQuickRow, qRowLp);
        return outer;
    }

    private void applyQuickHeroMaterial(final int presetIdx) {
        highlightGroupButton(materialButtons, presetIdx);
        final Material chosen = createPresetMaterialByIndex(presetIdx);
        if (roughnessSeek != null) roughnessSeek.setProgress(Math.round(chosen.roughness * 100f));
        if (transmissionSeek != null) transmissionSeek.setProgress(Math.round(chosen.transmission * 100f));
        if (metallicSeek != null) metallicSeek.setProgress(Math.round(chosen.metallic * 100f));
        glView.queueEvent(new Runnable() {
            public void run() {
                glView.engine.setHeroMaterial(chosen);
            }
        });
    }

    private void applyDlssGenerationFromUi(final int gen) {
        activeDlssGen = gen;
        boolean is15 = (gen == AstraSRTech.GEN_DLSS_1_5);
        highlightGroupButton(dlssGenButtons, is15 ? 0 : 1);
        if (topDlssGenBtn != null) {
            topDlssGenBtn.setText(is15 ? "⚡ DLSS 1.5" : "💎 DLSS 2.0");
            applyButtonAppearance(topDlssGenBtn, true);
        }
        String[] labels = is15 ? AstraSRTech.MODE_NAMES_1_5 : AstraSRTech.MODE_NAMES_2_0;
        for (int i = 0; i < srButtons.size() && i < labels.length; i++) {
            srButtons.get(i).setText(labels[i]);
        }
        if (dlssTitleLabel != null) {
            dlssTitleLabel.setText(is15
                ? "Режимы Astra DLSS 1.5 ⚡ (Хорошая графика + Очень сильная оптимизация):"
                : "Режимы Astra DLSS 2.0 💎 (Bicubic 5-Tap + Чистый Perceptual TAAU + RCAS 2.0):");
        }
        glView.queueEvent(new Runnable() {
            public void run() {
                glView.engine.astraSRTech.setGeneration(gen);
                if (glView.engine.astraSRTech.getMode() == AstraSRTech.MODE_OFF) {
                    glView.engine.astraSRTech.setMode(AstraSRTech.MODE_QUALITY);
                }
                glView.engine.renderer.resetTemporalHistory();
            }
        });
    }

    private LinearLayout buildBottomControlDock(Context ctx) {
        LinearLayout dock = new LinearLayout(ctx);
        dock.setOrientation(LinearLayout.VERTICAL);
        dock.setPadding(dp(9), dp(7), dp(9), dp(9));
        dock.setBackground(makeRoundedBg(Color.argb(228, 13, 19, 34), Color.argb(120, 71, 85, 105), dp(18)));

        TextView hint = new TextView(ctx);
        hint.setText("⚡ DLSS 1.5 • Зеркало и Стекло • 1 палец: вращать • 2x тап: Взрыв!");
        hint.setSingleLine(true);
        hint.setMaxLines(1);
        hint.setEllipsize(TextUtils.TruncateAt.END);
        hint.setTextColor(Color.rgb(148, 163, 184));
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(0, 0, 0, dp(5));
        dock.addView(hint);

        LinearLayout tabRow = new LinearLayout(ctx);
        tabRow.setOrientation(LinearLayout.HORIZONTAL);
        String[] titles = new String[] { "Фигуры", "Стекло", "💥 VFX", "Карта", "Физика", "DLSS" };
        for (int i = 0; i < titles.length; i++) {
            final int tabIdx = i;
            Button tb = makeCompactButton(titles[i], i == 0);
            tb.setPadding(dp(2), 0, dp(2), 0);
            tb.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.0f);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(32), 1.0f);
            if (i > 0) lp.leftMargin = dp(3);
            tb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    selectTab(tabIdx);
                }
            });
            tabButtons.add(tb);
            tabRow.addView(tb, lp);
        }
        dock.addView(tabRow);

        dockScroll = new ScrollView(ctx);
        dockScroll.setVerticalScrollBarEnabled(false);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(178)
        );
        scrollLp.topMargin = dp(6);

        FrameLayout panelHost = new FrameLayout(ctx);
        tabPanels.add(buildObjectTab(ctx));
        tabPanels.add(buildMaterialTab(ctx));
        tabPanels.add(buildVfxTab(ctx));
        tabPanels.add(buildMapTab(ctx));
        tabPanels.add(buildPhysicsTab(ctx));
        tabPanels.add(buildGraphicsTab(ctx));

        for (int i = 0; i < tabPanels.size(); i++) {
            tabPanels.get(i).setPadding(dp(2), dp(2), dp(2), dp(14));
            panelHost.addView(tabPanels.get(i));
        }

        dockScroll.addView(panelHost);
        dock.addView(dockScroll, scrollLp);
        return dock;
    }

    private View buildObjectTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Базовые 3D фигуры (точная аналитическая коллизия):"));
        HorizontalScrollView hsv = new HorizontalScrollView(ctx);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);

        final String[] names = new String[] { "Куб", "Шар", "Цилиндр", "Тор", "Капсула", "Конус" };
        final int[] meshTypes = new int[] {
            MeshFactory.MESH_CUBE, MeshFactory.MESH_SPHERE, MeshFactory.MESH_CYLINDER,
            MeshFactory.MESH_TORUS, MeshFactory.MESH_CAPSULE, MeshFactory.MESH_CONE
        };

        for (int i = 0; i < names.length; i++) {
            final int idx = i;
            Button b = makeCompactButton(names[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34)
            );
            lp.rightMargin = dp(6);
            b.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(shapeButtons, idx);
                    highlightGroupButton(modelButtons, -1);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.setHeroShape(meshTypes[idx]);
                        }
                    });
                }
            });
            shapeButtons.add(b);
            row.addView(b, lp);
        }
        hsv.addView(row);
        col.addView(hsv);

        // v3.0 3D Models (.OBJ / .FBX / .JSON) + Animations Section
        LinearLayout v3ModelsBox = new LinearLayout(ctx);
        v3ModelsBox.setOrientation(LinearLayout.VERTICAL);
        v3ModelsBox.addView(makeSectionLabel("v3.0 — Импорт 3D Моделей (.OBJ, .FBX, .JSON):"));

        HorizontalScrollView mhsv = new HorizontalScrollView(ctx);
        mhsv.setHorizontalScrollBarEnabled(false);
        LinearLayout mrow = new LinearLayout(ctx);
        mrow.setOrientation(LinearLayout.HORIZONTAL);
        final String[] modelLabels = new String[] {
            "🚀 Истребитель (.OBJ)", "⚙️ Меха-Ядро (.FBX)", "🤖 Робот (.JSON)", "📂 Свой .OBJ/.FBX/.JSON"
        };
        for (int i = 0; i < modelLabels.length; i++) {
            final int mIdx = i;
            Button mb = makeCompactButton(modelLabels[i], false);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34)
            );
            lp.rightMargin = dp(6);
            mb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    if (mIdx == 3) {
                        if (filePickerListener != null) filePickerListener.onRequestPick3DModelFile();
                        return;
                    }
                    highlightGroupButton(shapeButtons, -1);
                    highlightGroupButton(modelButtons, mIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            Mesh m = ModelAssetLoader.createBuiltInSampleMesh(mIdx);
                            String label = (mIdx == 0) ? "Starship.obj" : (mIdx == 1 ? "MechaCore.fbx" : "AstraBot.json");
                            glView.engine.applyCustomHeroMesh(m, label);
                        }
                    });
                }
            });
            modelButtons.add(mb);
            mrow.addView(mb, lp);
        }
        mhsv.addView(mrow);
        v3ModelsBox.addView(mhsv);

        v3ModelsBox.addView(makeSectionLabel("v3.0 — Анимации (AnimGraph™ + GPU Скелетная деформация):"));
        HorizontalScrollView ahsv = new HorizontalScrollView(ctx);
        ahsv.setHorizontalScrollBarEnabled(false);
        LinearLayout arow = new LinearLayout(ctx);
        arow.setOrientation(LinearLayout.HORIZONTAL);
        final String[] animLabels = new String[] {
            "Выкл", "Левитация", "Разворот 360°", "Прыжки (Squash)", "Скелетная Волна GPU"
        };
        for (int i = 0; i < animLabels.length; i++) {
            final int aIdx = i;
            Button ab = makeCompactButton(animLabels[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            ab.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(animButtons, aIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.animController.mode = aIdx;
                        }
                    });
                }
            });
            animButtons.add(ab);
            arow.addView(ab, lp);
        }
        ahsv.addView(arow);
        v3ModelsBox.addView(ahsv);
        v3OnlySections.add(v3ModelsBox);
        col.addView(v3ModelsBox);

        LinearLayout ctrlRow = new LinearLayout(ctx);
        ctrlRow.setOrientation(LinearLayout.HORIZONTAL);
        ctrlRow.setPadding(0, dp(7), 0, dp(4));

        Button centerBtn = makeCompactButton("В середину", true);
        centerBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                triggerReturnHeroToCenter();
            }
        });

        final Button autoRotBtn = makeCompactButton("Авто-вращ: ВЫКЛ", false);
        autoRotBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                autoRotateState = !autoRotateState;
                styleToggle(autoRotBtn, autoRotateState, "Авто-вращ: ВКЛ", "Авто-вращ: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.touchController.autoRotateObject = autoRotateState;
                    }
                });
            }
        });

        final Button touchModeBtn = makeCompactButton("Палец: Объект", true);
        touchModeBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                final boolean currentlyObj = touchModeBtn.getText().toString().contains("Объект");
                touchModeBtn.setText(currentlyObj ? "Палец: Камера" : "Палец: Объект");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.touchController.touchMode = currentlyObj
                            ? TouchOrbitController.MODE_ORBIT_CAMERA
                            : TouchOrbitController.MODE_SPIN_OBJECT;
                    }
                });
            }
        });

        LinearLayout.LayoutParams w1 = new LinearLayout.LayoutParams(0, dp(33), 0.95f);
        w1.rightMargin = dp(5);
        LinearLayout.LayoutParams w2 = new LinearLayout.LayoutParams(0, dp(33), 1.05f);
        w2.rightMargin = dp(5);
        LinearLayout.LayoutParams w3 = new LinearLayout.LayoutParams(0, dp(33), 1.0f);
        ctrlRow.addView(centerBtn, w1);
        ctrlRow.addView(autoRotBtn, w2);
        ctrlRow.addView(touchModeBtn, w3);
        col.addView(ctrlRow);

        col.addView(makeSectionLabel("Масштаб выбранного объекта / 3D модели:"));
        SeekBar sizeSeek = new SeekBar(ctx);
        sizeSeek.setMax(100);
        sizeSeek.setProgress(45);
        sizeSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, final int progress, boolean fromUser) {
                if (!fromUser) return;
                glView.queueEvent(new Runnable() {
                    public void run() {
                        float sc = 0.55f + (progress / 100.0f) * 1.0f;
                        glView.engine.setHeroScale(sc);
                    }
                });
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(sizeSeek);

        return col;
    }

    private View buildMaterialTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Физически точные PBR Материалы (не зеркалят на матовых!):"));
        HorizontalScrollView hsv = new HorizontalScrollView(ctx);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);

        final String[] matNames = Material.PRESET_LABELS;

        for (int i = 0; i < matNames.length; i++) {
            final int idx = i;
            Button b = makeCompactButton(matNames[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(35)
            );
            lp.rightMargin = dp(6);
            b.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(materialButtons, idx);
                    final Material chosen = createPresetMaterialByIndex(idx);
                    if (roughnessSeek != null) roughnessSeek.setProgress(Math.round(chosen.roughness * 100f));
                    if (transmissionSeek != null) transmissionSeek.setProgress(Math.round(chosen.transmission * 100f));
                    if (metallicSeek != null) metallicSeek.setProgress(Math.round(chosen.metallic * 100f));
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.setHeroMaterial(chosen);
                        }
                    });
                }
            });
            materialButtons.add(b);
            row.addView(b, lp);
        }
        hsv.addView(row);
        col.addView(hsv);

        // v3.0 AstraTex™ 12-Surface 1080p -> 8K High-Resolution GPU Texture Library
        LinearLayout v3TexBox = new LinearLayout(ctx);
        v3TexBox.setOrientation(LinearLayout.VERTICAL);
        v3TexBox.addView(makeSectionLabel("Библиотека текстур AstraTex™ (12 поверхностей от 1080p до 8K):"));

        HorizontalScrollView tshsv = new HorizontalScrollView(ctx);
        tshsv.setHorizontalScrollBarEnabled(false);
        LinearLayout tsrow = new LinearLayout(ctx);
        tsrow.setOrientation(LinearLayout.HORIZONTAL);
        final String[] styleLabels = HighResTextureManager.STYLE_LABELS;
        for (int i = 0; i < styleLabels.length; i++) {
            final int sIdx = i;
            Button sb = makeCompactButton(styleLabels[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            sb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(texStyleButtons, sIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.textureManager.setTierAndStyle(glView.engine.textureManager.currentTier, sIdx);
                        }
                    });
                }
            });
            texStyleButtons.add(sb);
            tsrow.addView(sb, lp);
        }
        tshsv.addView(tsrow);
        v3TexBox.addView(tshsv);

        LinearLayout resRow = new LinearLayout(ctx);
        resRow.setOrientation(LinearLayout.HORIZONTAL);
        resRow.setPadding(0, dp(5), 0, dp(2));
        final String[] resLabels = new String[] { "1080p", "2K (2048)", "4K (4096)", "8K (8192)" };
        for (int i = 0; i < resLabels.length; i++) {
            final int rIdx = i;
            Button rb = makeCompactButton(resLabels[i], i == 1);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(32), 1.0f);
            if (i > 0) lp.leftMargin = dp(5);
            rb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(texResButtons, rIdx);
                    if (glView.engine.textureManager.currentStyle == 0) {
                        highlightGroupButton(texStyleButtons, 1);
                    }
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            int st = glView.engine.textureManager.currentStyle;
                            if (st == 0) st = 1;
                            glView.engine.textureManager.setTierAndStyle(rIdx, st);
                        }
                    });
                }
            });
            texResButtons.add(rb);
            resRow.addView(rb, lp);
        }
        v3TexBox.addView(resRow);
        v3OnlySections.add(v3TexBox);
        col.addView(v3TexBox);

        col.addView(makeSectionLabel("Шероховатость (Roughness):"));
        roughnessSeek = new SeekBar(ctx);
        roughnessSeek.setMax(100);
        roughnessSeek.setProgress(2);
        roughnessSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, final int progress, boolean fromUser) {
                if (!fromUser) return;
                glView.queueEvent(new Runnable() {
                    public void run() {
                        if (glView.engine.heroEntity != null) {
                            glView.engine.heroEntity.material.roughness = Math.max(0.015f, progress / 100.0f);
                        }
                    }
                });
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(roughnessSeek);

        col.addView(makeSectionLabel("Прозрачность стекла (Transmission — просвечивание фона):"));
        transmissionSeek = new SeekBar(ctx);
        transmissionSeek.setMax(100);
        transmissionSeek.setProgress(0);
        transmissionSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, final int progress, boolean fromUser) {
                if (!fromUser) return;
                glView.queueEvent(new Runnable() {
                    public void run() {
                        if (glView.engine.heroEntity != null) {
                            float tr = progress / 100.0f;
                            glView.engine.heroEntity.material.transmission = tr;
                            if (tr > 0.05f && glView.engine.heroEntity.material.ior < 1.1f) {
                                glView.engine.heroEntity.material.ior = 1.52f;
                            }
                        }
                    }
                });
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(transmissionSeek);

        col.addView(makeSectionLabel("Металличность (Metallic):"));
        metallicSeek = new SeekBar(ctx);
        metallicSeek.setMax(100);
        metallicSeek.setProgress(100);
        metallicSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, final int progress, boolean fromUser) {
                if (!fromUser) return;
                glView.queueEvent(new Runnable() {
                    public void run() {
                        if (glView.engine.heroEntity != null) {
                            glView.engine.heroEntity.material.metallic = progress / 100.0f;
                        }
                    }
                });
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(metallicSeek);

        return col;
    }

    private View buildVfxTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        Button launchBlastBtn = makeCompactButton("💥 ЗАПУСТИТЬ ВЗРЫВ! (Огонь + Ударная волна)", true);
        launchBlastBtn.setBackground(makeRoundedBg(Color.rgb(220, 38, 38), Color.rgb(251, 146, 60), dp(11)));
        LinearLayout.LayoutParams lLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(36)
        );
        lLp.bottomMargin = dp(5);
        launchBlastBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                if (!gravityState) {
                    gravityState = true;
                    if (gravBtn != null) styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.triggerRealisticExplosion(selectedExpType);
                    }
                });
            }
        });
        col.addView(launchBlastBtn, lLp);

        col.addView(makeSectionLabel("Тип взрыва AstraVFX™ (4 многослойных пресета):"));
        HorizontalScrollView ehsv = new HorizontalScrollView(ctx);
        ehsv.setHorizontalScrollBarEnabled(false);
        LinearLayout erow = new LinearLayout(ctx);
        erow.setOrientation(LinearLayout.HORIZONTAL);
        for (int i = 0; i < EffectsLibrary.EXPLOSION_LABELS.length; i++) {
            final int eIdx = i;
            Button eb = makeCompactButton(EffectsLibrary.EXPLOSION_LABELS[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34)
            );
            lp.rightMargin = dp(6);
            eb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    selectedExpType = eIdx;
                    highlightGroupButton(expButtons, eIdx);
                    if (!gravityState) {
                        gravityState = true;
                        if (gravBtn != null) styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                    }
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.triggerRealisticExplosion(eIdx);
                        }
                    });
                }
            });
            expButtons.add(eb);
            erow.addView(eb, lp);
        }
        ehsv.addView(erow);
        col.addView(ehsv);

        col.addView(makeSectionLabel("Библиотека атмосферных 3D-эффектов AstraVFX™:"));
        HorizontalScrollView ahsv = new HorizontalScrollView(ctx);
        ahsv.setHorizontalScrollBarEnabled(false);
        LinearLayout arow = new LinearLayout(ctx);
        arow.setOrientation(LinearLayout.HORIZONTAL);
        for (int i = 0; i < EffectsLibrary.AMBIENT_LABELS.length; i++) {
            final int aIdx = i;
            Button ab = makeCompactButton(EffectsLibrary.AMBIENT_LABELS[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34)
            );
            lp.rightMargin = dp(6);
            ab.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(vfxAmbientButtons, aIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.effectsLibrary.setAmbientPreset(aIdx);
                        }
                    });
                }
            });
            vfxAmbientButtons.add(ab);
            arow.addView(ab, lp);
        }
        ahsv.addView(arow);
        col.addView(ahsv);

        col.addView(makeSectionLabel("Оптические блики, HDR Bloom и спецэффекты камеры:"));
        HorizontalScrollView ohsv = new HorizontalScrollView(ctx);
        ohsv.setHorizontalScrollBarEnabled(false);
        LinearLayout orow = new LinearLayout(ctx);
        orow.setOrientation(LinearLayout.HORIZONTAL);

        final Button bloomBtn = makeCompactButton("HDR Bloom: ВКЛ", true);
        bloomBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                bloomState = !bloomState;
                styleToggle(bloomBtn, bloomState, "HDR Bloom: ВКЛ", "HDR Bloom: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.effectsLibrary.bloomEnabled = bloomState;
                    }
                });
            }
        });

        final Button flareBtn = makeCompactButton("Блики Солнца: ВКЛ", true);
        flareBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                flareState = !flareState;
                styleToggle(flareBtn, flareState, "Блики Солнца: ВКЛ", "Блики Солнца: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.effectsLibrary.lensFlareEnabled = flareState;
                    }
                });
            }
        });

        final Button dispBtn = makeCompactButton("Призма Стекла: ВКЛ", true);
        dispBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                dispersionState = !dispersionState;
                styleToggle(dispBtn, dispersionState, "Призма Стекла: ВКЛ", "Призма Стекла: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.effectsLibrary.chromaticDispersion = dispersionState;
                    }
                });
            }
        });

        final Button shakeBtn = makeCompactButton("Тряска: ВКЛ", true);
        shakeBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                camShakeState = !camShakeState;
                styleToggle(shakeBtn, camShakeState, "Тряска: ВКЛ", "Тряска: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.effectsLibrary.cameraShakeEnabled = camShakeState;
                    }
                });
            }
        });

        Button[] optBtns = new Button[] { bloomBtn, flareBtn, dispBtn, shakeBtn };
        for (int i = 0; i < optBtns.length; i++) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            orow.addView(optBtns[i], lp);
        }
        ohsv.addView(orow);
        col.addView(ohsv);

        return col;
    }

    private View buildMapTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Игровая карта (мир 72м, здания с 3D-коллизией):"));
        HorizontalScrollView hsv = new HorizontalScrollView(ctx);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);

        final String[] mapLabels = new String[] {
            "Студия", "Дома (Деревня)", "Большой Город", "Рампы (Паркур)", "Кибер-Мегаполис"
        };

        for (int i = 0; i < mapLabels.length; i++) {
            final int mapIdx = i;
            Button mb = makeCompactButton(mapLabels[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(36)
            );
            lp.rightMargin = dp(6);
            mb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(mapButtons, mapIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.loadMap(mapIdx);
                        }
                    });
                }
            });
            mapButtons.add(mb);
            row.addView(mb, lp);
        }
        hsv.addView(row);
        col.addView(hsv);

        col.addView(makeSectionLabel("Движущийся фон и нагрузка (машины, поезда, дроны + Frustum Culling):"));
        HorizontalScrollView thsv = new HorizontalScrollView(ctx);
        thsv.setHorizontalScrollBarEnabled(false);
        LinearLayout trow = new LinearLayout(ctx);
        trow.setOrientation(LinearLayout.HORIZONTAL);

        final String[] trafficLabels = new String[] {
            "Выкл (0)", "Обычный (54)", "Плотный (140)", "Экстрим (280)"
        };

        for (int i = 0; i < trafficLabels.length; i++) {
            final int tIdx = i;
            Button tb = makeCompactButton(trafficLabels[i], i == 1);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(35)
            );
            lp.rightMargin = dp(6);
            tb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(trafficButtons, tIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.setTrafficLoadLevel(tIdx);
                        }
                    });
                }
            });
            trafficButtons.add(tb);
            trow.addView(tb, lp);
        }
        thsv.addView(trow);
        col.addView(thsv);

        return col;
    }

    private View buildPhysicsTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        LinearLayout row1 = new LinearLayout(ctx);
        row1.setOrientation(LinearLayout.HORIZONTAL);

        gravBtn = makeCompactButton("Гравитация: ВЫКЛ", false);
        gravBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                gravityState = !gravityState;
                styleToggle(gravBtn, gravityState, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.setGravitySimulation(gravityState);
                    }
                });
            }
        });

        waterBtn = makeCompactButton("Вода 3D: ВЫКЛ", false);
        waterBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                buoyancyState = !buoyancyState;
                styleToggle(waterBtn, buoyancyState, "Вода 3D: ВКЛ", "Вода 3D: ВЫКЛ");
                if (buoyancyState && !gravityState) {
                    gravityState = true;
                    styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        if (buoyancyState && !glView.engine.physics.gravityEnabled) {
                            glView.engine.setGravitySimulation(true);
                        }
                        glView.engine.physics.buoyancyEnabled = buoyancyState;
                        glView.engine.physics.wakeAll();
                    }
                });
            }
        });

        Button centerBtn = makeCompactButton("В центр", true);
        centerBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                triggerReturnHeroToCenter();
            }
        });

        LinearLayout.LayoutParams r1a = new LinearLayout.LayoutParams(0, dp(34), 1.15f);
        r1a.rightMargin = dp(5);
        LinearLayout.LayoutParams r1b = new LinearLayout.LayoutParams(0, dp(34), 1.05f);
        r1b.rightMargin = dp(5);
        LinearLayout.LayoutParams r1c = new LinearLayout.LayoutParams(0, dp(34), 0.85f);
        row1.addView(gravBtn, r1a);
        row1.addView(waterBtn, r1b);
        row1.addView(centerBtn, r1c);
        col.addView(row1);

        // v3.0 FluxPhys™ Lightweight Multi-Parameter Realism Physics Row
        LinearLayout v3PhysBox = new LinearLayout(ctx);
        v3PhysBox.setOrientation(LinearLayout.VERTICAL);
        v3PhysBox.addView(makeSectionLabel("v3.0 — FluxPhys™ (Аэродинамика, Ветер, Магнус, Гироскоп):"));
        HorizontalScrollView fhsv = new HorizontalScrollView(ctx);
        fhsv.setHorizontalScrollBarEnabled(false);
        LinearLayout frow = new LinearLayout(ctx);
        frow.setOrientation(LinearLayout.HORIZONTAL);

        final Button fluxToggleBtn = makeCompactButton("FluxPhys™: ВКЛ", true);
        fluxToggleBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                fluxState = !fluxState;
                styleToggle(fluxToggleBtn, fluxState, "FluxPhys™: ВКЛ", "FluxPhys™: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.physics.fluxPhysEnabled = fluxState;
                    }
                });
            }
        });

        windBtn = makeCompactButton("Ветер 8м/с: ВЫКЛ", false);
        windBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                windState = !windState;
                styleToggle(windBtn, windState, "Ветер 8м/с: ВКЛ", "Ветер 8м/с: ВЫКЛ");
                if (windState && !gravityState) {
                    gravityState = true;
                    styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        if (windState && !glView.engine.physics.gravityEnabled) {
                            glView.engine.setGravitySimulation(true);
                        }
                        glView.engine.physics.windEnabled = windState;
                        glView.engine.physics.windSpeedMps = 8.5f;
                        glView.engine.physics.wakeAll();
                    }
                });
            }
        });

        Button[] fbArr = new Button[] { fluxToggleBtn, windBtn };
        for (int i = 0; i < fbArr.length; i++) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            frow.addView(fbArr[i], lp);
        }
        fhsv.addView(frow);
        v3PhysBox.addView(fhsv);
        v3OnlySections.add(v3PhysBox);
        col.addView(v3PhysBox);

        weightLabel = makeSectionLabel("Вес объекта: 2.5 кг (Плавает на воде)");
        col.addView(weightLabel);

        HorizontalScrollView wHsv = new HorizontalScrollView(ctx);
        wHsv.setHorizontalScrollBarEnabled(false);
        LinearLayout wRow = new LinearLayout(ctx);
        wRow.setOrientation(LinearLayout.HORIZONTAL);

        final String[] wNames = new String[] {
            "0.5кг (Плавает)", "2.5кг (Дерево)", "12кг (Тонет!)", "25кг (На дно!)"
        };
        final float[] wKg = new float[] { 0.5f, 2.5f, 12.0f, 25.0f };

        for (int i = 0; i < wNames.length; i++) {
            final int wIdx = i;
            Button wb = makeCompactButton(wNames[i], i == 1);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(32)
            );
            lp.rightMargin = dp(5);
            wb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(weightPresetButtons, wIdx);
                    applyWeightFromUi(wKg[wIdx], true);
                }
            });
            weightPresetButtons.add(wb);
            wRow.addView(wb, lp);
        }
        wHsv.addView(wRow);
        col.addView(wHsv);

        weightSeek = new SeekBar(ctx);
        weightSeek.setMax(298);
        weightSeek.setProgress(23);
        weightSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) {
                float kg = 0.2f + progress * 0.1f;
                updateWeightLabelText(kg);
                if (!fromUser) return;
                applyWeightFromUi(kg, false);
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(weightSeek);

        HorizontalScrollView hsv2 = new HorizontalScrollView(ctx);
        hsv2.setHorizontalScrollBarEnabled(false);
        LinearLayout row2 = new LinearLayout(ctx);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        row2.setPadding(0, dp(4), 0, 0);

        Button spawn5Btn = makeCompactButton("+5 тел", true);
        spawn5Btn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                gravityState = true;
                styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.spawnPhysicsBodies(5);
                    }
                });
            }
        });

        Button spawn15Btn = makeCompactButton("+15 тел", true);
        spawn15Btn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                gravityState = true;
                styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.spawnPhysicsBodies(15);
                    }
                });
            }
        });

        Button blastBtn = makeCompactButton("💥 Взрыв!", true);
        blastBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                if (!gravityState) {
                    gravityState = true;
                    if (gravBtn != null) styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.triggerRealisticExplosion(selectedExpType);
                    }
                });
            }
        });

        final Button springBtn = makeCompactButton("Пружина: ВЫКЛ", false);
        springBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                springState = !springState;
                styleToggle(springBtn, springState, "Пружина: ВКЛ", "Пружина: ВЫКЛ");
                if (springState && !gravityState) {
                    gravityState = true;
                    styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                }
                glView.queueEvent(new Runnable() {
                    public void run() {
                        if (springState) glView.engine.setGravitySimulation(true);
                        glView.engine.heroSpringJoint.enabled = springState;
                        glView.engine.physics.wakeAll();
                    }
                });
            }
        });

        final Button vortexBtn = makeCompactButton("Вихрь: ВЫКЛ", false);
        vortexBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                vortexState = !vortexState;
                styleToggle(vortexBtn, vortexState, "Вихрь: ВКЛ", "Вихрь: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.vortexField.enabled = vortexState;
                        glView.engine.physics.wakeAll();
                    }
                });
            }
        });

        Button clearBtn = makeCompactButton("Очистить", false);
        clearBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.clearSpawnedBodies();
                    }
                });
            }
        });

        Button[] phyBtns = new Button[] { spawn5Btn, spawn15Btn, blastBtn, springBtn, vortexBtn, clearBtn };
        for (int i = 0; i < phyBtns.length; i++) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            row2.addView(phyBtns[i], lp);
        }
        hsv2.addView(row2);
        col.addView(hsv2);

        return col;
    }

    private View buildGraphicsTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        // v3.0 Astra DLSS 1.5 ⚡ / DLSS 2.0 💎 + ChronoFrame™ + EchoWave™ 3D Sound
        LinearLayout v3DlssBox = new LinearLayout(ctx);
        v3DlssBox.setOrientation(LinearLayout.VERTICAL);

        v3DlssBox.addView(makeSectionLabel("Версия Astra DLSS (1.5 = Сильная оптимизация | 2.0 = Ультра TAAU):"));
        LinearLayout genRow = new LinearLayout(ctx);
        genRow.setOrientation(LinearLayout.HORIZONTAL);
        genRow.setPadding(0, 0, 0, dp(4));

        Button gen15Btn = makeCompactButton("⚡ DLSS 1.5 (Макс. FPS + Чёткость)", true);
        gen15Btn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                applyDlssGenerationFromUi(AstraSRTech.GEN_DLSS_1_5);
            }
        });
        Button gen20Btn = makeCompactButton("💎 DLSS 2.0 (Ультра TAAU)", false);
        gen20Btn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                applyDlssGenerationFromUi(AstraSRTech.GEN_DLSS_2_0);
            }
        });
        dlssGenButtons.add(gen15Btn);
        dlssGenButtons.add(gen20Btn);
        LinearLayout.LayoutParams g1Lp = new LinearLayout.LayoutParams(0, dp(34), 1.15f);
        g1Lp.rightMargin = dp(5);
        LinearLayout.LayoutParams g2Lp = new LinearLayout.LayoutParams(0, dp(34), 0.85f);
        genRow.addView(gen15Btn, g1Lp);
        genRow.addView(gen20Btn, g2Lp);
        v3DlssBox.addView(genRow);

        dlssTitleLabel = makeSectionLabel("Режимы Astra DLSS 1.5 ⚡ (Хорошая графика + Очень сильная оптимизация):");
        v3DlssBox.addView(dlssTitleLabel);
        HorizontalScrollView srhsv = new HorizontalScrollView(ctx);
        srhsv.setHorizontalScrollBarEnabled(false);
        LinearLayout srrow = new LinearLayout(ctx);
        srrow.setOrientation(LinearLayout.HORIZONTAL);
        final String[] srLabels = AstraSRTech.MODE_NAMES_1_5;
        for (int i = 0; i < srLabels.length; i++) {
            final int srIdx = i;
            Button sb = makeCompactButton(srLabels[i], i == 2);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            sb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(srButtons, srIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.astraSRTech.setMode(srIdx);
                        }
                    });
                }
            });
            srButtons.add(sb);
            srrow.addView(sb, lp);
        }
        srhsv.addView(srrow);
        v3DlssBox.addView(srhsv);

        v3DlssBox.addView(makeSectionLabel("ChronoFrame: интерполяция пока только в Web; EchoWave™ 3D Звук:"));
        HorizontalScrollView fghsv = new HorizontalScrollView(ctx);
        fghsv.setHorizontalScrollBarEnabled(false);
        LinearLayout fgrow = new LinearLayout(ctx);
        fgrow.setOrientation(LinearLayout.HORIZONTAL);

        final String[] fgLabels = new String[] { "Кадры 1×", "2× — только Web", "3× — только Web" };
        for (int i = 0; i < fgLabels.length; i++) {
            final int fgIdx = i;
            Button fb = makeCompactButton(fgLabels[i], i == 0);
            if (i > 0) fb.setEnabled(false);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
            );
            lp.rightMargin = dp(6);
            fb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(fgButtons, fgIdx);
                    glView.queueEvent(new Runnable() {
                        public void run() {
                            glView.engine.chronoFrameTech.setMultiplier(fgIdx + 1);
                        }
                    });
                }
            });
            fgButtons.add(fb);
            fgrow.addView(fb, lp);
        }

        audioBtn = makeCompactButton("3D Звук: ВКЛ", true);
        audioBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                audioState = !audioState;
                styleToggle(audioBtn, audioState, "3D Звук: ВКЛ", "3D Звук: ВЫКЛ");
                glView.engine.audioEngine.setSpatialAudioEnabled(audioState);
                if (audioState) {
                    glView.engine.audioEngine.start();
                    glView.engine.audioEngine.triggerImpact3D(0f, 0.5f, 0f, 8.0f, 0, false);
                }
            }
        });
        LinearLayout.LayoutParams audLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
        );
        audLp.rightMargin = dp(6);
        fgrow.addView(audioBtn, audLp);

        Button testSoundBtn = makeCompactButton("🔊 Тест 3D", false);
        testSoundBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                glView.engine.audioEngine.start();
                glView.engine.audioEngine.setSpatialAudioEnabled(true);
                audioState = true;
                styleToggle(audioBtn, true, "3D Звук: ВКЛ", "3D Звук: ВЫКЛ");
                glView.engine.audioEngine.triggerImpact3D(1.5f, 0.5f, 0f, 14.0f, 1, false);
            }
        });
        fgrow.addView(testSoundBtn, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)));

        fghsv.addView(fgrow);
        v3DlssBox.addView(fghsv);
        v3OnlySections.add(v3DlssBox);
        col.addView(v3DlssBox);

        col.addView(makeSectionLabel("Пресеты графики (Адаптация Телефон / ПК):"));
        LinearLayout presetRow = new LinearLayout(ctx);
        presetRow.setOrientation(LinearLayout.HORIZONTAL);
        String[] pLabels = new String[] { "Эко", "Средние", "Высокие", "Ультра" };
        for (int i = 0; i < pLabels.length; i++) {
            final int pIdx = i;
            Button pb = makeCompactButton(pLabels[i], i == 2);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(33), 1.0f);
            if (i > 0) lp.leftMargin = dp(5);
            pb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    applyPresetFromUi(pIdx);
                }
            });
            presetButtons.add(pb);
            presetRow.addView(pb, lp);
        }
        col.addView(presetRow);

        col.addView(makeSectionLabel("Технологии рендера и оптимизации:"));
        HorizontalScrollView techScroll = new HorizontalScrollView(ctx);
        techScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout techRow = new LinearLayout(ctx);
        techRow.setOrientation(LinearLayout.HORIZONTAL);

        btnLiteRay = makeCompactButton("LiteRay™ Лучи: ВКЛ", true);
        btnLiteRay.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                liteRayState = !liteRayState;
                styleToggle(btnLiteRay, liteRayState, "LiteRay™ Лучи: ВКЛ", "LiteRay™ Лучи: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.liteRayTech.setEnabled(liteRayState);
                    }
                });
            }
        });

        btnHyperOpt = makeCompactButton("HyperOpt™ 3.0: ВКЛ", true);
        btnHyperOpt.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                hyperOptState = !hyperOptState;
                styleToggle(btnHyperOpt, hyperOptState, "HyperOpt™ 3.0: ВКЛ", "HyperOpt™ 3.0: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.hyperOptTech.setEnabled(hyperOptState);
                    }
                });
            }
        });

        btnNanoGI = makeCompactButton("NanoGI™ Свет: ВКЛ", true);
        btnNanoGI.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                nanoGIState = !nanoGIState;
                styleToggle(btnNanoGI, nanoGIState, "NanoGI™ Свет: ВКЛ", "NanoGI™ Свет: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.nanoGITech.setEnabled(nanoGIState);
                    }
                });
            }
        });

        btnMicroShadow = makeCompactButton("Тени: ВКЛ", true);
        btnMicroShadow.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                microShadowState = !microShadowState;
                styleToggle(btnMicroShadow, microShadowState, "Тени: ВКЛ", "Тени: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.microShadowTech.setEnabled(microShadowState);
                    }
                });
            }
        });

        btnWireframe = makeCompactButton("Сетка: ВЫКЛ", false);
        btnWireframe.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                wireframeState = !wireframeState;
                styleToggle(btnWireframe, wireframeState, "Сетка: ВКЛ", "Сетка: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.renderer.wireframeOverlay = wireframeState;
                    }
                });
            }
        });

        Button[] techs = new Button[] { btnLiteRay, btnHyperOpt, btnNanoGI, btnMicroShadow, btnWireframe };
        for (int i = 0; i < techs.length; i++) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34)
            );
            lp.rightMargin = dp(6);
            techRow.addView(techs[i], lp);
        }
        techScroll.addView(techRow);
        col.addView(techScroll);

        scaleResolutionLabel = makeSectionLabel("Макс. масштаб рендера: 100%");
        col.addView(scaleResolutionLabel);
        scaleResolutionSeek = new SeekBar(ctx);
        scaleResolutionSeek.setMax(50);
        scaleResolutionSeek.setProgress(50);
        scaleResolutionSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, final int progress, boolean fromUser) {
                final int pct = 50 + progress;
                scaleResolutionLabel.setText("Макс. масштаб рендера: " + pct + "%");
                if (!fromUser) return;
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.hyperOptTech.setManualMaxScale(pct / 100.0f);
                    }
                });
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(scaleResolutionSeek);

        col.addView(makeSectionLabel("Угол Солнца:"));
        SeekBar sunSeek = new SeekBar(ctx);
        sunSeek.setMax(360);
        sunSeek.setProgress(42);
        sunSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar seekBar, final int progress, boolean fromUser) {
                if (!fromUser) return;
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.scene.sunAzimuthDeg = (float) progress;
                        glView.engine.scene.updateSunVector();
                    }
                });
            }
            public void onStartTrackingTouch(SeekBar seekBar) {}
            public void onStopTrackingTouch(SeekBar seekBar) {}
        });
        col.addView(sunSeek);

        return col;
    }

    private void triggerReturnHeroToCenter() {
        glView.queueEvent(new Runnable() {
            public void run() {
                glView.engine.resetHeroToCenter();
            }
        });
    }

    private void applyWeightFromUi(final float kg, boolean updateSlider) {
        if (updateSlider && weightSeek != null) {
            weightSeek.setProgress(Math.max(0, Math.min(298, Math.round((kg - 0.2f) * 10f))));
        }
        updateWeightLabelText(kg);
        glView.queueEvent(new Runnable() {
            public void run() {
                glView.engine.setHeroWeightKg(kg);
            }
        });
    }

    private void updateWeightLabelText(float kg) {
        if (weightLabel == null) return;
        String state = (kg > RigidBody.NEUTRAL_WATER_MASS_KG) ? "ТОНЕТ в воде!" : "ПЛАВАЕТ на воде";
        weightLabel.setText(String.format(Locale.US, "Вес объекта: %.1f кг (%s)", kg, state));
    }

    private void applyPresetFromUi(final int preset) {
        highlightGroupButton(presetButtons, preset);
        if (preset == AstraEngine.PRESET_LOW) {
            liteRayState = false; hyperOptState = true; nanoGIState = false; microShadowState = false;
            scaleResolutionSeek.setProgress(12);
            highlightGroupButton(srButtons, 4);
        } else if (preset == AstraEngine.PRESET_MEDIUM) {
            liteRayState = true; hyperOptState = true; nanoGIState = true; microShadowState = false;
            scaleResolutionSeek.setProgress(26);
            highlightGroupButton(srButtons, 3);
        } else if (preset == AstraEngine.PRESET_HIGH) {
            liteRayState = true; hyperOptState = true; nanoGIState = true; microShadowState = true;
            scaleResolutionSeek.setProgress(38);
            highlightGroupButton(srButtons, 2);
        } else {
            liteRayState = true; hyperOptState = false; nanoGIState = true; microShadowState = true;
            scaleResolutionSeek.setProgress(50);
            highlightGroupButton(srButtons, 0);
        }
        styleToggle(btnLiteRay, liteRayState, "LiteRay™ Лучи: ВКЛ", "LiteRay™ Лучи: ВЫКЛ");
        styleToggle(btnHyperOpt, hyperOptState, "HyperOpt™ 3.0: ВКЛ", "HyperOpt™ 3.0: ВЫКЛ");
        styleToggle(btnNanoGI, nanoGIState, "NanoGI™ Свет: ВКЛ", "NanoGI™ Свет: ВЫКЛ");
        styleToggle(btnMicroShadow, microShadowState, "Тени: ВКЛ", "Тени: ВЫКЛ");

        glView.queueEvent(new Runnable() {
            public void run() {
                glView.engine.applyGraphicsPreset(preset);
            }
        });
    }

    private Material createPresetMaterialByIndex(int idx) {
        return Material.createByPresetIndex(idx);
    }

    private void showProfilerSnapshot() {
        EngineProfiler.Snapshot p = glView.engine.profiler.snapshot();
        String cpu=p.threadCpuMs>=0 ? String.format(Locale.US,"%.2f мс",p.threadCpuMs) : "н/д";
        String wall=p.workWallMs>=0 ? String.format(Locale.US,"%.2f мс",p.workWallMs) : "н/д";
        String physics=p.physicsWallMs>=0 ? String.format(Locale.US,"%.2f мс",p.physicsWallMs) : "н/д";
        String javaHeap=p.javaHeapUsedBytes>=0 ? String.format(Locale.US,"%.1f МиБ",p.javaHeapUsedBytes/1048576.0) : "н/д";
        String nativeHeap=p.nativeHeapAllocatedBytes>=0 ? String.format(Locale.US,"%.1f МиБ",p.nativeHeapAllocatedBytes/1048576.0) : "н/д";
        String pss=p.processPssBytes>=0 ? String.format(Locale.US,"%.1f МиБ",p.processPssBytes/1048576.0) : "н/д";
        String gpu=p.gpuRenderMs>=0 ? String.format(Locale.US,"%.2f мс",p.gpuRenderMs) : "н/д";
        String fps=p.hasFrameSamples ? String.format(Locale.US,"%.0f FPS (%.2f мс между кадрами)",p.fps,p.frameMs) : "н/д";
        String message=String.format(Locale.US,
            "Последний опубликованный кадр\nКадры: %s\nCPU GL-потока: %s\nВремя работы кадра (включая ожидание): %s\nФизика, прошедшее время: %s\nПамять процесса PSS: %s\nJava heap: %s\nNative heap: %s\nGPU рендер (асинхронно): %s\nDraw calls: %d  ·  Треугольники: %d\nPSS и heap не являются видеопамятью; показатели могут запаздывать.",
            fps,cpu,wall,physics,pss,javaHeap,nativeHeap,gpu,p.drawCalls,p.activeTriangles);
        final String json=ProfilerReport.toJson(p);
        new AlertDialog.Builder(getContext()).setTitle("Профайлер").setMessage(message)
            .setNeutralButton("Копировать JSON",new DialogInterface.OnClickListener(){public void onClick(DialogInterface dialog,int which){
                try {
                    ClipboardManager clipboard=(ClipboardManager)getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                    if(clipboard==null)throw new IllegalStateException("Clipboard unavailable");
                    clipboard.setPrimaryClip(ClipData.newPlainText("AstraForge profiler",json));
                    Toast.makeText(getContext(),"Снимок профайлера скопирован",Toast.LENGTH_SHORT).show();
                } catch(RuntimeException ex) {Toast.makeText(getContext(),"Не удалось скопировать снимок",Toast.LENGTH_SHORT).show();}
            }})
            .setPositiveButton("Закрыть",null).show();
    }

    private void updateTelemetryHud() {
        EngineProfiler.Snapshot p=glView.engine.profiler.snapshot();
        float fps=p.fps;
        fpsBadgeText.setText(p.hasFrameSamples ? String.format(Locale.US, "%.0f FPS", fps) : "FPS н/д");
        if (!p.hasFrameSamples) fpsBadgeText.setTextColor(Color.rgb(203, 213, 225));
        else if (fps >= 50f) fpsBadgeText.setTextColor(Color.rgb(52, 211, 153));
        else if (fps >= 30f) fpsBadgeText.setTextColor(Color.rgb(251, 191, 36));
        else fpsBadgeText.setTextColor(Color.rgb(248, 113, 113));
        telemetryDetailsText.setText(String.format(Locale.US,"CPU %s | физика %s | нажмите FPS",
            p.threadCpuMs >= 0 ? String.format(Locale.US,"%.2f мс",p.threadCpuMs) : "н/д",
            p.physicsWallMs >= 0 ? String.format(Locale.US,"%.2f мс",p.physicsWallMs) : "н/д"));
    }

    private void selectTab(int index) {
        highlightGroupButton(tabButtons, index);
        for (int i = 0; i < tabPanels.size(); i++) {
            tabPanels.get(i).setVisibility(i == index ? View.VISIBLE : View.GONE);
        }
    }

    private void highlightGroupButton(List<Button> group, int activeIdx) {
        for (int i = 0; i < group.size(); i++) {
            applyButtonAppearance(group.get(i), i == activeIdx);
        }
    }

    private void styleToggle(Button btn, boolean active, String onText, String offText) {
        btn.setText(active ? onText : offText);
        applyButtonAppearance(btn, active);
    }

    private Button makeCompactButton(String text, boolean active) {
        Button b = new Button(getContext());
        b.setAllCaps(false);
        b.setSingleLine(true);
        b.setMaxLines(1);
        b.setEllipsize(TextUtils.TruncateAt.END);
        b.setIncludeFontPadding(false);
        b.setGravity(Gravity.CENTER);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        b.setText(text);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.4f);
        b.setPadding(dp(8), dp(2), dp(8), dp(2));
        applyButtonAppearance(b, active);
        return b;
    }

    private void applyButtonAppearance(Button b, boolean active) {
        if (active) {
            b.setTextColor(Color.rgb(240, 249, 255));
            b.setBackground(makeRoundedBg(Color.rgb(14, 116, 144), Color.rgb(56, 189, 248), dp(9)));
        } else {
            b.setTextColor(Color.rgb(203, 213, 225));
            b.setBackground(makeRoundedBg(Color.argb(190, 30, 41, 59), Color.argb(110, 71, 85, 105), dp(9)));
        }
    }

    private TextView makeSectionLabel(String text) {
        TextView tv = new TextView(getContext());
        tv.setText(text);
        tv.setSingleLine(true);
        tv.setMaxLines(1);
        tv.setEllipsize(TextUtils.TruncateAt.END);
        tv.setTextColor(Color.rgb(148, 163, 184));
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.0f);
        tv.setPadding(dp(2), dp(4), dp(2), dp(3));
        return tv;
    }

    private GradientDrawable makeRoundedBg(int fillColor, int strokeColor, int radiusPx) {
        GradientDrawable gd = new GradientDrawable();
        gd.setShape(GradientDrawable.RECTANGLE);
        gd.setCornerRadius((float) radiusPx);
        gd.setColor(fillColor);
        gd.setStroke(Math.max(1, dp(1)), strokeColor);
        return gd;
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        ));
    }
}
