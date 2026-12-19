# Axis kinds on the chart core (P2)

```chart
kind: histogram
x: { label: latency, format: duration-ms }
bins: 5
marks: [p50, p95]
data: [10, 20, 20, 30, 30, 30, 40, 50, 80, 120]
```

```chart
kind: boxplot
x: { values: [north, south] }
y: { label: ms }
data:
  - [10, 12, 15, 18, 40]
  - [8, 9, 20, 22, 30]
```

```chart
kind: waterfall
x: { values: [Start, Sales, Costs, Total] }
data: [100, 40, -30, "="]
```

```chart
kind: heatmap
x: { values: [Mon, Tue, Wed] }
y: { values: [am, pm] }
series:
  - name: visits
    data:
      - [1, 5, 3]
      - [4, 2, 9]
```
