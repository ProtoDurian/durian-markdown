---
title: "Charts 13: candles with an average, volume and a band"
description: P1 fixture. Candlestick with a line layer, volume bars on y2 and an area band (design 2b, candlestick row).
---

## Share price and volume

```chart
title: Share price and volume
x: { scale: time, values: [2026-11-02, 2026-11-03, 2026-11-04, 2026-11-05, 2026-11-06] }
y: { label: Price, format: money }
y2: { label: Volume }
layers:
  - kind: candlestick
    name: Price
    data: [[100, 108, 98, 105], [105, 110, 101, 102], [102, 104, 95, 96], [96, 103, 94, 101], [101, 109, 100, 108]]
  - kind: line
    name: 3-day average
    data: [null, null, 103, 101, 102]
  - kind: bar
    name: Volume
    axis: y2
    data: [12000, 9000, 15000, 7000, 11000]
  - kind: area
    name: Expected range
    data: [[97, 106], [99, 109], [95, 105], [94, 104], [98, 110]]
legend: { hidden: [Volume] }
annotations:
  - { y: 97, label: Stop loss, tone: bad }
  - { x: [2026-11-03, 2026-11-04], label: Earnings week }
```
