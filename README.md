# dsh-gigachat-provider

**GigaChat (Сбер) и российские модели внутри DeepSeek Harness.** Плагин поднимает локальный OpenAI-совместимый шлюз и сам обновляет OAuth-токен GigaChat — вставлять руками токен каждые 30 минут не нужно.

Первый и единственный плагин для GigaChat/YandexGPT в маркете DSH: 15 449 плагинов, и ни одного для российских моделей.

## Зачем

- DeepSeek Harness умеет любой OpenAI-совместимый API, но GigaChat требует OAuth-токен, который живёт 30 минут, и российский корневой сертификат.
- Этот плагин берёт это на себя: держит токен свежим и проксирует OpenAI-формат на GigaChat API.

## Установка

```bash
dsh plugin --profile desktop add github:Aeroflot2021/dsh-gigachat-provider
```

Или в **Plugin Market** → поиск «gigachat».

## Настройка

1. Получите `client_id` и `client_secret` в [личном кабинете GigaChat](https://developers.sber.ru/portal/products/gigachat) (scope `GIGACHAT_API_PERS` для физлиц, `GIGACHAT_API_B2B` для юрлиц).
2. Задайте переменные окружения и перезапустите DSH:

```powershell
setx GIGACHAT_CLIENT_ID "ваш-client-id"
setx GIGACHAT_CLIENT_SECRET "ваш-client-secret"
```

3. Добавьте провайдера в `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml` (в существующий блок `llm-pi-ai` → `providers`, рядом с другими провайдерами):

```yaml
      gigachat:
        displayName: GigaChat (Sber)
        apiKeyEnv: GIGACHAT_LOCAL_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:17801/v1
        models:
          - id: GigaChat
            name: GigaChat 2 Lite
            contextWindow: 131072
          - id: GigaChat-Pro
            name: GigaChat 2 Pro
            contextWindow: 131072
          - id: GigaChat-Max
            name: GigaChat 2 Max
            contextWindow: 131072
```

4. Пропишите любой ключ (например `local`) в переменную `GIGACHAT_LOCAL_KEY` — шлюз сам подставит настоящий Bearer-токен.
5. Перезапустите DSH и выберите модель **GigaChat** в списке моделей.

## Проверка

```bash
curl http://127.0.0.1:17801/health
# {"ok":true,"expiresAt":"...","configured":true,"error":null,...}
```

- `configured: false` — не заданы `GIGACHAT_CLIENT_ID` / `GIGACHAT_CLIENT_SECRET`.
- `ok: false` при `configured: true` — посмотрите `error`: чаще всего неверный scope или секрет.

## Как это работает

| Шаг | Что делает плагин |
|---|---|
| 1 | POST на `ngw.devices.sberbank.ru/api/v2/oauth` с `Basic client_id:client_secret`, получает `access_token` на 30 минут |
| 2 | Обновляет токен за 5 минут до истечения |
| 3 | Слушает `127.0.0.1:17801/v1/chat/completions` и передаёт запрос в `gigachat.devices.sberbank.ru/api/v1/chat/completions` с `Bearer`-токеном |
| 4 | Стриминг (`stream: true`) проходит как есть, SSE не буферизуется |

Трафик ходит только на `127.0.0.1` между DSH и шлюзом; ключи в интернет не уходят.

## Конфигурация

| Ключ | По умолчанию | Описание |
|---|---|---|
| `proxyPort` | `17801` | Порт локального шлюза |
| `scope` | `GIGACHAT_API_PERS` | Scope OAuth (`GIGACHAT_API_B2B`, `GIGACHAT_API_CORP`) |
| `clientId` / `clientSecret` | — | Можно задать в конфиге вместо переменных окружения |
| `models` | GigaChat / -Pro / -Max | Список моделей для `/v1/models` |

## Модели

- `GigaChat` — лёгкая, для чата и рутинных задач;
- `GigaChat-Pro` — баланс качества и цены;
- `GigaChat-Max` — максимум качества.

## Ограничения

- TLS к хостам Сбера проверяется без российского корневого сертификата (`rejectUnauthorized: false`) — это осознанный компромисс, чтобы плагин работал «из коробки». Трафик идёт только по HTTPS.
- Токен живёт в памяти процесса, на диск не пишется.
- YandexGPT пока не поддержан: у него другой протокол (`foundationModels/v1/completion`) — в планах.

## Лицензия

MIT. Сделано для русскоязычного сообщества DeepSeek Harness.

---

**Смотрите также:** [dsh-market-ru](https://github.com/Sonnet360/dsh-market-ru) — русский Plugin Market для DeepSeek Harness: перевод каталога, русский поиск, словарь и проверка безопасности ([сайт](https://sonnet360.github.io/market-ru/)).
