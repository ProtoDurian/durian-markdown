---
title: mesh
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

## Animation: a service mesh

Each pod holds its app and a sidecar proxy, on two nodes with the network under them; the control plane, a pod of its own on node 1, pushes config to the proxies. A `send` shows its movement as a small token (the default), as an arrow that draws itself from source to target (`send arrow`), or both (`send both`); an LLM reads each the same way, as `a -> b: label` under the step. `family app "apps"` names a family in the setup and `is=app` gives a thing, a connector or a send its colour: each family gets one colour from a fixed palette (a soft fill, a line, an ink for words), the same on every shape, arrow, token and chip, in light and dark, with a legend above the stage. A send takes the colour of the thing it starts from.

**Shows:** Sidecar proxies on two nodes; `send` as a token, `send arrow` and `send both`.

```animation layout=row
layout: graph
role node c6: nodes
role pod c5: pods
role app c1: apps
role proxy c2: sidecar proxies
role net c3: network cards and the network
role ctl c4: control plane
legacy-layout: row
node n1 [graph box group] note="node IP 198.51.100.21" legacy-layout="column": node 1
  ctl cp [box group]: control plane
    ctl cfg [box] note="holds the mesh's rules and pushes them to the proxies; it runs in a pod of its own, here on node 1": mesh config
  pod pa [graph box group] legacy-layout="row": pod: orders
    app a [box]: orders app
    proxy pxa [box] note="the orders pod's sidecar; pod IP 198.51.100.4": proxy
  net e1 [box] note="eth0, node 1's network card": network card
net net [box] note="the network under the cluster: it carries the bytes from node to node and only ever sees them encrypted": the network
node n2 [graph box group] note="node IP 198.51.100.22" legacy-layout="column": node 2
  net e2 [box] note="eth0, node 2's network card": network card
  pod pb [graph box group] legacy-layout="row": pod: payments
    proxy pxb [box] note="the payments pod's sidecar; pod IP 198.51.100.7": proxy
    app b [box]: payments app
e1 -> net
net -> e2
@step Each pod runs its app and a sidecar proxy. The app talks only to its own proxy: pay order 7.
a -> pxa
@step The orders proxy encrypts the call with mutual TLS and sends it from its pod's IP, out through node 1's network card.
hide a->pxa
pxa -> e1: encrypted
@step The network under the cluster carries the encrypted bytes toward node 2. It cannot read them.
hide pxa->e1
e1 -> net: encrypted
@step It delivers them to node 2's network card.
net -> e2
@step Node 2 hands them to the payments proxy, which decrypts the call. Each side has proved who it is.
e2 -> pxb: pay order 7
@step The payments proxy hands "pay order 7" to its app. Neither app sees the encryption.
hide e2->pxb
pxb -> b
@step The control plane pushes a new rule to the orders proxy: retry twice. No app changes.
hide pxb->b
cfg -> pxa: retry: 2
say pxa: retries twice on failure
@step A call fails once at the payments app.
hide cfg->pxa
light b
tone b bad
say b: failed once
@step The orders proxy retries by itself, out through node 1's card again.
tone b off
pxa -> e1: retry
@step Across the network, still encrypted.
hide pxa->e1
e1 -> net: retry
@step Into node 2's card.
net -> e2: retry
@step To the payments proxy, which decrypts it.
e2 -> pxb
@step This time the payments app takes the call.
hide e2->pxb
pxb -> b
```

:::llm
Animation, 13 steps, flat. Node 1 (the control plane's mesh config; pod orders: the orders app and its proxy; node 1's network card), the network under the cluster, node 2 (pod payments: its proxy and the payments app; node 2's network card).

1. to 6. The orders app calls its own proxy; the proxy encrypts the call with mutual TLS and sends it out of node 1's card, across the network, into node 2's card, to the payments proxy, which decrypts it and hands it to its app.
7. The control plane pushes "retry twice" to the orders proxy. No app changes.
8. A call fails once at the payments app.
9. to 13. The orders proxy retries by itself on the same path; the payments app takes the second try.
:::
