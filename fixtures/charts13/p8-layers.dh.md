---
title: Layers
---

# Layers

```chart
title: Revenue and margin
x: [Q1, Q2, Q3, Q4]
y: { label: Revenue }
y2: { label: Margin }
layers:
  - kind: bar
    name: Revenue
    data: [120, 150, 90, 200]
  - kind: line
    name: Margin
    axis: y2
    data: [12, 18, 9, 22]
legend: { at: bottom, hidden: [Margin] }
```
