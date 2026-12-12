---
title: "Charts 13: a scatter with a trend line and a second scatter"
description: P1 fixture. Scatter, a line layer of (x, y) points and another scatter (design 2b, scatter row).
---

## Run time against input size

```chart
title: Run time against input size
x: { label: questions }
y: { label: milliseconds }
layers:
  - kind: scatter
    name: Runs
    data: [[1, 12], [3, 35], [10, 120], [30, 340]]
  - kind: line
    name: Trend
    data: [[0, 0], [30, 360]]
  - kind: scatter
    name: Cached
    data: [[2, 5], [8, 30], [20, 90]]
```
