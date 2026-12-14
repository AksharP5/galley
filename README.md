# Galley host benchmarks

This branch preserves the test apps, patches and measurements for the host comparisons. For the package and integration guide, use [Galley on main](https://github.com/AksharP5/galley).

| Experiment | What it compares |
| --- | --- |
| [T3 Code web](docs/app.md) | Stock app, independent host fixes, and Galley with the same fixes |
| [T3 timeline and native clients](docs/t3.md) | Scrolling, selection, highlighting, Expo and Nitro |
| [OpenCode](docs/opencode.md) | Delivery timing in the terminal client |
| [React Markdown](docs/evaluation.md) | Component work through layout in Chromium |

The host experiments use pinned revisions and generated conversations. Run them from this branch with its matching package source. Manual GitHub workflows require the workflow file on the default branch of the repository where you run them.

[MIT](LICENSE) · [Upstream source notices](bench/NOTICE.md)
