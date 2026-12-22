# Performance and offline language tests

## Run the test on a Windows PC

Close all Veylpack windows. Install the English catalog and wait for any active transfers to finish. For comparison with the runs below, use Medium, the TCG catalog, the default scale and a fixed power plan. Keep the computer plugged in. Start a PowerShell window and run this command.

```powershell
& (Join-Path $env:LOCALAPPDATA 'Veylpack\app\Veylpack.exe') --benchmark
```

Leave Veylpack in front and avoid moving the pointer across cards. It exercises PACKS, opens the Gallery, scrolls, switches to a temporary 150-card collection in DECK, returns to the Gallery and rotates a card. The app writes `Veylpack-benchmark-*.json` in the system Downloads folder, displays the path and exits when you dismiss the dialog. The test substitutes a temporary collection and suppresses session writes. The normal collection returns on the next launch. No benchmark results are sent anywhere.

Run three times in each mode. Change the mode in Settings during a normal session. Keep the display refresh rate, scaling and window size fixed. Check `completed`, `gallery.renderer`, `gallery.backend`, `gpu.adapters` and `rasterization`. On a hybrid laptop the actual WebGL renderer is the important value. An enumerated NVIDIA adapter by itself does not confirm that the WebGL context is using it.

To isolate Chromium rasterization, run the same command once more with the following temporary setting. It leaves WebGL enabled.

```powershell
$env:VEYLPACK_SOFTWARE_RASTER = '1'
try {
  Start-Process -Wait -FilePath (Join-Path $env:LOCALAPPDATA 'Veylpack\app\Veylpack.exe') -ArgumentList '--benchmark'
} finally {
  Remove-Item Env:VEYLPACK_SOFTWARE_RASTER
}
```

## What the numbers mean

* The settings counter uses animation-frame timestamps. The first reading is UI cadence. ✧ is the median number of foil frames delivered per active card per second, counting at most one per UI frame. These readings measure different work. Neither is a physical display scan-out measurement.
* The benchmark records three seconds of animation-frame gaps per scene. Minimum is the reciprocal of the longest gap. The 1% low is the reciprocal of the mean of the slowest 1% of gaps. A long frame exceeds 34 ms. Random gallery selections vary. Short runs are sensitive to background tasks.
* A foil update is a newly delivered image on a tracked canvas. Only compare the per-card rate in static views. The scroll scene tracks cards visible at the start, so use the frame gaps and texture counters for that scene.
* CPU is the sum of Electron's per-process percentages. Working set is the larger of two samples of summed process working sets and can count shared pages more than once. Windows process I/O includes device and network traffic. It cannot isolate physical disk reads.
* In 4.1, `cases.scroll.gpuProcess` and the other scenes use Windows GPU performance counters for the Electron process IDs, grouped by adapter LUID. The reported utilization is the average of each sample's busiest engine. Dedicated and shared memory are separate sampled peaks. `gpuSystem` reports device-wide NVIDIA readings only for a matching renderer name. `nvidiaDevices` includes other NVIDIA devices. A missing measurement is `null`. A sampled zero remains zero.
* Texture uploads count image, field and mask bytes before mipmaps. They exclude the shared atlas, compositor traffic and driver overhead. Check the idle scene too. Moving an upload earlier can smooth scrolling without reducing total bytes.
* Startup runs from instrumentation to the interface-ready signal. Tab timings run from the click to two animation-frame callbacks. `firstFoilMs` includes the startup, hardware query and 650 ms PACKS pause. `galleryToFoilMs` starts just before opening the Gallery. Both foil measurements poll for the first rendered card at 75 ms intervals.

## Checking a hybrid laptop

