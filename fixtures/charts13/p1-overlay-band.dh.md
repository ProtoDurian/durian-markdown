---
title: "Charts 13: overlays on a category axis"
description: P1 fixture. A bar layer with a line, an area, points and floating bars on top (design 2b, first row).
---

## Plan, actual, trend, forecast and range

```chart
title: Weekly output
x: { values: [Mon, Tue, Wed, Thu, Fri] }
y: { label: Units }
layers:
  - kind: bar
    name: Plan
    data: [10, 12, 14, 16, 18]
  - kind: line
    name: Actual
    data: [9, 13, 15, 14, 20]
  - kind: area
    name: Trend
    data: [8, 11, 13, 15, 17]
  - kind: scatter
    name: Forecast
    data: [11, 12, 15, 17, 21]
  - kind: bar
    name: Range
    data: [[5, 9], [6, 10], [8, 13], [9, 14], [12, 19]]
```
