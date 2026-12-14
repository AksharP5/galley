#!/usr/bin/env bash
set -euo pipefail
cd "${T3:?Set T3 to the built checkout}/apps/web"
node_modules/.bin/vp test run \
  src/components/chat/{MessagesTimeline,MarkdownCodeBlock,MarkdownCopy,MarkdownThreadLink,McpAppFrame,BackgroundWorkDetails,ChildThreadApprovals,threadFindHighlights}.browser.test.tsx \
  src/components/{DiffPanel,ChatMarkdown,ChatMarkdown.permissions}.browser.test.tsx \
  src/components/chat/{markdownRenderer.test.tsx,markdownStreamBlocks.test.ts} src/lib/incrementalHighlighting.test.ts
