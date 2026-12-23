---
title: cluster-3d
roles:
  client: c1
  server: c2
  store: c3
  job: c4
  cache: c5
  ops: c6
  plain: c0
format: 12
---

## 3D: Kubernetes, cluster to container

Write 3d only when the scene makes sense only as levels you open one by one; the stage then has no 2D button.

Boxes inside boxes: a cluster box holds node boxes, a node holds pod boxes, a pod holds its containers. This is a tree that only works in 3D, so the fence says `3d only` and the stage has no 2D button. Every level starts `closed=hidden`: nothing inside it is drawn until `zoom into` opens it, so each step talks about one level and the smaller boxes stay out of the way. Zooms nest (`zoom into n1`, then `zoom into p2`), and each zoom pulls the box it opens up out of the one that holds it (`lift n1`, then `lift p2`: lifts nest too). `lift k3` pulls redis up out of its pod to focus on it, `put back` sets it down again, and `zoom out` and `zoom out all` close the levels one at a time or all at once, putting each box back where it was. While a step plays, only the labels of what it touches show: here, redis alone as the camera flies to it.

**Shows:** `3d only`, `closed="hidden"`, `zoom into` and `lift`: boxes you open one level at a time.

```animation 3d only
layout: graph
ops c [box group]: cluster
  ops n1 [box group hidden-inside] closed="hidden" note="a machine; its kubelet runs the pods it is given": node 1
    server p1 [box group hidden-inside] closed="hidden": web-1
      client k1 [box]: nginx
      client k2 [box]: log agent
    server p2 [box group hidden-inside] closed="hidden" note="the unit the scheduler places; its containers share one network address": cache-1
      client k3 [box]: redis
      client k3b [box]: redis
  ops n2 [box group hidden-inside] closed="hidden": node 2
    server p3 [box group hidden-inside] closed="hidden": web-2
      client k4 [box]: nginx
      client k5 [box]: log agent
@step One cluster box holds two node boxes. What runs on the nodes is hidden: at this level we talk about machines.
camera all
@step Zoom into node 1\: it rises out of the cluster, and its pod boxes appear, web-1 and cache-1. Node 2 fades.
zoom into n1
lift n1
camera n1
@step Zoom into cache-1\: it rises out of node 1, its box opens, and its one container shows, redis.
zoom into p2
lift p2
camera p2
@step Pull redis up out of its pod to focus on it. While the camera flies in, only its label shows.
lift k3
camera k3
@step The redis container crashes.
set k3 down=yes
light k3
tone k3 bad
@step The kubelet on node 1 starts it again, back in the same pod. Pod and node stay as they were.
tone k3 off
put back k3
hide k3
tone k3b good
show k3b
camera p2
@step Zoom out to node 1\: cache-1 settles back into the node and closes again; its container hides.
zoom out
@step Zoom out all the way\: node 1 settles back into the cluster. The smaller boxes hide: back to machines.
zoom out all
```
