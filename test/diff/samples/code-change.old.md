# Start the server

```ts
export function start(port: number) {
  const host = "localhost";
  const server = listen(host, port);
  log(`listening on ${host}:${port}`);
  return server;
}
```

Call it once at boot.
