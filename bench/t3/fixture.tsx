import "~/index.css";
import { createRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import {
  createRootRoute,
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { GTProvider, getTranslationsSnapshot } from "gt-react";
import { EnvironmentId, MessageId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { initializeI18n } from "~/i18n/initializeI18n";
import { appAtomRegistry, AppAtomRegistryProvider } from "~/rpc/atomRegistry";
import { environmentThreadDetails } from "~/state/threads";
import { makeStreamingTimelineFixture } from "~/test-fixtures";
import { deriveTimelineEntriesFromVisibleTurnItems } from "~/session-logic";
import { useTimelineFollow } from "~/components/chat/useTimelineFollow";
import { MessagesTimeline } from "~/components/chat/MessagesTimeline";

initializeI18n();
await getTranslationsSnapshot("en");
const params = new URLSearchParams(location.search);
const fixture = makeStreamingTimelineFixture("Ready");
const live = Atom.make<string | null>("Ready");
// Inject snapshots at the same observable boundary as the live projection.
const original = environmentThreadDetails.assistantMessageTextAtom;
environmentThreadDetails.assistantMessageTextAtom = (ref, id) =>
  id === "live-assistant-item" ? live : original(ref, id);

type Props = ComponentProps<typeof MessagesTimeline>;
const time = fixture.time(0);
const history = Array.from({ length: Number(params.get("rows")) }, (_, i) => ({
  kind: "message" as const,
  id: "row-" + i,
  createdAt: time,
  message: {
    id: MessageId.make("message-" + i),
    role: i % 2 ? ("assistant" as const) : ("user" as const),
    runId: null,
    streaming: false,
    createdAt: time,
    updatedAt: time,
    text:
      i % 2
        ? "The cache key includes the **workspace** and `path`.\n\n" +
          "Measure before changing the eviction policy. ".repeat((i % 7) + 1) +
          "Line " +
          i
        : "Check read performance on branch " + i,
  },
}));
const noop = () => {};
const props: Omit<Props, "timelineEntries" | "isWorking"> = {
  routeThreadKey: "local:" + fixture.threadId,
  activeThreadEnvironmentId: EnvironmentId.make("local"),
  listRef: createRef(),
  latestRun: null,
  runs: [],
  turnDiffSummaries: [],
  markdownCwd: undefined,
  workspaceRoot: undefined,
  resolvedTheme: "light",
  timestampFormat: "locale",
  onOpenThread: noop,
  onImageExpand: noop,
  onRevertToTurnCount: noop,
  supportsConversationRollback: false,
  isRevertingCheckpoint: false,
  anchorMessageId: null,
  onAnchorReady: noop,
  onAnchorSizeChanged: noop,
  contentInsetEndAdjustment: 0,
  emptyPlaceholderInset: 0,
  liveFollowEnabled: true,
  onIsAtEndChange: noop,
};

function Conversation() {
  const [final, setFinal] = useState<string | null>(null);
  const entries = deriveTimelineEntriesFromVisibleTurnItems({
    visibleTurnItems: fixture.visibleTurnItems.map((row) =>
      final === null || row.item.type !== "assistant_message" || !row.item.streaming
        ? row
        : { ...row, item: { ...row.item, streaming: false, status: "completed", text: final } },
    ),
    optimisticMessages: [],
  });
  const timelineEntries = [...history, ...entries];
  const follow = useTimelineFollow({
    legendListRef: props.listRef,
    composerTimelineInset: 0,
    routeThreadKey: props.routeThreadKey,
    activeThreadKey: props.routeThreadKey,
    isServerThread: false,
    serverProjection: null,
    threadStatus: "live",
    activeActivityRun: null,
    activeRunningTurnId: null,
    timelineEntries,
    timelineAnchorMessageId: null,
    setTimelineAnchor: noop,
  });
  Object.assign(window, {
    push: (value: string) => appAtomRegistry.set(live, value),
    finish: setFinal,
    list: () => props.listRef.current,
  });
  return (
    <MessagesTimeline
      {...props}
      isWorking={final === null}
      runningRunId={final === null ? fixture.runId : null}
      timelineEntries={timelineEntries}
      liveFollowEnabled={follow.timelineLiveFollowEnabled}
      onIsAtEndChange={follow.onIsAtEndChangeStable}
      onViewportAttach={follow.attachTimelineViewport}
    />
  );
}
const router = createRouter({
  routeTree: createRootRoute({ component: Conversation }),
  history: createMemoryHistory(),
});
createRoot(document.getElementById("root")!).render(
  <GTProvider locale="en">
    <AppAtomRegistryProvider>
      <RouterProvider router={router} />
    </AppAtomRegistryProvider>
  </GTProvider>,
);
