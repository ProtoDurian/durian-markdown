# Calendar through the core (P5)

A calendar of two months, weeks starting on Monday:

```chart
kind: calendar
title: Commits
y: { label: commits }
tone: good
from: 2026-10-01
to: 2026-11-30
data: [["2026-10-01", 7], ["2026-10-02", 6], ["2026-10-05", 5], ["2026-10-09", 2], ["2026-10-15", 10], ["2026-10-21", 8], ["2026-10-30", 7], ["2026-11-04", 4], ["2026-11-06", 5], ["2026-11-12", 6], ["2026-11-16", 8], ["2026-11-24", 3], ["2026-11-27", 10]]
```

The same with weeks starting on Sunday:

```chart
kind: calendar
title: Deploys
y: { label: deploys }
week: sun
from: 2026-11-01
to: 2026-11-28
data: [["2026-11-02", 1], ["2026-11-05", 3], ["2026-11-12", 2], ["2026-11-19", 4], ["2026-11-26", 2]]
```
