---
title: "Charts 13: a layer switches from bar to line in a step"
description: P1 fixture. Steps that switch a layer's kind and take a layer away; the scales stay still.
---

## Revenue and cost

```chart
title: Revenue and cost
x: { values: [Mon, Tue, Wed, Thu, Fri] }
layers:
  - kind: bar
    name: Revenue
    data: [120, 150, 90, 200, 170]
  - kind: line
    name: Cost
    data: [80, 95, 70, 110, 120]
steps:
  - title: Revenue as bars
  - title: Revenue as a line
    series: [{ name: Revenue, kind: line }]
  - title: Cost taken away
    series: [{ name: Revenue, kind: line }]
    off: [Cost]
```
