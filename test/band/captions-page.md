---
title: Captions in the frame
format: 12
---

An animation.

```animation
layout: graph
plain a: Client
plain b: Server
plain c: Database
a -> b
b -> c
@step Ask: The client sends a request to the server.
light a
@step Query: The server asks the database for the rows it needs.
light b
@step Answer: The database returns the rows and the server replies.
light c
```

A state diagram.

```state title="An order"
[start] -> cart
cart -> paying "check out"
paying -> [end]
@step A shopper fills the cart.
at cart
@step They check out.
fire check out
```

A sequence.

```sequence
participant a "Client"
participant b "Server"
@step The client calls the server.
a -> b: request
@step The server answers the client.
b --> a: reply
```
