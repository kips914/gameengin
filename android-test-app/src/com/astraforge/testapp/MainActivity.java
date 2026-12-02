package com.astraforge.testapp;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.graphics.Material;
import com.astraforge.engine.graphics.MeshFactory;
import com.astraforge.engine.math.Vec3;
import com.astraforge.engine.tools.TouchOrbitController;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Interactive Mobile Showcase & Testbench Activity for AstraForge 3D Engine.
 * Provides live FPS/CPU/GPU telemetry, rotatable 3D shape selector (Cube, Sphere, Cylinder, Torus,
 * Capsule, Cone), PBR & Ray-Traced material selector (Mirror, Gold, Glass, Marble, etc.),
 * Graphics & Custom Tech controls (LiteRay™, HyperOpt™, NanoGI™, MicroShadow™), and 3D Physics tools.
 */
public final class MainActivity extends Activity {
    private AstraGLView glView;
    private TextView fpsBadgeText;
    private TextView telemetryDetailsText;
    private LinearLayout bottomDock;
    private Button toggleUiBtn;

    private final List<Button> tabButtons = new ArrayList<Button>();
    private final List<View> tabPanels = new ArrayList<View>();

    private final List<Button> shapeButtons = new ArrayList<Button>();
    private final List<Button> materialButtons = new ArrayList<Button>();
    private final List<Button> presetButtons = new ArrayList<Button>();

    private SeekBar roughnessSeek;
    private SeekBar metallicSeek;
    private SeekBar scaleResolutionSeek;
    private TextView scaleResolutionLabel;

    private Button btnLiteRay;
    private Button btnHyperOpt;
    private Button btnNanoGI;
    private Button btnMicroShadow;
    private Button btnWireframe;

