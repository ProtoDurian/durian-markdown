---
title: "Charts 13: note pins keep off words; y2 title; waterfall notes; treemap hidden"
description: Pass 19 r1b fixture.
---

## Pins and titles

A funnel with a note on a stage:

```chart
kind: funnel
title: Sign-up funnel
data:
  - [Visited the site, 1000]
  - [Started the form, 420]
  - [Paid, 90]
annotations:
  - { on: Started the form, label: Drop, text: Half leave here }
  - { on: Paid, label: Goal, text: The target }
```

A heatmap with notes on cells:

```chart
kind: heatmap
title: Visits
x: { values: [Mon, Tue, Wed, Thu] }
y: { values: [Morning, Day, Night] }
series:
  - name: visits
    data:
      - [1, 5, 3, 4]
      - [4, 2, 9, 6]
      - [7, 8, 6, 2]
annotations:
  - { at: [Tue, Night], label: Peak, text: The busiest cell }
  - { at: [Wed, Day], label: High, text: Another one }
```

A sunburst with notes on groups:

```chart
kind: sunburst
title: Disk
data:
  - name: Media
    children:
      - { name: Videos, value: 412 }
      - { name: Photos, value: 186 }
  - name: Code
    children:
      - { name: Repos, value: 86 }
      - { name: Build cache, value: 88 }
  - { name: Backups, value: 140 }
annotations:
  - { on: Media, label: Big, text: The biggest group }
  - { on: Code, label: Small, text: Code }
```

A candlestick with volume on y2:

```chart
title: Share price and volume
x: { scale: time, values: [2026-11-02, 2026-11-03, 2026-11-04, 2026-11-05, 2026-11-06] }
y: { label: Price, format: money }
y2: { label: Volume }
layers:
  - kind: candlestick
    name: Price
    data: [[100, 108, 98, 105], [105, 110, 101, 102], [102, 104, 95, 96], [96, 103, 94, 101], [101, 109, 100, 108]]
  - kind: bar
    name: Volume
    axis: y2
    data: [12000, 9000, 15000, 7000, 11000]
```

A waterfall with a target line and a note on a step:

```chart
kind: waterfall
title: Monthly revenue
x: { values: [Start, New customers, Churn, Upsell, Total] }
y: { format: money }
data: [60000, 25000, -9000, 12000, "="]
annotations:
  - { y: 90000, label: Target }
  - { on: New customers, label: Best, text: The best step }
```

A treemap with the Backups group hidden:

```chart
kind: treemap
title: Where the disk went
data:
  - { name: Media, value: 500 }
  - { name: Code, value: 300 }
  - { name: Documents, value: 200 }
  - { name: Backups, value: 100 }
  - { name: Trash, value: 20 }
legend: { hidden: [Backups] }
```
