# A CDN miss, then a hit

```animation
person u1 "user 1"
group edge "CDN edge" layout=row
cylinder origin "origin server" note="holds the original file"
u1 <-> edge
edge <-> origin
@step User 1 asks the CDN edge for logo.png.
send "GET logo.png" u1 -> edge
@step The edge has no copy: a miss.
say edge: Miss!
highlight edge tone=warn
@step The edge fetches the file from the origin server.
send "GET logo.png" edge -> origin
```

The second request is a hit.
