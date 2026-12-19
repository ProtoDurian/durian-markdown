# Start the server

```ts
export function start(port: number) {
  const host = "0.0.0.0";
  const server = listen(host, port);
  server.on("error", fail);
  log(`listening on ${host}:${port}`);
  return server;
}
```

Call it once at boot.
