---
title: "Charts 13: the legend, pass 19"
description: Pass 19 fixture. A waterfall legend, legends that wrap on a phone, a long legend column, a candlestick's fixed items.
---

## Waterfall with a legend

```chart
kind: waterfall
title: Profit bridge
x: { values: [Start, Sales, Costs, Refunds, Tax, Total] }
y: { format: money }
data: [100, 40, -30, 25, -12, "="]
```

## Six series, a legend that wraps on a phone

```chart
kind: bar
title: Six teams
x: [Mon, Tue, Wed]
series:
  - { name: North team, data: [1, 2, 3] }
  - { name: South team, data: [2, 3, 1] }
  - { name: East coast, data: [3, 1, 2] }
  - { name: West coast, data: [2, 2, 2] }
  - { name: Central hub, data: [1, 3, 2] }
  - { name: Overseas, data: [3, 3, 1] }
```

## Six slices, a legend at the foot

```chart
kind: pie
title: Six slices
x: [North team, South team, East coast, West coast, Central hub, Overseas]
series:
  - { name: Sales, data: [4, 5, 12, 5, 7, 3] }
legend: { at: bottom }
```

## Twenty slices, a column that does not fit

```chart
kind: pie
title: Twenty slices
x: [Slice 1, Slice 2, Slice 3, Slice 4, Slice 5, Slice 6, Slice 7, Slice 8, Slice 9, Slice 10, Slice 11, Slice 12, Slice 13, Slice 14, Slice 15, Slice 16, Slice 17, Slice 18, Slice 19, Slice 20]
series:
  - { name: Sales, data: [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] }
legend: { at: right }
```

## A candlestick: Up and Down are not switches

```chart
kind: candlestick
title: Price
x: [Mon, Tue, Wed, Thu]
series:
  - { name: Price, data: [[10, 14, 9, 12], [12, 15, 11, 11], [11, 13, 10, 13], [13, 16, 12, 15]] }
```
