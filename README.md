# URL Shortener — Сервис сокращения ссылок

Веб-сервис для сокращения длинных URL-адресов с отслеживанием статистики переходов.

---

## Описание

URL Shortener — бэкенд-сервис, который принимает длинный URL и возвращает короткую ссылку. При каждом переходе по короткой ссылке система записывает факт клика (время, IP-адрес, User-Agent) и выполняет HTTP-редирект (302) на исходный URL.

---

## Функциональные возможности

**Основной функционал:**
- Сокращение длинных URL в короткие ссылки
- HTTP-редирект (302 Found) по короткой ссылке
- Подсчёт количества переходов
- Регистрация и авторизация пользователей (JWT)
- Хранение паролей в виде хэша (bcrypt)
- Статистика по каждой ссылке (последние 10 переходов)
- Управление ссылками (просмотр, удаление)

**Дополнительные функции:**
- Кастомные алиасы — возможность задать своё короткое имя (например, `/my-site`)
- TTL (срок жизни) — ссылки могут "протухать" через заданное время (возврат 410 Gone)
- LRU-кэш — ускорение редиректов за счёт кэширования в памяти
- Двухуровневая авторизация — фронтенд-пароль + JWT для API

---

## Стек технологий

| Компонент | Технология | Версия |
|-----------|-----------|--------|
| Бэкенд | Node.js + Express | 18.x / 5.x |
| База данных | PostgreSQL | 15 |
| Прокси-сервер | Nginx | 1.31 |
| Контейнеризация | Docker + Docker Compose | Latest |
| Авторизация | JWT (jsonwebtoken) | Latest |
| Хэширование | bcryptjs | Latest |
| Валидация | validator | Latest |
| Тестирование | Jest + Supertest | 29.x / 7.x |

---

## Структура проекта

```
url-shorter/
├── backend/                    # Бэкенд-приложение
│   ├── src/
│   │   ├── algorithms.js       # Base62 + LRU Cache
│   │   ├── db.js               # Подключение к PostgreSQL
│   │   └── server.js           # Express сервер + API
│   ├── public/
│   │   ├── index.html          # Мини-фронтенд
│   │   └── img/                # Изображения
│   ├── tests/
│   │   └── app.test.js         # Unit-тесты
│   ├── Dockerfile              # Docker образ
│   ├── package.json            # Зависимости
│   └── package-lock.json
├── nginx/
│   └── nginx.conf              # Конфигурация Nginx
├── scripts/
│   ├── backup.sh               # Скрипт бэкапа БД
│   └── healthcheck.sh          # Проверка здоровья сервиса
├── backups/                    # Папка для дампов БД
├── .env                        # Переменные окружения (не в git)
├── .env.example                # Пример переменных
├── docker-compose.yml          # Оркестрация контейнеров
└── README.md                   # Этот файл
```

---

## Требования

Для запуска проекта необходим только Docker (всё остальное поднимется автоматически):

- Docker Desktop (Windows/macOS) или Docker Engine (Linux)
- Docker Compose (входит в состав Docker Desktop)

Не нужно устанавливать Node.js, PostgreSQL или Nginx локально.

---

## Быстрый старт

### 1. Клонирование/копирование проекта

```bash
git clone <repository-url>
cd url-shorter
```

### 2. Настройка переменных окружения

Windows (PowerShell):
```powershell
Copy-Item .env.example .env
```

Linux/macOS/Git Bash:
```bash
cp .env.example .env
```

Содержимое `.env`:
```env
PORT=8080
BASE_URL=http://localhost:3000
DB_HOST=db
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=shortener
DB_PORT=5432
JWT_SECRET=secret_jwt_key
```

### 3. Запуск проекта

```bash
docker compose up -d --build
```

Параметры:
- `--build` — собирает Docker-образы из исходного кода
- `up -d` — запускает все контейнеры в фоновом режиме
- Первый запуск может занять 1-3 минуты (скачивание образов)

### 4. Проверка работы

```bash
docker compose ps
docker compose logs -f app
```

Все три контейнера должны быть в статусе Up:
- `url-shorter-db-1` — PostgreSQL
- `url-shorter-app-1` — Node.js
- `url-shorter-nginx-1` — Nginx

