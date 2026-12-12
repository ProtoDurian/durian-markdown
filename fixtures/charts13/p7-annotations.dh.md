---
title: Annotations on every chart (lane P7)
---
# Annotations (lane P7)

## A bar chart with all five words

```chart
kind: bar
title: Sales by day
x: [Mon, Tue, Wed, Thu, Fri]
y: { label: Units }
series:
  - name: Sales
    data: [10, 20, 15, 30, 18]
annotations:
  - { at: Mon, label: Launch }
  - { x: [Wed, Thu], label: Promo week }
  - { y: 25, label: Target, tone: good }
  - { on: Tue, label: Busy }
  - { at: [Wed, 22], label: Dip, kind: label }
  - { on: Thu, label: Record, text: Best day since the launch }
  - { on: Fri, label: Slow, text: A holiday, kind: note, tone: warn }
```

## Horizontal bars

```chart
kind: bar
horizontal: true
title: Calls per service
x: [API, Web, Jobs, Mail]
series:
  - name: Calls
    data: [120, 80, 45, 30]
annotations:
  - { at: Web, label: Cached }
  - { x: [Jobs, Mail], label: Batch }
  - { y: 100, label: Limit, tone: bad }
  - { y: [40, 60], label: Normal }
  - { on: API, label: Top, text: Most of the load }
```

## A scatter with an x line and a point

```chart
kind: scatter
title: Latency by size
x: { label: Size }
y: { label: ms }
series:
  - name: calls
    data: [[1, 20], [4, 90], [8, 30], [12, 140], [15, 60]]
annotations:
  - { at: 8, label: Cache limit }
  - { x: [12, 15], label: Slow zone }
  - { at: [12, 140], label: Worst, text: The slowest call }
  - { y: 100, label: SLO, tone: bad }
```

