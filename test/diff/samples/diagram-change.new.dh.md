# Orders

How an order moves:

```state title="An order"
[start] -> cart
cart -> paying "check out"
paying -> paid "card accepted"
paying -> cart "card declined"
paid -> shipped "ship"
shipped -> [end]
```

Every order ends shipped.
