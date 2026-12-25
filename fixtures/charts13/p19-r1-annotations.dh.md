# Notes on box, violin, histogram, waterfall, heatmap and calendar charts (pass 19, r1)

A box plot with a note on a box and a line at a value:

```chart
kind: boxplot
title: Latency by region
x: { values: [north, south, east] }
y: { label: ms }
data: [[10, 12, 15, 18, 40], [8, 9, 20, 22, 30], [11, 14, 16, 19, 24]]
annotations:
  - { on: north, label: Slow tail, text: The north region has the long tail }
  - { y: 25, label: Limit }
```

A violin with a point on a category:

```chart
kind: violin
title: Latency shape
x: { values: [north, south] }
data: [[10, 12, 15, 18, 40, 11, 13], [8, 9, 20, 22, 30, 21, 19]]
annotations:
  - { on: south, label: Wide }
```

A histogram with a line at a value on x and one on y:

```chart
kind: histogram
title: Response time
bins: 6
x: { label: latency, format: duration-ms }
data: [10, 20, 20, 30, 30, 30, 40, 50, 80, 120, 130, 60, 45]
annotations:
  - { at: 50, label: Cutoff }
  - { y: 3, label: Busy }
```

A waterfall with a note on a step and a target line:

```chart
kind: waterfall
title: Profit
x: { values: [Start, Sales, Costs, Total] }
data: [100, 40, -30, "="]
annotations:
  - { on: Sales, label: Peak, text: The best month }
  - { y: 120, label: Target }
```

A heatmap with a point on the Tue / Night cell:

```chart
kind: heatmap
title: Visits
x: { values: [Mon, Tue, Wed] }
y: { values: [Morning, Day, Night] }
series:
  - name: visits
    data:
      - [1, 5, 3]
      - [4, 2, 9]
      - [7, 8, 6]
annotations:
  - { at: [Tue, Night], label: Peak }
```

A calendar with a point on a day and a band over a week:

```chart
kind: calendar
title: Commits
from: 2026-10-01
to: 2026-10-31
data: [["2026-10-01", 7], ["2026-10-05", 5], ["2026-10-09", 2], ["2026-10-15", 10], ["2026-10-21", 8]]
annotations:
  - { on: "2026-10-15", label: Release }
  - { x: ["2026-10-05", "2026-10-12"], label: Freeze }
```
