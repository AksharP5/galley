import type { LegendListRef } from "@legendapp/list/react-native";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import { ThreadFeed, type ThreadFeedProps } from "./features/threads/ThreadFeed";
import { createStream } from "./galley";

const threadId = ThreadId.make("fixture");
const createdAt = new Date().toISOString();

function row(role: "user" | "assistant", text: string, streaming: boolean): ThreadFeedProps["feed"][number] {
  const id = MessageId.make(role);
  return {
    type: "message", id, createdAt,
    message: {
      id, role, text, streaming, attachments: [], runId: null, createdAt, updatedAt: createdAt,
      visibility: "local", sourceThreadId: threadId,
    },
  };
}

const question = row("user", "How many seconds are in a minute?", false);
const partial = "**Calculating** the answer";
const answer = "**Sixty seconds** in one minute.\n\n```ts\nconst seconds = 60;\n```";

export function WorkspaceRootScreen() {
  const [reply, setReply] = useState(() => row("assistant", partial, true));
  const listRef = useRef<LegendListRef>(null);
  const freeze = useSharedValue(false);
  const inset = useSharedValue(0);
  useEffect(() => {
    const stream = createStream(setReply);
    const start = Date.now() + 3500;
    const timer = setInterval(() => {
      const end = Math.min(answer.length, Math.floor((Date.now() - start) / 10));
      if (end <= 0) return;
      stream.push(row("assistant", answer.slice(0, end), true));
      if (end === answer.length) {
        clearInterval(timer);
        stream.finish(row("assistant", answer, false));
      }
    }, 10);
    return () => {
      clearInterval(timer);
      stream.cancel();
    };
  }, []);
  return (
    <ThreadFeed
      environmentId={EnvironmentId.make("offline")} threadId={threadId}
      threadTitle="Example" detailRef={null} queuedMessages={[]}
      dispatchingMessageId={null} onEditPendingMessage={null}
      contentPresentation={{ kind: "ready" }} latestRun={null} activeWorkStartedAt={null}
      listRef={listRef} freeze={freeze} contentInsetEndAdjustment={inset}
      anchorMessageId={null} keyboardOffset={0} feed={[question, reply]}
    />
  );
}