    private boolean uiVisible = true;
    private boolean autoRotateState = false;
    private boolean gravityState = false;
    private boolean springState = false;
    private boolean buoyancyState = false;
    private boolean vortexState = false;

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
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(10, 14, 24));

        // 1. Hardware OpenGL ES 3.0 3D Engine View
        glView = new AstraGLView(this);
        root.addView(glView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // 2. Top Live FPS & Engine Telemetry Bar
        LinearLayout topHud = buildTopTelemetryBar();
        FrameLayout.LayoutParams topLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.TOP
        );
        topLp.setMargins(dp(10), dp(10), dp(10), 0);
        root.addView(topHud, topLp);

        // 3. Bottom Tabbed Interactive Control Dock
        bottomDock = buildBottomControlDock();
        FrameLayout.LayoutParams botLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        );
        botLp.setMargins(dp(8), 0, dp(8), dp(8));
        root.addView(bottomDock, botLp);

        setContentView(root);
        selectTab(0);
        highlightGroupButton(shapeButtons, 0);
        highlightGroupButton(materialButtons, 0);
        highlightGroupButton(presetButtons, 2);
    }

    private LinearLayout buildTopTelemetryBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(10), dp(7), dp(10), dp(7));
        bar.setBackground(makeRoundedBg(Color.argb(205, 13, 19, 33), Color.argb(120, 56, 189, 248), dp(14)));

        // FPS Pill
        fpsBadgeText = new TextView(this);
        fpsBadgeText.setText("60 FPS");
        fpsBadgeText.setTextColor(Color.rgb(52, 211, 153));
        fpsBadgeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        fpsBadgeText.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        fpsBadgeText.setPadding(dp(8), dp(4), dp(8), dp(4));
        fpsBadgeText.setBackground(makeRoundedBg(Color.argb(180, 6, 46, 38), Color.argb(140, 52, 211, 153), dp(9)));
        bar.addView(fpsBadgeText);

        // Engine Metrics Summary
        telemetryDetailsText = new TextView(this);
        telemetryDetailsText.setText("16.6 мс | LiteRay ВКЛ | HyperOpt -39% GPU");
        telemetryDetailsText.setTextColor(Color.rgb(203, 213, 225));
        telemetryDetailsText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        telemetryDetailsText.setPadding(dp(10), 0, dp(8), 0);
        LinearLayout.LayoutParams midLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.0f);
        bar.addView(telemetryDetailsText, midLp);

        // Collapse / Show UI button
        toggleUiBtn = makeCompactButton("Скрыть UI", false);
        toggleUiBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                uiVisible = !uiVisible;
                bottomDock.setVisibility(uiVisible ? View.VISIBLE : View.GONE);
                toggleUiBtn.setText(uiVisible ? "Скрыть UI" : "Меню");
            }
        });
        bar.addView(toggleUiBtn);

        return bar;
    }

    private LinearLayout buildBottomControlDock() {
        LinearLayout dock = new LinearLayout(this);
        dock.setOrientation(LinearLayout.VERTICAL);
        dock.setPadding(dp(10), dp(8), dp(10), dp(10));
        dock.setBackground(makeRoundedBg(Color.argb(222, 13, 19, 34), Color.argb(115, 71, 85, 105), dp(18)));

        // Subtle gesture hint
        TextView hint = new TextView(this);
        hint.setText("Жесты: 1 палец — крутить 3D объект • 2 пальца — зум • 2x тап — импульс");
        hint.setTextColor(Color.rgb(148, 163, 184));
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(0, 0, 0, dp(6));
        dock.addView(hint);

        // Tab Header Row
        LinearLayout tabRow = new LinearLayout(this);
        tabRow.setOrientation(LinearLayout.HORIZONTAL);
        String[] titles = new String[] { "Объект", "Материал", "Графика", "Физика" };
        for (int i = 0; i < titles.length; i++) {
            final int tabIdx = i;
            Button tb = makeCompactButton(titles[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(34), 1.0f);
            if (i > 0) lp.leftMargin = dp(5);
            tb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    selectTab(tabIdx);
                }
            });
            tabButtons.add(tb);
            tabRow.addView(tb, lp);
        }
        dock.addView(tabRow);

        // Scrollable Content Area (capped height so 3D viewport stays huge!)
        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(168)
        );
        scrollLp.topMargin = dp(8);

        FrameLayout panelHost = new FrameLayout(this);
        View pObj = buildObjectTab();
        View pMat = buildMaterialTab();
        View pGfx = buildGraphicsTab();
        View pPhy = buildPhysicsTab();

        tabPanels.add(pObj);
        tabPanels.add(pMat);
        tabPanels.add(pGfx);
        tabPanels.add(pPhy);

        for (int i = 0; i < tabPanels.size(); i++) {
            panelHost.addView(tabPanels.get(i));
        }

        scroll.addView(panelHost);
        dock.addView(scroll, scrollLp);
        return dock;
    }

    private View buildObjectTab() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Выберите 3D фигуру (вращайте пальцем):"));

        HorizontalScrollView hsv = new HorizontalScrollView(this);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);

        final String[] names = new String[] { "Куб (Квадрат)", "Шар", "Цилиндр", "Тор", "Капсула", "Конус" };
        final int[] meshTypes = new int[] {
            MeshFactory.MESH_CUBE,
            MeshFactory.MESH_SPHERE,
            MeshFactory.MESH_CYLINDER,
            MeshFactory.MESH_TORUS,
            MeshFactory.MESH_CAPSULE,
            MeshFactory.MESH_CONE
        };

        for (int i = 0; i < names.length; i++) {
            final int idx = i;
            Button b = makeCompactButton(names[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(36)
            );
            lp.rightMargin = dp(6);
            b.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(shapeButtons, idx);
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

        // Rotation & Camera Controls Row
        LinearLayout ctrlRow = new LinearLayout(this);
        ctrlRow.setOrientation(LinearLayout.HORIZONTAL);
        ctrlRow.setPadding(0, dp(8), 0, dp(6));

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

        Button resetBtn = makeCompactButton("Сброс", false);
        resetBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.touchController.resetObjectRotation(glView.engine.heroEntity);
                        glView.engine.camera.yawRad = 0.48f;
                        glView.engine.camera.pitchRad = 0.34f;
                        glView.engine.camera.distance = 3.85f;
                    }
                });
            }
        });

        LinearLayout.LayoutParams w1 = new LinearLayout.LayoutParams(0, dp(34), 1.15f);
        w1.rightMargin = dp(5);
        LinearLayout.LayoutParams w2 = new LinearLayout.LayoutParams(0, dp(34), 1.1f);
        w2.rightMargin = dp(5);
        LinearLayout.LayoutParams w3 = new LinearLayout.LayoutParams(0, dp(34), 0.75f);

        ctrlRow.addView(autoRotBtn, w1);
        ctrlRow.addView(touchModeBtn, w2);
        ctrlRow.addView(resetBtn, w3);
        col.addView(ctrlRow);

        // Object Scale Slider
        col.addView(makeSectionLabel("Масштаб выбранного объекта:"));
        SeekBar sizeSeek = new SeekBar(this);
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

    private View buildMaterialTab() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("PBR и LiteRay™ Материалы (Зеркало, Стекло и др.):"));

        HorizontalScrollView hsv = new HorizontalScrollView(this);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);

        final String[] matNames = new String[] {
            "Зеркало", "Золото", "Стекло", "Рубин-Хром", "Мрамор", "Керамика", "Неон", "Голограмма"
        };

        for (int i = 0; i < matNames.length; i++) {
            final int idx = i;
            Button b = makeCompactButton(matNames[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(36)
            );
            lp.rightMargin = dp(6);
            b.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    highlightGroupButton(materialButtons, idx);
                    final Material chosen = createPresetMaterialByIndex(idx);
                    if (roughnessSeek != null) roughnessSeek.setProgress(Math.round(chosen.roughness * 100f));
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

        // Roughness & Metallic fine-tuning sliders
        col.addView(makeSectionLabel("Шероховатость поверхности (Roughness):"));
        roughnessSeek = new SeekBar(this);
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

        col.addView(makeSectionLabel("Металличность (Metallic — отражающая способность):"));
        metallicSeek = new SeekBar(this);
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

    private View buildGraphicsTab() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Пресеты качества графики:"));
        LinearLayout presetRow = new LinearLayout(this);
        presetRow.setOrientation(LinearLayout.HORIZONTAL);
        String[] pLabels = new String[] { "Эко", "Средние", "Высокие", "Ультра" };
        for (int i = 0; i < pLabels.length; i++) {
            final int pIdx = i;
            Button pb = makeCompactButton(pLabels[i], i == 2);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(34), 1.0f);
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

        col.addView(makeSectionLabel("Кастомные технологии движка:"));
        HorizontalScrollView techScroll = new HorizontalScrollView(this);
        techScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout techRow = new LinearLayout(this);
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

        btnHyperOpt = makeCompactButton("HyperOpt™ Оптим: ВКЛ", true);
        btnHyperOpt.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                hyperOptState = !hyperOptState;
                styleToggle(btnHyperOpt, hyperOptState, "HyperOpt™ Оптим: ВКЛ", "HyperOpt™ Оптим: ВЫКЛ");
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
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(35)
            );
            lp.rightMargin = dp(6);
            techRow.addView(techs[i], lp);
        }
        techScroll.addView(techRow);
        col.addView(techScroll);

        // Resolution Scale & Sun Azimuth Sliders
        scaleResolutionLabel = makeSectionLabel("Макс. масштаб рендера: 100%");
        col.addView(scaleResolutionLabel);
        scaleResolutionSeek = new SeekBar(this);
        scaleResolutionSeek.setMax(50);
        scaleResolutionSeek.setProgress(50); // 50%..100%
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

        col.addView(makeSectionLabel("Угол Солнца (Освещение и Тени):"));
        SeekBar sunSeek = new SeekBar(this);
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

    private View buildPhysicsTab() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Физический движок AstraPhysics 3D (тела, пружины, вода, поля):"));

        LinearLayout row1 = new LinearLayout(this);
        row1.setOrientation(LinearLayout.HORIZONTAL);

        final Button gravBtn = makeCompactButton("Гравитация: ВЫКЛ", false);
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

        Button spawnBtn = makeCompactButton("+ Спавн тел", true);
        spawnBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                gravityState = true;
                styleToggle(gravBtn, true, "Гравитация: ВКЛ", "Гравитация: ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.spawnPhysicsBodies(2);
                    }
                });
            }
        });

        Button blastBtn = makeCompactButton("Взрыв!", false);
        blastBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.physics.triggerExplosionImpulse(new Vec3(0f, -0.9f, 0f), 9.5f, 5.5f);
                    }
                });
            }
        });

        LinearLayout.LayoutParams r1a = new LinearLayout.LayoutParams(0, dp(36), 1.25f);
        r1a.rightMargin = dp(5);
        LinearLayout.LayoutParams r1b = new LinearLayout.LayoutParams(0, dp(36), 1.0f);
        r1b.rightMargin = dp(5);
        LinearLayout.LayoutParams r1c = new LinearLayout.LayoutParams(0, dp(36), 0.75f);
        row1.addView(gravBtn, r1a);
        row1.addView(spawnBtn, r1b);
        row1.addView(blastBtn, r1c);
        col.addView(row1);

        // Second row: Spring suspension, Archimedes Water Buoyancy, Vortex Force Field, Clear
        HorizontalScrollView hsv2 = new HorizontalScrollView(this);
        hsv2.setHorizontalScrollBarEnabled(false);
        LinearLayout row2 = new LinearLayout(this);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        row2.setPadding(0, dp(8), 0, 0);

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

        final Button waterBtn = makeCompactButton("Вода (Плавучесть): ВЫКЛ", false);
        waterBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                buoyancyState = !buoyancyState;
                styleToggle(waterBtn, buoyancyState, "Вода (Плавучесть): ВКЛ", "Вода (Плавучесть): ВЫКЛ");
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.physics.buoyancyEnabled = buoyancyState;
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

        Button clearBtn = makeCompactButton("Очистить тела", false);
        clearBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.clearSpawnedBodies();
                    }
                });
            }
        });

        Button[] phyBtns = new Button[] { springBtn, waterBtn, vortexBtn, clearBtn };
        for (int i = 0; i < phyBtns.length; i++) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(35)
            );
            lp.rightMargin = dp(6);
            row2.addView(phyBtns[i], lp);
        }
        hsv2.addView(row2);
        col.addView(hsv2);

        return col;
    }

    private void applyPresetFromUi(final int preset) {
        highlightGroupButton(presetButtons, preset);
        if (preset == AstraEngine.PRESET_LOW) {
            liteRayState = false; hyperOptState = true; nanoGIState = false; microShadowState = false;
            scaleResolutionSeek.setProgress(12);
        } else if (preset == AstraEngine.PRESET_MEDIUM) {
            liteRayState = true; hyperOptState = true; nanoGIState = true; microShadowState = false;
            scaleResolutionSeek.setProgress(26);
        } else if (preset == AstraEngine.PRESET_HIGH) {
            liteRayState = true; hyperOptState = true; nanoGIState = true; microShadowState = true;
            scaleResolutionSeek.setProgress(36);
        } else {
            liteRayState = true; hyperOptState = false; nanoGIState = true; microShadowState = true;
            scaleResolutionSeek.setProgress(50);
        }
        styleToggle(btnLiteRay, liteRayState, "LiteRay™ Лучи: ВКЛ", "LiteRay™ Лучи: ВЫКЛ");
        styleToggle(btnHyperOpt, hyperOptState, "HyperOpt™ Оптим: ВКЛ", "HyperOpt™ Оптим: ВЫКЛ");
        styleToggle(btnNanoGI, nanoGIState, "NanoGI™ Свет: ВКЛ", "NanoGI™ Свет: ВЫКЛ");
        styleToggle(btnMicroShadow, microShadowState, "Тени: ВКЛ", "Тени: ВЫКЛ");

        glView.queueEvent(new Runnable() {
            public void run() {
                glView.engine.applyGraphicsPreset(preset);
            }
        });
    }

    private Material createPresetMaterialByIndex(int idx) {
        switch (idx) {
            case 0: return Material.createMirror();
            case 1: return Material.createGold();
            case 2: return Material.createCrystalGlass();
            case 3: return Material.createRubyChrome();
            case 4: return Material.createMarble();
            case 5: return Material.createCeramic();
            case 6: return Material.createCyberNeon();
            default: return Material.createHologram();
        }
    }

    private void updateTelemetryHud() {
        if (glView == null) return;
        float fps = glView.engine.profiler.currentFps;
        float ms = glView.engine.profiler.avgFrameTimeMs;
        float physMs = glView.engine.profiler.physicsCpuMs;
        int tris = glView.engine.profiler.activeTriangles;
        float savedGpu = glView.engine.hyperOptTech.getSavedPixelPercent();
        int scalePct = Math.round(glView.engine.hyperOptTech.getEffectiveRenderScale() * 100f);

        fpsBadgeText.setText(String.format(Locale.US, "%.0f FPS", fps));
        if (fps >= 50f) {
            fpsBadgeText.setTextColor(Color.rgb(52, 211, 153));
        } else if (fps >= 30f) {
            fpsBadgeText.setTextColor(Color.rgb(251, 191, 36));
        } else {
            fpsBadgeText.setTextColor(Color.rgb(248, 113, 113));
        }

        String rayStatus = glView.engine.liteRayTech.isEnabled() ? "LiteRay ВКЛ" : "LiteRay ВЫКЛ";
        String optStatus = glView.engine.hyperOptTech.isEnabled()
            ? String.format(Locale.US, "HyperOpt -%.0f%% GPU (%d%%)", savedGpu, scalePct)
            : String.format(Locale.US, "Рендер %d%%", scalePct);

        telemetryDetailsText.setText(String.format(
            Locale.US,
            "%.1f мс | %s | %s | %.1fK треуг. | Физ %.2f мс",
            ms, rayStatus, optStatus, tris / 1000.0f, physMs
        ));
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
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        b.setPadding(dp(11), dp(2), dp(11), dp(2));
        applyButtonAppearance(b, active);
        return b;
    }

    private void applyButtonAppearance(Button b, boolean active) {
        if (active) {
            b.setTextColor(Color.rgb(240, 249, 255));
            b.setBackground(makeRoundedBg(Color.rgb(14, 116, 144), Color.rgb(56, 189, 248), dp(10)));
        } else {
            b.setTextColor(Color.rgb(203, 213, 225));
            b.setBackground(makeRoundedBg(Color.argb(190, 30, 41, 59), Color.argb(110, 71, 85, 105), dp(10)));
        }
    }

    private TextView makeSectionLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.rgb(148, 163, 184));
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        tv.setPadding(dp(2), dp(5), dp(2), dp(4));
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
    protected void onResume() {
        super.onResume();
        if (glView != null) glView.onResume();
        uiHandler.post(telemetryUpdater);
    }
    protected void onPause() {
        uiHandler.removeCallbacks(telemetryUpdater);
        if (glView != null) glView.onPause();
        super.onPause();
    }
}