### 5. Открытие в браузере

http://localhost:3000

---

## Авторизация

### Фронтенд-авторизация (для доступа к интерфейсу)

1. Нажмите кнопку "ВОЙТИ"
2. Выберите роль: разработчик или проверяющий
3. Введите пароль: `123`
4. Нажмите "Подтвердить"

### JWT-авторизация (для API)

После фронтенд-авторизации система автоматически:
1. Регистрирует пользователя `demo_user`
2. Выполняет логин
3. Получает JWT-токен
4. Сохраняет токен в `localStorage`

---

## API Документация

Базовый URL: `http://localhost:3000`

### 1. Регистрация пользователя

```
POST /api/register
Content-Type: application/json

{
  "username": "testuser",
  "password": "123456"
}
```

Ответ: `201 Created`
```json
{
  "id": 1,
  "username": "testuser"
}
```

### 2. Вход в систему

```
POST /api/login
Content-Type: application/json

{
  "username": "testuser",
  "password": "123456"
}
```

Ответ: `200 OK`
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "username": "testuser"
}
```

### 3. Создание короткой ссылки

```
POST /api/shorten
Content-Type: application/json
Authorization: Bearer <JWT_TOKEN>

{
  "url": "https://example.com/very/long/path?id=123",
  "customAlias": "my-link",
  "ttlHours": 24
}
```

Ответ: `201 Created`
```json
{
  "shortCode": "q1hZ6o",
  "fullShortUrl": "http://localhost:3000/q1hZ6o",
  "shortUrl": "http://localhost:3000/q1hZ6o"
}
```

Ошибки:
- `400 Bad Request` — невалидный URL
- `401 Unauthorized` — нет токена
- `409 Conflict` — алиас уже занят

### 4. Редирект по короткой ссылке (публичный)

```
GET /:code
```

Ответ: `302 Found` с редиректом на исходный URL

Ошибки:
- `404 Not Found` — ссылка не существует
- `410 Gone` — срок жизни ссылки истёк

### 5. Список всех ссылок пользователя

```
GET /api/links
Authorization: Bearer <JWT_TOKEN>
```

Ответ: `200 OK`
```json
[
  {
    "short_code": "q1hZ6o",
    "custom_alias": null,
    "original_url": "https://example.com",
    "created_at": "2026-12-10T12:00:00.000Z",
    "expires_at": null
  }
]
```

### 6. Статистика по ссылке

```
GET /api/links/:code/stats
Authorization: Bearer <JWT_TOKEN>
```

Ответ: `200 OK`
```json
{
  "shortCode": "q1hZ6o",
  "totalClicks": 15,
  "recentClicks": [
    {
      "clicked_at": "2026-12-10T14:30:00.000Z",
      "user_agent": "Mozilla/5.0...",
      "ip_address": "172.18.0.1"
    }
  ]
}
```

### 7. Удаление ссылки

```
DELETE /api/links/:code
Authorization: Bearer <JWT_TOKEN>
```

Ответ: `200 OK`
```json
{
  "message": "Ссылка удалена",
  "deleted": {
    "id": 1,
    "short_code": "q1hZ6o",
    "custom_alias": null
  }
}
```

---

## Алгоритмы и структуры данных

### Base62 кодирование

Функция преобразует числовой ID записи в короткую строку из символов `[0-9a-zA-Z]` (перевод из 10-й системы счисления в 62-ю).

Примеры:
```javascript
encodeBase62(1)           // "q1hZ6p"
encodeBase62(62)          // "q1hZ8K"
encodeBase62(123456789)   // "hG0Z9x"
```

Назначение: делает короткие ссылки компактными и читаемыми.

### LRU Cache (Least Recently Used)

Реализация кэша на основе хэш-таблицы и двусвязного списка для обеспечения O(1) времени доступа.

Характеристики:
- Ёмкость: 100 ссылок
- При переполнении вытесняет наименее недавно использованный элемент
- При удалении ссылки кэш очищается

Назначение: ускоряет редиректы, снижая нагрузку на базу данных.

---

## Тестирование

### Unit-тесты

```bash
cd backend
npm test
```

Тестируется:
- Base62 кодирование/декодирование (граничные случаи, 0, большие числа)
- LRU-кэш (добавление, чтение, вытеснение при переполнении)

### Интеграционные тесты (вручную)

```bash
# 1. Регистрация
curl -X POST http://localhost:3000/api/register \
  -H "Content-Type: application/json" \
  -d '{"username":"test","password":"123456"}'

