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
* On supported NVIDIA systems, GPU activity and used VRAM are device-wide samples from `nvidia-smi` every 500 ms. Other programs and the desktop contribute to both. The worker's separate texture counters measure uploaded image, field and mask bytes before mipmap generation. They exclude the shared atlas, compositor traffic and driver overhead.
* Startup is measured from the beginning of the instrumentation to the interface-ready signal. Tab timings run from the click to two animation-frame callbacks. The first visible foil has its own timestamp. A fresh Windows Sandbox measures the public setup path separately.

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
