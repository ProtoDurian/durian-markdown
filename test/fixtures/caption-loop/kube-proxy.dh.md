---
title: kube-proxy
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

## Animation: a packet through kube-proxy

Two nodes and the VPC under them, drawn flat so every word reads: each node shows its pods, its kernel and its network card, and every step is drawn at one fixed place. `layout=row` puts the nodes side by side with the VPC between them; on a phone they stack, node 1 above the VPC above node 2. The call takes the real path: the frontend's veth, node 1's kernel, where a rule kube-proxy wrote rewrites the service's virtual IP to one pod's IP (kube-proxy itself never carries the packet), node 1's network card, the VPC, node 2's network card and kernel, web-2's veth. The reply comes back the same way, and node 1's conntrack undoes the rewrite.

**Shows:** `layout=row`: two nodes and the VPC drawn flat, with a packet's real path in 23 steps.

```animation layout=row
layout: graph
role node c6: nodes
role pod c1: pods
role kp c2: kube-proxy
role kern c3: node kernels
role net c4: network cards and the VPC
legacy-layout: row
node n1 [graph box group] note="node IP 198.51.100.21" legacy-layout="column": node 1
  pod n1p [graph box group] legacy-layout="row"
    pod fe [box] note="a pod; pod IP 198.51.100.4": frontend
    kp kp1 [box] note="runs on every node; watches the API for services and their pods, and writes the rules. It never carries a packet": kube-proxy
  kern n1k [graph box group] legacy-layout="row": kernel
    kern v1 [box] size="s" note="the frontend's veth: a cable with one end in the pod and one in the node": veth
    kern r1 [box] size="s" note="the iptables rules kube-proxy wrote: every packet to 192.0.2.10 meets them": rules
    kern ct1 [box] size="s" note="remembers each rewrite, to undo it on the reply": conntrack
  net e1 [box] note="eth0, node 1's network card": network card
net vr [box] note="the network under the cluster. Its route table: 198.51.100.0/24 is local. With AWS's VPC CNI, web-2's IP 198.51.100.7 is a second address of node 2's network card": VPC
node n2 [graph box group] note="node IP 198.51.100.22" legacy-layout="column": node 2
  pod n2p [graph box group] legacy-layout="row"
    pod w2 [box] note="a pod of the service web; pod IP 198.51.100.7": web-2
    kp kp2 [box] note="the same on every node": kube-proxy
  kern n2k [graph box group] legacy-layout="row": kernel
    kern v2 [box] size="s" note="web-2's veth": veth
    kern rt2 [box] size="s" note="198.51.100.7 is a pod on this node: through web-2's veth": routes
  net e2 [box] note="eth0, node 2's network card": network card
e1 -> vr
vr -> e2
@step Two nodes and the VPC, the network under them.
@step On each node\: its pods at the top, its kernel, and its network card at the bottom, where packets leave and enter the node.
@step kube-proxy runs on every node. It watches the API for the service web and writes rules into the kernel's iptables. It never carries a packet.
light kp1
@step The frontend calls the service web at 192.0.2.10. No pod and no machine has that address: it lives only in rules.
light fe
@step The packet leaves the frontend through its veth, into node 1's kernel.
fe -> v1
@step In node 1's kernel it meets the rules kube-proxy wrote. kube-proxy itself never touches the packet.
hide fe->v1
v1 -> r1: to 192.0.2.10
@step A rule picks one of the service's pods at random, web-2, and rewrites the destination to its IP.
hide v1->r1
say r1 above: → 198.51.100.7
light r1
@step conntrack writes the rewrite down, so the reply can be undone later.
say ct1 above: 192.0.2.10 → 198.51.100.7
light ct1
@step 198.51.100.7 is not on node 1, so node 1's kernel routes the packet out of its own network card.
r1 -> e1
@step The packet enters the VPC. Its route table knows 198.51.100.7: on AWS's VPC CNI, it is an address of node 2's network card.
hide r1->e1
e1 -> vr: to 198.51.100.7
say vr above: 198.51.100.7 → node 2
@step The VPC delivers it to node 2's network card. No tunnel and no rewrite on the way.
vr -> e2
@step Node 2's kernel looks up its routes\: 198.51.100.7 is a pod on this node.
e2 -> rt2
@step The route sends it into web-2's veth.
hide e2->rt2
rt2 -> v2
@step Through the veth into web-2. No second rewrite\: the address is already a pod's.
hide rt2->v2
v2 -> w2
@step web-2 answers from 198.51.100.7, back into its veth.
hide v2->w2
w2 -> v2
@step Into node 2's kernel, which routes the reply toward 198.51.100.4.
hide w2->v2
v2 -> rt2: 200 OK
@step Out of node 2's network card.
hide v2->rt2
rt2 -> e2
@step Into the VPC\: 198.51.100.4 is an address of node 1's network card.
hide rt2->e2
e2 -> vr: 200 OK
@step The VPC delivers it to node 1's network card.
hide e2->vr
vr -> e1: 200 OK
@step Into node 1's kernel, where conntrack knows this reply: it belongs to the rewrite it wrote down.
hide vr->e1
e1 -> ct1
@step conntrack undoes the rewrite\: the source 198.51.100.7 becomes 192.0.2.10 again.
hide e1->ct1
light ct1
@step Out of node 1's kernel into the frontend's veth.
ct1 -> v1: from 192.0.2.10
@step Into the frontend, which sees the service answer. Other networks under a cluster do the middle hop another way: a routed CNI has a route "node 2's pod range → node 2"; an overlay wraps the packet from node IP to node IP. The kube-proxy part stays the same.
hide ct1->v1
v1 -> fe
```

:::llm
Animation, 23 steps, flat. Node 1 (frontend pod 198.51.100.4, kube-proxy; kernel with the frontend's veth, the iptables rules, conntrack; network card), the VPC, node 2 (web-2 198.51.100.7, kube-proxy; kernel with web-2's veth and routes; network card). kube-proxy only writes the rules.

1. to 4. The nodes and the VPC; kube-proxy writes rules on every node; the frontend calls the service at 192.0.2.10, a virtual IP.
5. to 9. Veth, node 1's kernel: a rule rewrites the destination to 198.51.100.7, conntrack writes the rewrite down, node 1 routes it out of its card.
10. to 14. The VPC (AWS VPC CNI: the IP belongs to node 2's card) delivers it; node 2's kernel routes it through the veth into web-2. No second rewrite.
15. to 23. The reply comes back the same hops; node 1's conntrack restores the source 192.0.2.10. A routed CNI or an overlay would do the middle hop instead.
:::
