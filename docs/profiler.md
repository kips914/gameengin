# AstraForge profiler snapshot v1

The profiler records local measurements only. It does not transmit data. Export
contains numeric measurements and the platform, not scene content, device names,
user names or a timestamp. Measurements can be stale when rendering is paused;
GPU and memory values may come from earlier frames. Query timers are asynchronous
and do not wait for a GPU result. These numbers do not prove display refresh rate,
VRAM use, or the performance of an untested device.

## Access

- **Web Studio:** open «FluxPhys™» and inspect the profiler readout; use «Сохранить снимок профайлера (JSON)». The editor has a «Профайлер JSON» button. Both save `astraforge-profiler.json`; `engine.profiler.snapshot()` also returns a fresh plain object. Output is the latest **full render** (`engine.step`), not interpolated presentations.
- **Android:** tap the FPS indicator to view the last published frame; «Копировать JSON» copies that same immutable snapshot to the system clipboard. Clipboard visibility follows device OS policy. `ProfilerReport.toJson(engine.profiler.snapshot())` is the programmatic API.
- **Windows PC Studio/project EXE:** «Сохранить отчёт» and benchmark completion write `AstraForge3D-Benchmark-Report.txt` plus `AstraForge3D-Profiler.json` in the process working directory. A failed write is reported in the HUD. The TXT also contains benchmark stages; JSON is a snapshot, not a history or benchmark result. Writable working directory required.

The Java-only APK and Windows executable can use the profiler without an NDK.
Real Android/Windows GPUs and runtimes have not been tested in this environment.

## Format

All platforms emit an object with `format: "AstraForgeProfiler"`, `version: 1`,
`platform` (`web`, `android`, or `windows`) and a `metrics` object with the same
fields. An unavailable, unsupported, invalid, or not-yet-sampled field is JSON
`null`, **not zero**. Numbers are nonnegative; time is in milliseconds and memory
is in bytes. Integer values outside the exact IEEE-754 range are `null`. Each export is a single snapshot, not a time series.

| Field | Meaning and platform differences |
|---|---|
| `fps`, `frameMs` | Mean full-render frequency and mean start-to-start interval in the last completed window. Unavailable before a complete window. Web/Android drop and reset the window on an invalid interval or one above one second; Windows includes long valid intervals. These are not monitor presentation rates. |
| `renderThreadCpuMs` | CPU time of the GL/render thread on Android and Windows; `null` on Web. CPU time is not elapsed wall time. |
| `frameWorkWallMs` | Elapsed work for the current full frame, including possible waits; Web measures `engine.step`, Android measures `stepAndRender` before memory sampling, Windows includes `SwapBuffers`. |
| `gpuRenderMs` | Most recently completed valid GPU timer query. Query results may lag; the timed region differs by platform. Web/Android disjoint events discard invalid queries. GPU timing is optional and never a VRAM measurement. |
| `physicsWallMs` | Elapsed physics work. Web/Android use a moving average; Windows uses the last demo-body step. Areas of physics measured differ by platform. |
| `projectPhysicsWallMs` | Windows exported-project sphere-physics work, when present. Android includes project physics in `physicsWallMs`; Web does not split it. |
| `jsHeapBytes` | Approximate Web `performance.memory.usedJSHeapSize` when supplied by the browser. Not process memory or VRAM. |
| `javaHeapBytes`, `nativeHeapBytes`, `processPssBytes` | Android Java and native allocations and approximate process PSS, sampled about twice per second. These are distinct measures, may overlap and are not VRAM. |
| `processWorkingSetBytes` | Windows process working set, sampled periodically; not VRAM. |
| `drawCalls`, `triangles` | Renderer-instrumented counters from the last full render. Counting scope differs by backend and may omit some full-screen/postprocess work; not GPU-driver counters. |
| `renderWidth`, `renderHeight` | Internal render-target dimensions in pixels, not necessarily display resolution. |

For example, a fresh Web snapshot is:

```json
{"format":"AstraForgeProfiler","version":1,"platform":"web","metrics":{"fps":null,"frameMs":null,"renderThreadCpuMs":null,"frameWorkWallMs":null,"gpuRenderMs":null,"physicsWallMs":null,"projectPhysicsWallMs":null,"jsHeapBytes":null,"javaHeapBytes":null,"nativeHeapBytes":null,"processPssBytes":null,"processWorkingSetBytes":null,"drawCalls":null,"triangles":null,"renderWidth":null,"renderHeight":null}}
```

## Scope and validation

`node tests/profiler-report.test.mjs`, `node tests/profiler.test.mjs`,
`node tests/android-gpu-timer.test.mjs`, `node tests/android-profiler-fbo.test.mjs`, `node tests/native-gpu-timer.test.mjs`
and `node tests/native-frame-statistics.test.mjs` cover format, invalid/unavailable
values, Java snapshot publication, query ownership/disjoint, timing calculations,
and counter failure. `tests/profiler-ui-smoke.cjs` is an optional Playwright
browser test (`CHROME_BIN`, `NODE_PATH`, and optionally `PROFILER_UI_URL`).
Headless SwiftShader verifies browser integration, not actual GPU performance.
No claim is made that hardware drivers, clipboard behavior, Windows runtime, or
Android devices have been validated by host tests or cross-compilation.