Veylpack reads the [Windows graphics preference](https://support.microsoft.com/en-us/windows/hardware/display-graphics/optimizations-for-windowed-games-in-windows-11) for the running executable before Electron starts its GPU process. With no explicit setting it requests high performance through [Electron](https://www.electronjs.org/docs/latest/api/command-line-switches) and WebGL. Explicit power saving, system selection and command-line overrides take precedence. The OS and driver decide which adapter runs the context. Veylpack leaves the registry unchanged.

On the Nitro, repeat the English and Italian runs at Medium in Performance. Check that `gallery.backend` is WebGL2 and read `gallery.renderer` in every file. For a controlled comparison, select Power saving and then High performance for the installed `app\Veylpack.exe` in Windows graphics settings, fully restarting between runs. Restore the original selection afterwards. Record the power plan, screen refresh and actual renderer for each set. Compare the median 1% low and p99 before choosing a setting. A second GPU can increase power use and cross-adapter traffic.

### Acer Nitro baseline on 4.0.0

Two supplied reports, one per language, used an i7-8750H, 16 GB of RAM and Intel UHD 630 through ANGLE D3D11 at 1536 × 794, Medium, Performance. The GTX 1060 appeared in inventory. Its device counters cannot measure rendering on Intel. The following numbers describe the original laptop runs only.

| Metric | English | Italian |
|---|---:|---:|
| Startup / first foil, ms | 4197 / 5820 | 4217 / 5935 |
| Gallery opening, ms | 344 | 366 |
| Gallery / DECK / return / rotation, FPS | 59.1 / 59.1 / 60.1 / 59.4 | 58.7 / 59.7 / 59.4 / 59.1 |
| Scrolling mean / 1% low / minimum, FPS | 37.5 / 17.1 / 15 | 37.3 / 20 / 20 |
| Scroll p99, ms / gaps over 34 ms | 50 / 4 | 50 / 3 |
| Gallery → scroll CPU, % | 5.87 → 17.04 | 6.64 → 16.27 |
| Uploads while scrolling / decimal MB | 20 / 37.42 | 19 / 35.55 |
| Working set, Gallery / scroll / DECK, MiB | 1511 / 1464 / 1643 | 1490 / 1606 / 1800 |
| Working set, return / rotation, MiB | 1615 / 1740 | 1814 / 1964 |

Both idle and return scenes had zero uploads. Entering new rows triggered card decoding, texture transfers, layout queries and compositor work together. The 50 ms tail costs roughly three 60 Hz refresh intervals. The timing pattern is similar across languages. These samples cannot isolate SSD latency or apportion the stalls to one GPU engine.

Italian started the Gallery 21 MiB below English and peaked 224 MiB higher during rotation. The JS heap gap was about 5 MiB. The 4.0 worker retained decoded images alongside uploaded textures. Chromium also caches decoded surfaces and counts shared pages across processes. These reports do not establish a leak or a second full English cache. Version 4.1 releases decoded copies after upload, reuses shared artwork and bounds residency using the actual renderer and system memory. Working set and VRAM must be compared separately.

## 4.0.0 and 4.1.0 on the desktop

Fourteen offline runs on a Ryzen 9 5950X with 64 GB RAM. ANGLE reported the RTX 3070 Ti through D3D11 at 1388 × 739 and 120 Hz. Both revisions ran under the same Electron build with the same timing and process-counter instrumentation, preinstalled prints and a temporary collection. The order alternated between pairs. A separate Windows Sandbox was downloading the public library during the test. The primary English Medium Performance comparison reports independent medians of three runs per revision.

| Metric | 4.0.0 | 4.1.0 |
|---|---:|---:|
| Startup / first foil, ms | 2460 / 3884 | 2504 / 3617 |
| PACKS / Gallery / DECK / return, ms | 78 / 280 / 99 / 73 | 73 / 202 / 94 / 71 |
| Gallery click to first foil, ms | 475 | 303 |
| Gallery / DECK / return / rotation, FPS | 120 / 120 / 120 / 118.3 | 120 / 120 / 120 / 118 |
| Scrolling mean / 1% low / minimum, FPS | 81.4 / 39.9 / 39.8 | 120 / 117.6 / 117.6 |
| Scroll mean / p99 frame time, ms | 12.3 / 25 | 8.3 / 8.5 |
| Scroll uploads / decimal MB | 20 / 58.31 | 3 / 8.75 |
| Scroll CPU / busiest GPU engine, % | 4.45 / 9.00 | 3.61 / 7.79 |
| Scroll dedicated / shared GPU memory, MiB | 442.8 / 24.8 | 502 / 22.5 |
| Scroll / maximum working set, MiB | 1322 / 1481 | 1261 / 1319 |

Nearby foils can now upload during idle time before scrolling. The faster path used **59.2 MiB more dedicated memory** in this scene. The median startup was 44 ms slower and varied widely. The results support smoother scrolling on this desktop. The laptop still needs a 4.1 run.

| Additional pairs, one run each | Scroll FPS | 1% low FPS | Scroll p99, ms | Uploads | Peak working set, MiB |
|---|---:|---:|---:|---:|---:|
| IT Medium Performance | 80.1 → 120 | 36 → 117.6 | 25 → 8.5 | 21 → 3 | 1516 → 1334 |
| EN High Performance | 75 → 120 | 30 → 117.6 | 33.3 → 8.5 | 21 → 3 | 1549 → 1326 |
| EN Low Performance | 79 → 119.3 | 36 → 79.5 | 25 → 8.5 | 20 → 3 | 1497 → 1381 |
| EN Medium Speed | 80 → 119.7 | 35.9 → 94.8 | 25.1 → 8.5 | 20 → 11 | 1346 → 1306 |

Speed kept a smaller footprint and transferred more textures during movement. Low and Speed each recorded a worst interval near 16.7 ms on the new build. A separate exploratory session with changing frame cadence also recorded an isolated gap around 189 ms. Short fixed-window tests cannot rule out occasional stalls.

## 4.1.0 installer on clean Windows

A fresh Windows Sandbox received the setup program and the verification script. Installation took about seven seconds. The first screen appeared in 7.44 seconds. The English library and covers were complete 371.83 seconds after launch. The additional Italian download took 164.38 seconds and the subsequent offline switch with two decodes took 404 ms. Network speeds vary. All 160 artwork checks matched the isolated packaged build. WebGL2 rendered the three title and watermark checks with no stray pixels detected by the tests.

The updater then installed 4.1.0 over 4.0.0. The nine test cards persisted and another offline opening brought the collection to 18. An intentional startup failure restored 4.1.0. In a separate offline profile the five installed languages decoded successfully and a removed pack was no longer marked as installed.

<details>
<summary>Previous 3.3.0 and 4.0.0 comparisons, language coverage and recovery tests</summary>

## Test environment

The test machine had a Ryzen 9 5950X, 64 GB RAM and a GeForce RTX 3070 Ti with 8 GB VRAM. ANGLE reported that adapter and Direct3D 11. The viewport was 1388 × 739 at 120 Hz, with Medium effects. The Acer Nitro with an i7-8750H and GTX 1060 was unavailable for direct testing. Its reported three-minute English download, ten-minute English preparation and over thirty minutes of Italian preparation are observations from another computer.

The tables report independent medians of three offline runs per group. The harness ran the 3.3.0 and 4.0.0 sources with the same Electron build, catalog snapshot and synthetic collection. Network checks were disabled. English faces were available before timing. The 3.3.0 runs reused source JPEGs under warm-cache names and had all four optional dictionaries installed by default. The separate EN-only control omits them. The 4.0.0 runs verified the signed print index and used the precompiled English archives. The legacy preparation test and an upload were separate background processes during these comparisons. Timing differences of a few milliseconds should be treated cautiously.

## UI timings in milliseconds

| Configuration | Ready | PACKS | Gallery | DECK | Return |
|---|---:|---:|---:|---:|---:|
| 3.3 Performance, default dictionaries | 2021 | 74 | 167 | 83 | 66 |
| 3.3 Performance, EN only | 1575 | 71 | 166 | 58 | 86 |
| 3.3 Speed, default dictionaries | 1917 | 64 | 250 | 85 | 69 |
| 4.0 Performance | 1823 | 66 | 163 | 84 | 67 |
| 4.0 Speed | 1856 | 64 | 159 | 84 | 59 |
| 4.0 Performance, software raster | 1879 | 64 | 169 | 84 | 61 |

## UI frame timings

| Scene | FPS | Minimum FPS | 1% low | p99 ms | Over 34 ms |
|---|---:|---:|---:|---:|---:|
| 3.3 Performance, default dictionaries · Gallery | 120 | 117.6 | 117.6 | 8.5 | 0 |
| 3.3 Performance, default dictionaries · Scrolling | 105 | 59.2 | 59.4 | 16.8 | 0 |
| 3.3 Performance, default dictionaries · DECK | 120 | 116.3 | 117.3 | 8.5 | 0 |
| 3.3 Performance, default dictionaries · Return | 120 | 117.6 | 117.6 | 8.5 | 0 |
| 3.3 Performance, default dictionaries · Rotation | 118.3 | 24 | 53 | 8.5 | 1 |
| 4.0 Performance · Gallery | 120 | 117.6 | 117.6 | 8.5 | 0 |
| 4.0 Performance · Scrolling | 105 | 59.2 | 59.4 | 16.8 | 0 |
| 4.0 Performance · DECK | 120 | 116.3 | 117.3 | 8.5 | 0 |
| 4.0 Performance · Return | 120 | 117.6 | 117.6 | 8.5 | 0 |
| 4.0 Performance · Rotation | 119 | 30 | 67.9 | 8.5 | 0 |
| 4.0 Speed · Gallery | 120 | 116.3 | 117.3 | 8.5 | 0 |
| 4.0 Speed · Scrolling | 106.3 | 40 | 48 | 16.8 | 0 |
| 4.0 Speed · DECK | 120 | 116.3 | 117.3 | 8.5 | 0 |
| 4.0 Speed · Return | 120 | 117.6 | 117.6 | 8.5 | 0 |
| 4.0 Speed · Rotation | 118.7 | 24 | 59.6 | 8.5 | 1 |
| 4.0 Performance, software raster · Gallery | 120 | 116.3 | 117.3 | 8.5 | 0 |
| 4.0 Performance, software raster · Scrolling | 103 | 40 | 53.1 | 16.8 | 0 |
| 4.0 Performance, software raster · DECK | 120 | 117.6 | 117.6 | 8.5 | 0 |
| 4.0 Performance, software raster · Return | 120 | 116.3 | 117.3 | 8.5 | 0 |
| 4.0 Performance, software raster · Rotation | 118.3 | 24 | 53.1 | 8.5 | 1 |

## Foil throughput and system load

| Configuration | Scene | Shown | Frames/s per card | CPU % | GPU % | WS MiB | VRAM MiB | Read MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 3.3 Performance, default dictionaries | Gallery | 11 | 20.7 | 0.59 | 16 | 1418 | 2224 | 6 |
| 3.3 Performance, default dictionaries | DECK | 18 | 20.9 | 0.78 | 20 | 1729 | 2352 | 9 |
| 3.3 Performance, EN only | Gallery | 11 | 20.7 | 0.59 | 17 | 1335 | 2217 | 7 |
| 3.3 Performance, EN only | DECK | 18 | 20.7 | 0.78 | 18 | 1653 | 2351 | 9 |
| 3.3 Speed, default dictionaries | Gallery | 11 | 10.3 | 0.39 | 13 | 1384 | 2215 | 3 |
| 3.3 Speed, default dictionaries | DECK | 18 | 10.3 | 0.49 | 15 | 1532 | 2282 | 5 |
| 4.0 Performance | Gallery | 11 | 60 | 1.64 | 22 | 1329 | 2330 | 10 |
| 4.0 Performance | DECK | 18 | 60 | 2.3 | 30 | 1506 | 2539 | 24 |
| 4.0 Speed | Gallery | 11 | 40 | 1.32 | 25 | 1300 | 2292 | 8 |
| 4.0 Speed | DECK | 18 | 40.1 | 2.12 | 30 | 1442 | 2451 | 23 |
| 4.0 Performance, software raster | Gallery | 11 | 60 | 1.41 | 23 | 1638 | 2233 | 25 |
| 4.0 Performance, software raster | DECK | 18 | 60 | 2.29 | 27 | 1895 | 2415 | 51 |

## WebGL texture reuse over three seconds

| Configuration | Scene | Draws | Print uploads | Uploaded MiB |
|---|---:|---:|---:|---:|
| 4.0 Performance | Gallery | 1980 | 0 | 0 |
| 4.0 Performance | Scrolling | 1627 | 21 | 58 |
| 4.0 Performance | DECK | 3244 | 0 | 0 |
| 4.0 Performance | Return | 1980 | 0 | 0 |
| 4.0 Performance | Rotation | 536 | 0 | 0 |
| 4.0 Speed | Gallery | 1321 | 0 | 0 |
| 4.0 Speed | Scrolling | 1631 | 20 | 30 |
| 4.0 Speed | DECK | 2166 | 0 | 0 |
| 4.0 Speed | Return | 1320 | 0 | 0 |
| 4.0 Speed | Rotation | 534 | 0 | 0 |

## Findings

Performance mode delivered 60 new frames per second per visible card in the resting Gallery and DECK scenes. The previous default DECK result was 20.9. The UI was already running at about 120 FPS while many cards were moving more slowly. Measuring both rates reveals that difference. No new print textures were uploaded during the three-second return scene. An earlier build without the idle first-frame pass uploaded 27 print textures during scrolling. The release build uploaded 21 in Performance mode.

The higher animation rate costs some CPU and GPU time. In DECK, CPU rose from 0.78% to 2.30% and device-wide GPU utilization from 20% to 30%, while sampled working set fell from 1,729 to 1,506 MiB. On this machine GPU rasterization saved 389 MiB of sampled DECK working set compared with the same build using software rasterization. Both paths still used WebGL2 for foil.

Performance mode reached the same scrolling 1% low as the previous default. Speed used less working memory, delivered about 40 frames per second per card at rest, and opened the Gallery sooner than the previous Speed implementation. Its 48 FPS scrolling 1% low fell below the previous 59.4 FPS. Rotation also had occasional longer frames. These are reasons to test on the target machine before making a 60 FPS claim for a GTX 1060.

Startup in Performance mode took 1,823 ms compared with 2,021 ms for the previous default. The previous EN-only control took 1,575 ms. The current version verifies an index of all print offsets, sizes and hashes at startup. The measured samples exclude the normal online release check, which overlaps local index work and can wait up to 900 ms for a newer pin before deferring a late response.

## Storage and language coverage

The installer contains the UI, essential graphics and signed index. Download sizes below are decimal GB for a fresh profile, before resumption or reuse. English includes catalog metadata and covers. Other languages reuse the encoded English artwork and its shared material fields. Source artwork variants count as separate images.

| Language | Download | Precompiled images | English fallbacks |
|---|---:|---:|---:|
| English | 5.762 GB | 14,907 | 0 |
| Italian | 2.438 GB | 13,820 | 1,087 |
| French | 2.460 GB | 13,916 | 991 |
| German | 2.515 GB | 13,999 | 908 |
| Portuguese | 2.358 GB | 13,246 | 1,661 |

The build checked all 69,888 encoded images and associated fields. If the source dictionary lacks a translation the corresponding English print remains available offline. The previous English source images alone were 2.437 GB. The larger initial download trades bandwidth for eliminating local generation and the separate display cache. A 3.x installation must migrate its images once.

With the verified archives already on disk, a simulated 3.x migration restored English and selected Italian in 5.85 s, including hash checks and core metadata installation. The same test added French in 1.27 s, German in 1.32 s and Portuguese in 1.24 s. The test read an alternate Dark Magician print offline in every language and checked that a removed language stayed removed. These local timings exclude network transfer.

The Windows installer shrank from 232,544,498 bytes in 3.3.0 to 187,319,680 bytes in 4.0.0, a 19.4% reduction. The isolated 3.3.0 background queue ran in Performance mode using the original code, the same provider snapshot, a local illustration source and an empty output cache. Timings include the queue's normal throttling. They exclude the download and any overlap with it.

| 3.3.0 generation | Images | Wall time | Process CPU time | New cache |
|---|---:|---:|---:|---:|
| English | 14,907 | 480.07 s | 371.81 s | 3.55 GB |
| Italian | 13,820 | 1,199.42 s | 1,195.00 s | 2.46 GB |

Version 4.0.0 has no background image generation pass. The packaged offline test took 252 ms to switch to installed Italian and decode two control images at 813 × 1185. Displaying an individual card reads its precompiled bytes. Its animated finish still responds to time, pointer movement and rotation.

## Clean Windows installation and recovery

A new Windows Sandbox received only the setup program and the verification script. The application used a fresh Windows profile and fetched the public archives over the network. The figures below are individual observations on separate runs. Network speed, caching and machine load varied.

| Milestone | 3.3.0 | 4.0.0 |
|---|---:|---:|
| First PACKS screen from app start | 5.14 s | 9.03 s |
| Initial library ready from app start | 148.40 s | 328.25 s |
| Additional Italian transfer | Bundled dictionary | 138.12 s |
| Offline switch and two full-size decodes | Unmeasured | 407 ms |

The 3.3.0 library milestone excludes completion of the local image queue. The 4.0.0 milestone includes the English prints and product covers. Only English was installed before the Italian request. The first download and first screen took longer in this run. There was no second image preparation phase. The offline checks opened nine cards and exercised WebGL2, manual rotation, both deck sections, the two commemorative marks, both Millennium finishes and nested product information. All 160 installed artwork files matched their expected hashes.

In the same disposable environment the updater installed 4.0.0 over 3.3.0. The collection retained the nine test cards and grew to 18 on the next offline draw. A subsequent test deliberately withheld the startup acknowledgment and the updater restored the working 4.0.0 application. The test collection was still available after recovery.

</details>
