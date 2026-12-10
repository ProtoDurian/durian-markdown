# Partition charts through the core (P5)

A funnel that changes in two steps (the bands keep their keys, so they glide):

```chart
kind: funnel
title: Sign-up funnel
data:
  - [Visited, 1000]
  - [Started, 420]
  - [Paid, 90]
steps:
  - title: October
  - title: November
    data:
      - [Visited, 1200]
      - [Started, 560]
      - [Paid, 150]
```

A treemap with two branches (click a branch to open it):

```chart
kind: treemap
title: Where the disk went
y: { label: disk use, format: bytes }
data:
  - name: Media
    children:
      - { name: Videos, value: 412000000000 }
      - { name: Photos, value: 186000000000 }
  - name: Code
    children:
      - { name: Repos, value: 86000000000 }
      - { name: Build cache, value: 88000000000 }
  - { name: Backups, value: 140000000000 }
```
