import type { LegendListRef } from "@legendapp/list/react-native";
import { EnvironmentId, MessageId, RunId, ThreadId } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import { ThreadFeed, type ThreadFeedProps } from "./features/threads/ThreadFeed";
import { THREAD_CONTENT_READY } from "./features/threads/threadContentPresentation";
import { replay } from "./replay";
import { createStream } from "./galley";

const threadId = ThreadId.make("fixture");
const createdAt = new Date().toISOString();

function row(
  role: "user" | "assistant",
  text: string,
  streaming: boolean,
): ThreadFeedProps["feed"][number] {
  const id = MessageId.make(role);
  return {
    type: "message",
    id,
    createdAt,
    message: {
      id,
      role,
      text,
      streaming,
      attachments: [],
      runId: RunId.make("turn"),
      createdAt,
      updatedAt: new Date().toISOString(),
      visibility: "local",
      sourceThreadId: threadId,
    },
  };
}

const question = row("user", "How many seconds are in a minute?", false);
const partial = "**Calculating** the answer";
const answer = "**Sixty seconds** in one minute.\n\n```ts\nconst seconds = ";

export function WorkspaceRootScreen() {
  const [reply, setReply] = useState(() => row("assistant", partial, true));
  const listRef = useRef<LegendListRef>(null);
  const freeze = useSharedValue(false);
  const inset = useSharedValue(0);

  useEffect(() => {
    const stream = createStream(setReply);
    let stopReplay: (() => void) | undefined;
    let end = 0;
    function next() {
      stream.push(row("assistant", answer.slice(0, ++end), true));
      if (end < answer.length) {
        timer = setTimeout(next, 20);
        return;
      }
      // Only finish supplies the value. An older queued frame must never replace it.
      stream.finish(row("assistant", answer + "60;\n```", false));
      stopReplay = replay((text, streaming) => setReply(row("assistant", text, streaming)));
    }
    let timer = setTimeout(next, 3500);
    return () => {
      clearTimeout(timer);
      stream.cancel();
      stopReplay?.();
    };
  }, []);

  return (
    <ThreadFeed
      environmentId={EnvironmentId.make("offline")}
      threadId={threadId}
      threadTitle="Example"
      detailRef={null}
      queuedMessages={[]}
      dispatchingMessageId={null}
      onEditPendingMessage={null}
      contentPresentation={THREAD_CONTENT_READY}
      latestRun={null}
      activeWorkStartedAt={null}
      listRef={listRef}
      freeze={freeze}
      contentInsetEndAdjustment={inset}
      anchorMessageId={null}
      keyboardOffset={0}
      feed={[question, reply]}
    />
  );
}
