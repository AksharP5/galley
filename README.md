# Native reply delivery

This branch tests whether scheduling a second frame callback helps the two native T3 Code clients. The [Galley package](https://github.com/AksharP5/galley) and the [earlier host experiments](https://github.com/AksharP5/galley/tree/host-benchmarks) live on separate branches.

**Keep direct delivery on both clients.** A second frame callback delayed some updates and gave no consistent improvement in completion time. The apps still parse, draw and handle interaction with their own native renderers.

## What readers could see

The [React Native test](https://github.com/AksharP5/galley/actions/runs/49291364958) renders a real thread feed. It checks the draft, a partial reply, final text and the Copy and Wrap controls. The [Nitro test](https://github.com/AksharP5/galley/actions/runs/49299306723) updates the thread screen through its projection atom. It checks the draft, partial and final reply and code accessibility. Both use generated text, bypassing the network and model.

The [burst](bench/native/replay.ts) targets 80 snapshots at 8 ms intervals. If the timer fires late, the fixture delivers all snapshots due. The fixture warms up each method once, then runs all six orders on the same device. Each cell lists the median for **direct / one frame callback / Galley**. Times are milliseconds.

| Client | First text | p95 delay | Distinct partials | Final dispatch to visible text | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| React Native on Android | 135 / 202 / 135 | 142 / 212 / 212 | 10 / 9 / 10 | 134 / 134 / 134 | 802 / 802 / 802 |
| React Native on iOS | 40.5 / 59.5 / 47 | 104.5 / 201 / 228.5 | 12.5 / 10 / 11 | 103.5 / 97.5 / 96 | 793.5 / 780.5 / 784 |
| Nitro on Android | 20.5 / 86 / 17.5 | 11.5 / 73 / 73 | 10 / 7 / 10 | 3.5 / 3 / 3 | 686 / 688 / 685.5 |
| Nitro on iOS | 13 / 32 / 13.5 | 38 / 64 / 49 | 19 / 19 / 19 | 18 / 44.5 / 32.5 | 652 / 677.5 / 668.5 |

The [72 measured replies](bench/native/burst.jsonl) passed the [checks](bench/native/samples.mjs) for partial text, forward progress and final delivery. We sampled visible native views about every 16 ms. The p95 measures delay from each observed partial’s scheduled time, including late timers. Skipped text produces no sample. Total includes the scheduled 632 ms stream. Differences within a sampling interval are inconclusive.

## Nitro accessibility

We also checked whether a reader can get the answer from the native accessibility tree. In [the unmodified Markdown module](https://github.com/AksharP5/galley/actions/runs/49304259889), Android exposed the prose, code and Copy button but none of the table values. The iOS test failed on the missing header label.

With [the table fix](https://github.com/pingdotgg/t3code/pull/55845), both platforms exposed **Duration, Seconds**, **Minute, 60** and **Hour, 3600** in order. Only the first row was a heading. After replacing the table with a quoted one, only **Period, Seconds** and **Ten minutes, 600** remained. That checks image alt text, inline code and an empty row.

In a wide table, Android can group the rows under the horizontal scroller. We compared [two release builds](https://github.com/AksharP5/galley/actions/runs/49330802141) on Android 14. Both exposed the five labels across the two tables. With the fix, all five rows also reported that a screen reader could focus them individually. The wide table kept keyboard focus on the scroller. The same run passed [XCTest](bench/native/nitro/ReplyTests.swift) on the iPhone 17 simulator.

## Reproduce

Use the [React Native revision](https://github.com/AksharP5/galley/tree/7acae85cf060991cbf9a5fc6d4d55ebab9c7031e) and [Nitro revision](https://github.com/AksharP5/galley/tree/74edb79da87d9e8979f1bd8b6d6422b8994b600e) for the table. Both pin [T3 Code 688d971](https://github.com/pingdotgg/t3code/commit/688d971d06951f9dd8103e895293726e4dfd7a33). The Android Nitro build includes the [one-line code accessibility fix](https://github.com/pingdotgg/t3code/pull/55764). Later builds test tables too.

- The iOS release jobs run XCTest on an iPhone 17 simulator. The Nitro workflow uses Swift 6.4.3 with project metadata adjusted for the hosted Xcode 26 runner. The first run missed the startup draft on a cold launch. Holding the draft longer before starting the stream fixed the fixture.
- Android jobs build release APKs and instrumentation. We installed each pair on a separate Android 14 x86-64 container without Google Play. React Native uses release JS with Android minification and resource shrinking disabled. For the timing runs above, follow the [Android test steps](https://github.com/AksharP5/galley/blob/host-benchmarks/docs/t3.md#reproduce-native-tests) with the APK pair from the corresponding revision. Process one run at a time with the sample parser from that revision.
- These probes read native views. They do not verify physical display latency, touch input, system text scaling, keyboard and IME behavior or spoken VoiceOver or TalkBack.

### Check Android table focus

Use the [Nitro workflow](.github/workflows/native-nitro.yml) on `native-replay`. It builds a pair of APKs per variant and keeps them for one day. After installing each pair on a fresh test device, run [the instrumentation](bench/native/nitro/ReplyTest.java) with the corresponding expectation. The two variants have the same row labels. Only `accessible` marks each row as a screen reader focus target.

```sh
# nitro-android-accessible
adb shell am instrument -w -e expectCode true -e expectRows true -e separateRows true \
  com.t3tools.nitrotrial.test/androidx.test.runner.AndroidJUnitRunner

# nitro-android-labels
adb shell am instrument -w -e expectCode true -e expectRows true -e separateRows false \
  com.t3tools.nitrotrial.test/androidx.test.runner.AndroidJUnitRunner
```

Both commands should report `OK (1 test)`. The test also checks that row bounds do not overlap and that the original labels disappear when the table changes.

[MIT](LICENSE) · [Source notices](bench/NOTICE.md)
