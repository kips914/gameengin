package com.astraforge.engine.sandbox;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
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
import com.astraforge.engine.physics.RigidBody;
import com.astraforge.engine.tools.TouchOrbitController;
import com.astraforge.engine.world.WorldMapManager;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Built-in Engine Test Sandbox UI & Viewport (part of com.astraforge.engine.sandbox).
 * Can be mounted with a single line in any Android Activity: setContentView(new AstraTestSandboxView(this));
 *
 * Includes:
 *  - Live FPS, Frame Time, Physics CPU ms, Active Bodies, and HyperOpt™ GPU Savings counter
 *  - Instant "В центр" button to return the object to the middle of the scene
 *  - Shape-accurate rotatable 3D objects (Cube, Sphere, Cylinder, Torus, Capsule, Cone)
 *  - PBR & LiteRay™ Materials (Mirror, Gold, Glass, Ruby, Marble, Ceramic, Neon, Hologram)
 *  - 5 3D Game Maps / Locations (Studio, Village Houses, City Downtown, Parkour Ramps, Cyber-City)
 *  - Physical Weight (kg) & Sinking/Floating in 3D Gerstner Water + High-Count Batched Physics Spawner
 */
public final class AstraTestSandboxView extends FrameLayout {
    public final AstraGLSurfaceView glView;
    private TextView fpsBadgeText;
    private TextView telemetryDetailsText;
    private LinearLayout bottomDock;
    private Button toggleUiBtn;

    private final List<Button> tabButtons = new ArrayList<Button>();
    private final List<View> tabPanels = new ArrayList<View>();

    private final List<Button> shapeButtons = new ArrayList<Button>();
    private final List<Button> materialButtons = new ArrayList<Button>();
    private final List<Button> mapButtons = new ArrayList<Button>();
    private final List<Button> presetButtons = new ArrayList<Button>();
    private final List<Button> weightPresetButtons = new ArrayList<Button>();

    private SeekBar roughnessSeek;
    private SeekBar metallicSeek;
    private SeekBar weightSeek;
    private TextView weightLabel;
    private SeekBar scaleResolutionSeek;
    private TextView scaleResolutionLabel;

    private Button gravBtn;
    private Button waterBtn;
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

    public AstraTestSandboxView(Context context) {
        super(context);
        setBackgroundColor(Color.rgb(10, 14, 24));

        // 1. Hardware OpenGL ES 3.0 3D Engine Surface
        glView = new AstraGLSurfaceView(context);
        addView(glView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // 2. Top Live FPS + Quick "В центр" + Hide UI Bar
        LinearLayout topHud = buildTopTelemetryBar(context);
        FrameLayout.LayoutParams topLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.TOP
        );
        topLp.setMargins(dp(8), dp(8), dp(8), 0);
        addView(topHud, topLp);

        // 3. Classic Sleek Bottom Tabbed Control Dock
        bottomDock = buildBottomControlDock(context);
        FrameLayout.LayoutParams botLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        );
        botLp.setMargins(dp(8), 0, dp(8), dp(8));
        addView(bottomDock, botLp);

