# Pin the markdown View's document-switch write scoping (#3815)

## Why

#3808 scoped the markdown View's own writes and reads to the document they
started on (generation, in-flight count, recheck, reset on switch). Nothing
tested that scoping, and no host can reach it today: every host keys the View
by result uuid, so a switch remounts it (`App.vue`, `StackView.vue`,
MulmoTerminal `GuiPanel.vue` / `FilesCanvasView.vue`). An e2e test through the
app cannot exercise it.

## What

- `writeTracking.ts`: a pure module holding the rules —
  `beginWrite` (returns the finish callback; a write from before a switch
  finishes without touching the new document's count), `beginRead` /
  `judgeRead` (`superseded` / `unreadable` / `own` / `awaitWrites` / `reread` /
  `remote`), `takeRecheck`, `switchDocument`. The in-flight count is injected
  (the View passes its ref, which `canReload` and the recheck watcher read).
- `View.vue` routes `dispatchOwnWrite`, `onFileChanged`, the recheck watcher
  and the switch watcher through it. No behaviour change intended.
- `test/test_writeTracking.ts`: each verdict, the switch cases, and a
  generated-sequence property (in-flight count equals writes begun since the
  last switch and not finished).

## Proof of no behaviour change

A throwaway harness ran the old logic (copied verbatim from `View.vue`) beside
the module over seeded random sequences of write start/land/fail, read
start/finish with own / foreign / null text, recheck and switch, comparing the
verdict, the in-flight count and the read snapshot after every step: no
differences. Mutating each rule in the module made the harness report
differences, so its zero is not blind. The harness was then deleted; its
generator and property live on in the generated-sequence test.

Not covered: the Vue wiring itself (watch flush timing, the ref passed in).
That code is a few lines of call-throughs; the e2e suite
`e2e/tests/markdown-remote-write.spec.ts` still drives it end to end.
