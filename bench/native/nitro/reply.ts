import {
  EnvironmentId, MessageId, RunId, ThreadId, TurnItemId,
  type OrchestrationV2ProjectedTurnItem,
} from "@t3tools/contracts";
import { makeUnsafe } from "effect/DateTime";
import { useEffect, useMemo, useState } from "react";
import { createStream } from "./galley.ts";

const threadId = ThreadId.make("reply-thread");
const id = TurnItemId.make("reply-item");
const startedAt = makeUnsafe("2026-06-20T00:00:00.000Z");
export const route = { threadId, environmentId: EnvironmentId.make("local-test") };

const words = "The **build** passed. Run `pnpm test` to check the remaining changes.".split(" ");

export function useReply(): ReadonlyArray<OrchestrationV2ProjectedTurnItem> {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const stream = createStream<number>(setCount);
    let sent = 0;
    const timer = setInterval(() => {
      if (sent === words.length) {
        clearInterval(timer);
        stream.finish(sent + 1);
        return;
      }
      stream.push(sent);
      stream.push(++sent);
    }, 250);
    return () => {
      clearInterval(timer);
      stream.cancel();
    };
  }, []);

  return useMemo(() => {
    const streaming = count <= words.length;
    const text = "GalleyStart " + words.slice(0, count).join(" ") + (streaming ? "" : " GalleyComplete");
    const updatedAt = makeUnsafe(startedAt.epochMilliseconds + count * 250);
    return [{
      position: 0,
      visibility: "local",
      sourceThreadId: threadId,
      sourceItemId: id,
      item: {
        id, threadId, runId: RunId.make("reply-run"),
        nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null,
        parentItemId: null, ordinal: 0, status: streaming ? "running" : "completed",
        title: null, startedAt, completedAt: streaming ? null : updatedAt, updatedAt,
        type: "assistant_message", messageId: MessageId.make("reply-message"),
        text, streaming, attachments: [],
      },
    }];
  }, [count]);
}
