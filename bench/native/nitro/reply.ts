import {
  EnvironmentId,
  MessageId,
  RunId,
  TurnItemId,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts";
import { makeUnsafe } from "effect/DateTime";
import { some } from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import {
  v2MessageRow,
  v2Now,
  v2Projection,
  v2ThreadId,
} from "../../../packages/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import {
  EMPTY_ENVIRONMENT_THREAD_STATE,
  type EnvironmentThreadState,
} from "../../../packages/client-runtime/src/state/threadState.ts";
import { replay } from "./replay.ts";
import { createStream } from "./galley.ts";
import type { DetailRoutes } from "./routes.ts";
import { appAtomRegistry } from "./state/registry.ts";

export const route: DetailRoutes["Thread"] = {
  threadId: v2ThreadId,
  environmentId: EnvironmentId.make("local-test"),
  title: "Example",
  subtitle: "",
};
const question = v2MessageRow("How many seconds are in a minute?", 0);
const answer = "**Sixty seconds** in one minute.\n\n" +
  "| Duration | Seconds |\n| --- | ---: |\n| **Minute** | 60 |\n| Hour | 3600 |\n\n" +
  "```ts\nconst seconds = ";
// Exercise the same horizontal code view beyond the 16 KiB highlight cutoff.
const longLine = "// " + "abcdef".repeat(1024) + "\n";
const code = answer + "60;\n";
const complete = code + longLine.repeat(4) + "// End of code\n```\n\nVerified.";

function snapshot(text: string, sequence: number, streaming = text !== complete) {
  const updatedAt = makeUnsafe(v2Now.epochMilliseconds + sequence * 20);
  const message = {
    threadId: v2ThreadId,
    runId: RunId.make("reply-run"),
    nodeId: null,
    text,
    attachments: [],
    streaming,
    updatedAt,
  };
  const item: OrchestrationV2TurnItem = {
    ...message,
    id: TurnItemId.make("reply-item"),
    messageId: MessageId.make("reply-message"),
    type: "assistant_message",
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    status: streaming ? "running" : "completed",
    title: null,
    startedAt: v2Now,
    completedAt: streaming ? null : updatedAt,
  };
  const data = some<OrchestrationV2ThreadProjection>({
    ...v2Projection,
    updatedAt,
    messages: [{
      ...message,
      id: item.messageId,
      role: "assistant",
      createdBy: "agent",
      creationSource: "provider",
      createdAt: v2Now,
    }],
    turnItems: [question.item, item],
    visibleTurnItems: [
      question,
      { position: 1, visibility: "local", sourceThreadId: v2ThreadId, sourceItemId: item.id, item },
    ],
  });
  return AsyncResult.success<EnvironmentThreadState>({
    ...EMPTY_ENVIRONMENT_THREAD_STATE, status: "live", data, sequence,
  });
}

export const replyAtom = Atom.make(snapshot("**Calculating** the answer", 0));

export function startReply() {
  let sequence = 0;
  const stream = createStream<string>((text) => appAtomRegistry.set(replyAtom, snapshot(text, ++sequence)));
  let stopReplay: (() => void) | undefined;
  let end = 0;
  function next() {
    if (++end < answer.length) {
      stream.push(answer.slice(0, end));
      timer = setTimeout(next, 20);
      return;
    }
    if (end < answer.length + 5) {
      stream.push(code + longLine.repeat(end - answer.length));
      timer = setTimeout(next, 95);
      return;
    }
    stream.finish(complete);
    timer = setTimeout(() => {
      // Put the final cell beyond the horizontal viewport. Empty cells should stay silent.
      const gap = " |".repeat(9);
      const edited = "**Updated** times.\n\n" +
        `> | Period |${gap} Seconds |\n> |${" --- |".repeat(10)} ---: |\n` +
        `> | ![Ten minutes](fixture:timer) |${gap} \`600\` |\n> | |${gap} |`;
      appAtomRegistry.set(replyAtom, snapshot(edited, ++sequence, false));
      stopReplay = replay((text, streaming) => appAtomRegistry.set(replyAtom, snapshot(text, ++sequence, streaming)));
    }, 2500);
  }
  // XCTest attaches to an already running app. Hold the draft through a cold simulator launch.
  let timer = setTimeout(next, 10_000);
  return () => {
    clearTimeout(timer);
    stream.cancel();
    stopReplay?.();
  };
}