        selectTab(0);
        highlightGroupButton(shapeButtons, 0);
        highlightGroupButton(materialButtons, 0);
        highlightGroupButton(mapButtons, 0);
        highlightGroupButton(presetButtons, 2);
        highlightGroupButton(weightPresetButtons, 1);
    }

    public void onResume() {
        glView.onResume();
        uiHandler.post(telemetryUpdater);
    }

    public void onPause() {
        uiHandler.removeCallbacks(telemetryUpdater);
        glView.onPause();
    }

    private LinearLayout buildTopTelemetryBar(Context ctx) {
        LinearLayout bar = new LinearLayout(ctx);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(8), dp(6), dp(8), dp(6));
        bar.setBackground(makeRoundedBg(Color.argb(212, 13, 19, 33), Color.argb(125, 56, 189, 248), dp(14)));

        fpsBadgeText = new TextView(ctx);
        fpsBadgeText.setText("60 FPS");
        fpsBadgeText.setTextColor(Color.rgb(52, 211, 153));
        fpsBadgeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        fpsBadgeText.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        fpsBadgeText.setPadding(dp(7), dp(4), dp(7), dp(4));
        fpsBadgeText.setBackground(makeRoundedBg(Color.argb(185, 6, 46, 38), Color.argb(140, 52, 211, 153), dp(8)));
        bar.addView(fpsBadgeText);

        telemetryDetailsText = new TextView(ctx);
        telemetryDetailsText.setText("16.6 мс | Студия | Вес: 2.5 кг");
        telemetryDetailsText.setTextColor(Color.rgb(203, 213, 225));
        telemetryDetailsText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        telemetryDetailsText.setPadding(dp(8), 0, dp(6), 0);
        LinearLayout.LayoutParams midLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.0f);
        bar.addView(telemetryDetailsText, midLp);

        // Always-available "В центр" button right in top bar!
        Button topCenterBtn = makeCompactButton("В центр", true);
        LinearLayout.LayoutParams centerLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, dp(32)
        );
        centerLp.rightMargin = dp(5);
        topCenterBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                triggerReturnHeroToCenter();
            }
        });
        bar.addView(topCenterBtn, centerLp);

        toggleUiBtn = makeCompactButton("Скрыть", false);
        LinearLayout.LayoutParams hideLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, dp(32)
        );
        toggleUiBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                uiVisible = !uiVisible;
                bottomDock.setVisibility(uiVisible ? View.VISIBLE : View.GONE);
                toggleUiBtn.setText(uiVisible ? "Скрыть" : "Меню");
            }
        });
        bar.addView(toggleUiBtn, hideLp);

        return bar;
    }

    private LinearLayout buildBottomControlDock(Context ctx) {
        LinearLayout dock = new LinearLayout(ctx);
        dock.setOrientation(LinearLayout.VERTICAL);
        dock.setPadding(dp(9), dp(7), dp(9), dp(9));
        dock.setBackground(makeRoundedBg(Color.argb(226, 13, 19, 34), Color.argb(120, 71, 85, 105), dp(18)));

        TextView hint = new TextView(ctx);
        hint.setText("1 палец: вращать • 2 пальца: зум • 2x тап: импульс • Кнопка «В центр» возвращает объект");
        hint.setTextColor(Color.rgb(148, 163, 184));
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(0, 0, 0, dp(5));
        dock.addView(hint);

        // 5 Classic Tabs: Объект | Материал | Карта | Физика | Графика
        LinearLayout tabRow = new LinearLayout(ctx);
        tabRow.setOrientation(LinearLayout.HORIZONTAL);
        String[] titles = new String[] { "Объект", "Материал", "Карта", "Физика", "Графика" };
        for (int i = 0; i < titles.length; i++) {
            final int tabIdx = i;
            Button tb = makeCompactButton(titles[i], i == 0);
            tb.setPadding(dp(4), dp(2), dp(4), dp(2));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(34), 1.0f);
            if (i > 0) lp.leftMargin = dp(4);
            tb.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    selectTab(tabIdx);
                }
            });
            tabButtons.add(tb);
            tabRow.addView(tb, lp);
        }
        dock.addView(tabRow);

        ScrollView scroll = new ScrollView(ctx);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(176)
        );
        scrollLp.topMargin = dp(7);

        FrameLayout panelHost = new FrameLayout(ctx);
        tabPanels.add(buildObjectTab(ctx));
        tabPanels.add(buildMaterialTab(ctx));
        tabPanels.add(buildMapTab(ctx));
        tabPanels.add(buildPhysicsTab(ctx));
        tabPanels.add(buildGraphicsTab(ctx));

        for (int i = 0; i < tabPanels.size(); i++) {
            panelHost.addView(tabPanels.get(i));
        }

        scroll.addView(panelHost);
        dock.addView(scroll, scrollLp);
        return dock;
    }

    private View buildObjectTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("3D Фигура (все фигуры имеют точную форму коллизии):"));

        HorizontalScrollView hsv = new HorizontalScrollView(ctx);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(ctx);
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

        LinearLayout ctrlRow = new LinearLayout(ctx);
        ctrlRow.setOrientation(LinearLayout.HORIZONTAL);
        ctrlRow.setPadding(0, dp(8), 0, dp(6));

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

        LinearLayout.LayoutParams w1 = new LinearLayout.LayoutParams(0, dp(34), 0.95f);
        w1.rightMargin = dp(5);
        LinearLayout.LayoutParams w2 = new LinearLayout.LayoutParams(0, dp(34), 1.05f);
        w2.rightMargin = dp(5);
        LinearLayout.LayoutParams w3 = new LinearLayout.LayoutParams(0, dp(34), 1.0f);

        ctrlRow.addView(centerBtn, w1);
        ctrlRow.addView(autoRotBtn, w2);
        ctrlRow.addView(touchModeBtn, w3);
        col.addView(ctrlRow);

        col.addView(makeSectionLabel("Масштаб выбранного объекта:"));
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

        col.addView(makeSectionLabel("PBR и LiteRay™ Материалы (Зеркало, Стекло и др.):"));

        HorizontalScrollView hsv = new HorizontalScrollView(ctx);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(ctx);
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

    private View buildMapTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        col.addView(makeSectionLabel("Выберите игровую карту / локацию (здания имеют 3D-коллизию!):"));

        HorizontalScrollView hsv = new HorizontalScrollView(ctx);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);

        final String[] mapLabels = new String[] {
            "Студия", "Дома (Деревня)", "Город (Мегаполис)", "Рампы (Паркур)", "Кибер-Город"
        };

        for (int i = 0; i < mapLabels.length; i++) {
            final int mapIdx = i;
            Button mb = makeCompactButton(mapLabels[i], i == 0);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(38)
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

        TextView mapInfo = makeSectionLabel(
            "• Дома: коттеджи с крышами, трубами, деревьями и каменными дорожками.\n" +
            "• Город: проспекты с разметкой, тротуарами и небоскрёбами.\n" +
            "• Рампы: трамплины и колонны для теста скатывания и столкновений.\n" +
            "• Кибер-Город: ночной неоновый квартал для теста зеркал LiteRay™."
        );
        mapInfo.setLineSpacing(dp(2), 1.05f);
        col.addView(mapInfo);

        return col;
    }

    private View buildPhysicsTab(Context ctx) {
        LinearLayout col = new LinearLayout(ctx);
        col.setOrientation(LinearLayout.VERTICAL);

        // Row 1: Gravity + Realistic 3D Water + Return to Center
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

        Button centerBtn = makeCompactButton("В середину", true);
        centerBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                triggerReturnHeroToCenter();
            }
        });

        LinearLayout.LayoutParams r1a = new LinearLayout.LayoutParams(0, dp(35), 1.15f);
        r1a.rightMargin = dp(5);
        LinearLayout.LayoutParams r1b = new LinearLayout.LayoutParams(0, dp(35), 1.05f);
        r1b.rightMargin = dp(5);
        LinearLayout.LayoutParams r1c = new LinearLayout.LayoutParams(0, dp(35), 0.9f);
        row1.addView(gravBtn, r1a);
        row1.addView(waterBtn, r1b);
        row1.addView(centerBtn, r1c);
        col.addView(row1);

        // Weight / Sinking Section (> 5.0 kg sinks to bottom!)
        weightLabel = makeSectionLabel("Вес объекта: 2.5 кг (Плавает на воде)");
        col.addView(weightLabel);

        HorizontalScrollView wHsv = new HorizontalScrollView(ctx);
        wHsv.setHorizontalScrollBarEnabled(false);
        LinearLayout wRow = new LinearLayout(ctx);
        wRow.setOrientation(LinearLayout.HORIZONTAL);

        final String[] wNames = new String[] {
            "Лёгкий 0.5кг (Плавает)", "Дерево 2.5кг (На воде)", "Камень 12кг (Тонет!)", "Свинец 25кг (На дно!)"
        };
        final float[] wKg = new float[] { 0.5f, 2.5f, 12.0f, 25.0f };

        for (int i = 0; i < wNames.length; i++) {
            final int wIdx = i;
            Button wb = makeCompactButton(wNames[i], i == 1);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(33)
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
        weightSeek.setMax(298); // 0.2 kg .. 30.0 kg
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

        // Row 3: Multi-Body Optimized Spawner (+5, +15), Explosion, Spring, Vortex, Clear
        HorizontalScrollView hsv2 = new HorizontalScrollView(ctx);
        hsv2.setHorizontalScrollBarEnabled(false);
        LinearLayout row2 = new LinearLayout(ctx);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        row2.setPadding(0, dp(5), 0, 0);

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

        Button spawn15Btn = makeCompactButton("+15 тел (Стресс-тест)", true);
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

        Button blastBtn = makeCompactButton("Взрыв!", false);
        blastBtn.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                glView.queueEvent(new Runnable() {
                    public void run() {
                        glView.engine.physics.triggerExplosionImpulse(new Vec3(0f, -0.8f, 0f), 9.2f, 6.8f);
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

        Button[] phyBtns = new Button[] { spawn5Btn, spawn15Btn, blastBtn, springBtn, vortexBtn, clearBtn };
        for (int i = 0; i < phyBtns.length; i++) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34)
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

        col.addView(makeSectionLabel("Пресеты качества графики:"));
        LinearLayout presetRow = new LinearLayout(ctx);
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
        float fps = glView.engine.profiler.currentFps;
        float ms = glView.engine.profiler.avgFrameTimeMs;
        float physMs = glView.engine.profiler.physicsCpuMs;
        float savedGpu = glView.engine.hyperOptTech.getSavedPixelPercent();
        int dynCount = glView.engine.getDynamicSpawnCount();
        String mapName = WorldMapManager.MAP_NAMES[glView.engine.worldMap.currentMap];

        fpsBadgeText.setText(String.format(Locale.US, "%.0f FPS", fps));
        if (fps >= 50f) {
            fpsBadgeText.setTextColor(Color.rgb(52, 211, 153));
        } else if (fps >= 30f) {
            fpsBadgeText.setTextColor(Color.rgb(251, 191, 36));
        } else {
            fpsBadgeText.setTextColor(Color.rgb(248, 113, 113));
        }

        String optStatus = glView.engine.hyperOptTech.isEnabled()
            ? String.format(Locale.US, "-%.0f%% GPU", savedGpu)
            : "100%";

        telemetryDetailsText.setText(String.format(
            Locale.US,
            "%.1fмс | %s | Вес %.1fкг | Тел:%d | Физ:%.2fмс | %s",
            ms, mapName, glView.engine.currentWeightKg, dynCount + 1, physMs, optStatus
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
        Button b = new Button(getContext());
        b.setAllCaps(false);
        b.setText(text);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        b.setPadding(dp(10), dp(2), dp(10), dp(2));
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
        TextView tv = new TextView(getContext());
        tv.setText(text);
        tv.setTextColor(Color.rgb(148, 163, 184));
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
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
