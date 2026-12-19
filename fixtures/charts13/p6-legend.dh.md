---
title: The one legend
---

# The one legend

A chart with several series has a legend. Every item is a button: it hides or shows its series.

```chart
kind: bar
title: Default legend (above the plot)
x: [us-west, eu-west, ap-south]
y: { label: Deploys }
series:
  - { name: Passed, data: [12, 9, 14] }
  - { name: Rolled back, data: [3, 2, 4] }
  - { name: Failed, data: [5, 4, 6] }
```

```chart
kind: bar
title: Starts with one series hidden
x: [us-west, eu-west, ap-south]
series:
  - { name: Passed, data: [12, 9, 14] }
  - { name: Rolled back, data: [3, 2, 4] }
  - { name: Failed, data: [5, 4, 6] }
legend: { hidden: [Passed] }
```

```chart
kind: bar
title: Legend at the bottom
x: [us-west, eu-west, ap-south]
series:
  - { name: Passed, data: [12, 9, 14] }
  - { name: Failed, data: [5, 4, 6] }
legend: { at: bottom }
```

```chart
kind: bar
title: Legend at the right
x: [us-west, eu-west, ap-south]
series:
  - { name: Passed, data: [12, 9, 14] }
  - { name: Failed, data: [5, 4, 6] }
legend: { at: right }
```

```chart
kind: bar
title: No legend
x: [us-west, eu-west, ap-south]
series:
  - { name: Passed, data: [12, 9, 14] }
  - { name: Failed, data: [5, 4, 6] }
legend: off
```
