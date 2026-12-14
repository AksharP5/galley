import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function replace(path, search, value) {
  const before = readFileSync(path, "utf8");
  const after = before.replace(search, value);
  if (after === before) throw new Error(`Missing ${search} in ${path}`);
  writeFileSync(path, after);
}

const testPath = "android/app/src/androidTest/java/com/t3tools/nitrotrial";
mkdirSync(testPath, { recursive: true });
for (const [source, target] of [
  ["../../../src/index.ts", "src/galley.ts"],
  ["../replay.ts", "src/replay.ts"],
  ["reply.ts", "src/reply.ts"],
  ["ReplyTests.swift", "ios/ReplyTests.swift"],
  ["../Samples.java", testPath + "/Samples.java"],
  ["ReplyTest.java", testPath + "/ReplyTest.java"],
]) {
  copyFileSync(join(import.meta.dirname, source), target);
}

appendFileSync("ios/ReplyTests.swift", readFileSync(join(import.meta.dirname, "../Samples.swift")));
replace(testPath + "/Samples.java", "package fixture;", "package com.t3tools.nitrotrial;");
replace("src/replay.ts", '"./galley"', '"./galley.ts"');
replace("src/index.tsx", /void import\("\.\/state\/cloud.ts"\)[^;]+;/, "return;");
replace("src/App.tsx", / *<(Welcome|ConnectDeviceApproval|WidgetSync)Coordinator \/>\n/g, "");
replace("src/App.tsx", "component={TabsScreen}", "component={ThreadScreen}");
appendFileSync("src/App.tsx", '\nimport { ThreadScreen } from "./features/thread/ThreadScreen.tsx";\n');
const screen = "src/features/thread/ThreadScreen.tsx";
appendFileSync(screen, '\nimport { route, startReply } from "../../reply.ts";\n');
replace(screen, "useRoute().params as DetailRoutes[\"Thread\"]", "route");
replace(screen, "const params = inspectorPreview ?? routeParams;", "const params = inspectorPreview ?? routeParams; useEffect(startReply, []);");
const threads = "src/state/threads.ts";
appendFileSync(threads, '\nimport { route, replyAtom } from "../reply.ts";\n');
replace(threads, "deliveredThreadStateAtom(scopedThreadKey({ environmentId, threadId }))",
  "threadId === route.threadId ? replyAtom : $&");

appendFileSync("android/app/build.gradle.kts", `
android {
  testBuildType = "release"
  defaultConfig {
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
  }
}
dependencies {
  androidTestImplementation("androidx.test:runner:1.6.2")
  androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
`);
