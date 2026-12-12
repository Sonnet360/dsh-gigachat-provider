# dsh-gigachat-provider

**GigaChat (Sber) inside DeepSeek Harness.** The plugin runs a local OpenAI-compatible gateway and refreshes the GigaChat OAuth token for you, so you never paste a 30-minute token by hand.

## Why

GigaChat is not a plain OpenAI endpoint: it needs a short-lived OAuth token and hosts signed by the Russian Trusted Root CA. This plugin keeps the token fresh and proxies OpenAI chat requests to GigaChat.

## Install

```bash
dsh plugin --profile desktop add github:Aeroflot2021/dsh-gigachat-provider
```

## Setup

1. Create `client_id` / `client_secret` in the GigaChat developer portal (scope `GIGACHAT_API_PERS`).
2. `setx GIGACHAT_CLIENT_ID "..."` and `setx GIGACHAT_CLIENT_SECRET "..."`, then restart DSH.
3. Add a provider entry to `~/.dsh/profiles/desktop/cordis.patch.yml` inside `llm-pi-ai` → `providers`:

```yaml
      gigachat:
        displayName: GigaChat (Sber)
        apiKeyEnv: GIGACHAT_LOCAL_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:17801/v1
        models:
          - id: GigaChat
            name: GigaChat 2 Lite
```

4. Set `GIGACHAT_LOCAL_KEY` to any placeholder (`local`) — the gateway swaps in the real Bearer token.
5. Restart DSH and pick a GigaChat model.

## Check

```bash
curl http://127.0.0.1:17801/health
```

`configured: false` means the client id/secret are missing; `ok: false` with an `error` usually means a wrong scope or secret.

## Config

| Key | Default | Meaning |
|---|---|---|
| `proxyPort` | `17801` | Local gateway port |
| `scope` | `GIGACHAT_API_PERS` | OAuth scope |
| `models` | GigaChat / -Pro / -Max | Models listed by `/v1/models` |

## Limits

TLS to Sber hosts skips CA verification (`rejectUnauthorized: false`) so the plugin works out of the box; traffic is still HTTPS and never leaves `127.0.0.1` → GigaChat.

## License

MIT.
