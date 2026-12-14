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
  v2Now,
  v2Projection,
  v2ThreadId,
} from "../../../packages/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import {
  EMPTY_ENVIRONMENT_THREAD_STATE,
  type EnvironmentThreadState,
} from "../../../packages/client-runtime/src/state/threadState.ts";
import { createStream } from "./galley.ts";
import { appAtomRegistry } from "./state/registry.ts";

export const route = { threadId: v2ThreadId, environmentId: EnvironmentId.make("local-test") };
const words = "The **build** passed. Run `pnpm test` to check the remaining changes.".split(" ");

function snapshot(count: number) {
  const streaming = count <= words.length;
  const updatedAt = makeUnsafe(v2Now.epochMilliseconds + count * 200);
  const text = "GalleyStart " + words.slice(0, count).join(" ") + (streaming ? "" : " GalleyComplete");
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
    ordinal: 0,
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
    turnItems: [item],
    visibleTurnItems: [{
      position: 0, visibility: "local", sourceThreadId: v2ThreadId, sourceItemId: item.id, item,
    }],
  });
  return AsyncResult.success<EnvironmentThreadState>({
    ...EMPTY_ENVIRONMENT_THREAD_STATE, status: "live", data, sequence: count,
  });
}

export const replyAtom = Atom.make(snapshot(0));

export function startReply() {
  const stream = createStream<number>((count) => appAtomRegistry.set(replyAtom, snapshot(count)));
  let sent = 0;
  const timer = setInterval(() => {
    stream.push(++sent);
    if (sent < words.length) stream.push(++sent);
    if (sent === words.length) {
      clearInterval(timer);
      stream.finish(sent + 1);
    }
  }, 400);
  return () => {
    clearInterval(timer);
    stream.cancel();
  };
}
