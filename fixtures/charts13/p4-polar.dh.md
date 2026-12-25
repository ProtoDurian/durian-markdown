---
title: "Charts 13: polar presets"
description: Pie, doughnut, polar area, radar and sunburst on the one core — the legend, hidden items and annotations.
---

## Polar presets

A pie with a note, a label and a point on its slices:

```chart
kind: pie
title: Where the hours of a day go
x: { values: [Sleep, Work, Meals, Play] }
series:
  - name: hours
    data: [7, 9, 3, 5]
annotations:
  - { on: Work, kind: note, label: Longest block, text: Work is the biggest slice of the awake day. }
  - { on: Play, label: Free time }
  - { on: Sleep }
```

The same pie with Meals hidden at the start (the shares are over what shows):

```chart
kind: pie
title: Without meals
x: { values: [Sleep, Work, Meals, Play] }
series:
  - name: hours
    data: [7, 9, 3, 5]
legend: { hidden: [Meals] }
```

A doughnut with two rings:

```chart
kind: doughnut
title: Two weeks
x: { values: [Mon, Tue, Wed] }
series:
  - name: week 1
    data: [4, 6, 2]
  - name: week 2
    data: [5, 3, 7]
```

A polar area chart with a ring at a value and a note on a wedge:

```chart
kind: polar
title: Calls by part of the day
x: { values: [Morning, Noon, Afternoon, Evening, Night] }
series:
  - name: calls
    data: [34, 52, 61, 28, 9]
annotations:
  - { y: 40, label: Target }
  - { on: Afternoon, kind: note, label: Peak, text: The busiest part of the day. }
```

A radar of two teams, the second hidden at the start, with a ring and a point:

```chart
kind: radar
title: How two teams score
x: { values: [Speed, Safety, Size, Clarity, Cost] }
series:
  - name: Team A
    data: [3, 5, 2, 4, 4]
  - name: Team B
    data: [5, 2, 4, 3, 2]
legend: { hidden: [Team B] }
annotations:
  - { y: 4, label: Goal }
  - { on: Safety, label: Strong point }
```

A sunburst with a note on an arc and a group hidden at the start (the rest fill the circle):

```chart
kind: sunburst
title: Lines of code by team and area
data:
  - name: Platform
    children:
      - { name: Runtime, value: 93 }
      - { name: Storage, value: 66 }
  - name: Product
    children:
      - { name: Web, value: 95 }
      - { name: Mobile, value: 69 }
  - { name: Docs, value: 18 }
legend: { hidden: [Docs] }
annotations:
  - { on: Web, kind: note, label: Biggest area, text: Web is the largest single area. }
```