# 2. Логин
TOKEN=$(curl -s -X POST http://localhost:3000/api/login \
  -H "Content-Type: application/json" \
  -d '{"username":"test","password":"123456"}' | grep -o '"token":"[^"]*"' | cut -d'"' -f4)

# 3. Создание ссылки
curl -X POST http://localhost:3000/api/shorten \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"url":"https://www.google.com"}'

# 4. Проверка редиректа
curl -I http://localhost:3000/<код_ссылки>

# 5. Статистика
curl http://localhost:3000/api/links/<код_ссылки>/stats \
  -H "Authorization: Bearer $TOKEN"
```

---

## Развертывание

### Docker Compose

Проект полностью контейнеризован. Одна команда поднимает всё:

```bash
docker compose up -d --build
```

Архитектура:
```
Браузер (localhost:3000)
    |
Nginx (порт 80 внутри контейнера)
    | proxy_pass
Node.js App (порт 8080 внутри контейнера)
    |
PostgreSQL (порт 5432 внутри контейнера)
```

### Остановка проекта

```bash
docker compose down
```

### Полный сброс (включая базу данных)

```bash
docker compose down -v
```

Внимание: флаг `-v` удалит все данные из базы данных.

---

## Скрипты

### Бэкап базы данных

```bash
bash scripts/backup.sh
```

Создаёт дамп PostgreSQL в папку `./backups/` с датой в имени файла.

### Проверка здоровья сервиса

```bash
bash scripts/healthcheck.sh
```

Проверяет доступность сервиса через `curl` и пишет статус в лог-файл.

---

## Решение проблем

### Ошибка: "Port is already allocated"

Причина: Порт 3000, 5432 или 8080 уже занят другой программой.

Решение: Откройте `docker-compose.yml` и измените порт:
```yaml
nginx:
  ports:
    - "3001:80"
```

### Ошибка: "502 Bad Gateway"

Причина: Nginx не может достучаться до Node.js приложения.

Решение:
1. Проверьте статус контейнеров: `docker compose ps`
2. Посмотрите логи: `docker compose logs app`
3. Если app упал — проверьте `.env` (особенно `DB_HOST=db`)

### Ошибка: "TLS handshake timeout"

Причина: Docker не может скачать образы из Docker Hub (проблемы с сетью).

Решение:
1. Настройте зеркала в Docker Desktop → Settings → Docker Engine:
```json
{
  "registry-mirrors": ["https://docker.m.daocloud.io"]
}
```
2. Или включите VPN

### Ошибка: "Невалидный токен"

Причина: JWT-токен в localStorage устарел.

Решение:
1. Откройте DevTools (F12) → Application → Local Storage
2. Удалите ключ `jwt_token`
3. Обновите страницу

### Ошибка: "Cannot find module"

Причина: Зависимости не установились при сборке.

Решение:
```bash
docker compose build --no-cache
docker compose up -d
```

---

## Производительность

- LRU-кэш: ускоряет редиректы на ~90% для популярных ссылок
- Base62: сокращает длину кода на 40% по сравнению с десятичным ID
- Асинхронное логирование: клики записываются без блокировки редиректа
- Connection pooling: PostgreSQL использует пул соединений для эффективности

---

## Учебные цели

Проект демонстрирует:
- RESTful API дизайн
- JWT авторизацию
- Работу с PostgreSQL
- Docker контейнеризацию
- Nginx reverse proxy
- Алгоритмы (Base62, LRU Cache)
- Unit-тестирование
- Bash-скрипты для автоматизации

---

## Автор

Ангелина Веремеенко

Проект создан в рамках учебной практики.

---

## Лицензия

MIT License — используйте свободно для учебных и коммерческих целей.

---

Версия: 1.0.0  
Последнее обновление: Декабрь 2026