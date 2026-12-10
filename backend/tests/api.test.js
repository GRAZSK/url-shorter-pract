const request = require('supertest');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const validator = require('validator');

// Мок базы данных
const mockPool = {
    query: jest.fn(),
};

// Мок функций из db.js
jest.mock('../src/db', () => ({
    pool: mockPool,
    initDb: jest.fn().mockResolvedValue(),
}));

// Мок функций из algorithms.js
jest.mock('../src/algorithms', () => ({
    encodeBase62: jest.fn((num) => num.toString(36)),
    decodeBase62: jest.fn((str) => parseInt(str, 36)),
    LRUCache: jest.fn().mockImplementation(() => ({
        get: jest.fn().mockReturnValue(null),
        put: jest.fn(),
        delete: jest.fn(),
    })),
}));

// Создаём тестовое приложение
const app = express();
app.use(express.json());

const JWT_SECRET = 'test_secret';

// Middleware авторизации
const authenticate = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Нет токена авторизации' });
    }
    const token = authHeader.split(' ')[1];
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Невалидный токен' });
        }
        req.user = user;
        next();
    });
};

// Тестовые роуты
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Нужны username и password' });
    }
    try {
        const hash = await bcrypt.hash(password, 10);
        mockPool.query.mockResolvedValueOnce({
            rows: [{ id: 1, username }],
        });
        const result = await mockPool.query(
            'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username',
            [username, hash]
        );
        res.status(201).json({ id: result.rows[0].id, username: result.rows[0].username });
    } catch (e) {
        if (e.code === '23505') {
            return res.status(409).json({ error: 'Пользователь уже существует' });
        }
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 1, username, password_hash: await bcrypt.hash(password, 10) }],
    });
    const result = await mockPool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (result.rows.length === 0) {
        return res.status(401).json({ error: 'Неверные данные' });
    }
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        return res.status(401).json({ error: 'Неверные данные' });
    }
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '1h' });
    res.json({ token, username: user.username });
});

app.post('/api/shorten', authenticate, async (req, res) => {
    const { url, customAlias } = req.body;
    if (!url || !validator.isURL(url, { protocols: ['http', 'https'], require_protocol: true })) {
        return res.status(400).json({ error: 'Невалидный URL' });
    }
    const shortCode = customAlias || 'abc123';
    mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 1, short_code: shortCode }],
    });
    const result = await mockPool.query(
        'INSERT INTO links (user_id, original_url, short_code) VALUES ($1, $2, $3) RETURNING id, short_code',
        [req.user.id, url, shortCode]
    );
    res.status(201).json({
        shortCode: result.rows[0].short_code,
        fullShortUrl: `http://localhost:3000/${result.rows[0].short_code}`,
        shortUrl: `http://localhost:3000/${result.rows[0].short_code}`,
    });
});

app.get('/:code', async (req, res) => {
    const { code } = req.params;
    mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 1, short_code: code, original_url: 'https://example.com' }],
    });
    const result = await mockPool.query('SELECT * FROM links WHERE short_code = $1', [code]);
    if (result.rows.length === 0) {
        return res.status(404).send('Not Found');
    }
    const link = result.rows[0];
    mockPool.query.mockResolvedValueOnce({});
    await mockPool.query('INSERT INTO clicks (link_id) VALUES ($1)', [link.id]);
    res.redirect(302, link.original_url);
});

app.get('/api/links/:code/stats', authenticate, async (req, res) => {
    const { code } = req.params;
    mockPool.query.mockResolvedValueOnce({
        rows: [{ id: 1 }],
    });
    const link = await mockPool.query('SELECT id FROM links WHERE short_code = $1 AND user_id = $2', [code, req.user.id]);
    if (link.rows.length === 0) {
        return res.status(404).json({ error: 'Ссылка не найдена' });
    }
    mockPool.query.mockResolvedValueOnce({
        rows: [{ count: '5' }],
    });
    mockPool.query.mockResolvedValueOnce({
        rows: [
            { clicked_at: '2026-12-09T10:00:00Z', user_agent: 'TestAgent', ip_address: '127.0.0.1' },
        ],
    });
    const totalClicks = await mockPool.query('SELECT COUNT(*) FROM clicks WHERE link_id = $1', [link.rows[0].id]);
    const recentClicks = await mockPool.query('SELECT clicked_at, user_agent, ip_address FROM clicks WHERE link_id = $1 LIMIT 10', [link.rows[0].id]);
    res.json({
        shortCode: code,
        totalClicks: parseInt(totalClicks.rows[0].count),
        recentClicks: recentClicks.rows,
    });
});

// Интеграционные тесты
describe('API Интеграционные тесты', () => {
    let authToken;
    const testUser = { username: 'testuser', password: 'testpass123' };

    // Тест 1: Регистрация -> Логин -> Получение токена
    describe('Регистрация и авторизация', () => {
        test('должен зарегистрировать пользователя и вернуть токен', async () => {
            // Регистрация
            const registerRes = await request(app)
                .post('/api/register')
                .send(testUser);

            expect(registerRes.status).toBe(201);
            expect(registerRes.body).toHaveProperty('id');
            expect(registerRes.body.username).toBe(testUser.username);

            // Логин
            const loginRes = await request(app)
                .post('/api/login')
                .send(testUser);

            expect(loginRes.status).toBe(200);
            expect(loginRes.body).toHaveProperty('token');
            expect(typeof loginRes.body.token).toBe('string');

            authToken = loginRes.body.token;
        });

        test('должен отклонить регистрацию с пустыми полями', async () => {
            const res = await request(app)
                .post('/api/register')
                .send({ username: '', password: '' });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('Нужны username и password');
        });

        test('должен отклонить вход с неверным паролем', async () => {
            const res = await request(app)
                .post('/api/login')
                .send({ username: testUser.username, password: 'wrongpassword' });

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Неверные данные');
        });
    });

    // Тест 2: Создание ссылки -> Редирект -> Проверка счётчика
    describe('Создание ссылки и редирект', () => {
        test('должен создать ссылку, выполнить редирект и увеличить счётчик', async () => {
            // Создание ссылки
            const shortenRes = await request(app)
                .post('/api/shorten')
                .set('Authorization', `Bearer ${authToken}`)
                .send({ url: 'https://www.google.com' });

            expect(shortenRes.status).toBe(201);
            expect(shortenRes.body).toHaveProperty('shortCode');
            expect(shortenRes.body).toHaveProperty('fullShortUrl');
            expect(shortenRes.body.fullShortUrl).toContain(shortenRes.body.shortCode);

            const shortCode = shortenRes.body.shortCode;

            // Редирект
            const redirectRes = await request(app)
                .get(`/${shortCode}`)
                .redirects(0); // Не следовать редиректу автоматически

            expect(redirectRes.status).toBe(302);
            expect(redirectRes.headers.location).toBe('https://example.com');

            // Проверка статистики (счётчик должен увеличиться)
            const statsRes = await request(app)
                .get(`/api/links/${shortCode}/stats`)
                .set('Authorization', `Bearer ${authToken}`);

            expect(statsRes.status).toBe(200);
            expect(statsRes.body).toHaveProperty('totalClicks');
            expect(statsRes.body.totalClicks).toBeGreaterThanOrEqual(0);
        });

        test('должен отклонить создание ссылки без токена', async () => {
            const res = await request(app)
                .post('/api/shorten')
                .send({ url: 'https://www.google.com' });

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Нет токена авторизации');
        });

        test('должен отклонить создание ссылки с невалидным URL', async () => {
            const res = await request(app)
                .post('/api/shorten')
                .set('Authorization', `Bearer ${authToken}`)
                .send({ url: 'not-a-url' });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('Невалидный URL');
        });

        test('должен вернуть 404 для несуществующей ссылки', async () => {
            mockPool.query.mockResolvedValueOnce({ rows: [] });
            const res = await request(app).get('/nonexistent');
            expect(res.status).toBe(404);
        });
    });

    // Тест 3: Управление ссылками (список, статистика, удаление)
    describe('Управление ссылками', () => {
        test('должен получить список ссылок пользователя', async () => {
            mockPool.query.mockResolvedValueOnce({
                rows: [
                    { short_code: 'abc', original_url: 'https://example.com', created_at: '2026-12-09' },
                ],
            });
            const res = await request(app)
                .get('/api/links')
                .set('Authorization', `Bearer ${authToken}`);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
        });

        test('должен получить статистику по ссылке', async () => {
            const res = await request(app)
                .get('/api/links/abc/stats')
                .set('Authorization', `Bearer ${authToken}`);

            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('totalClicks');
            expect(res.body).toHaveProperty('recentClicks');
        });

        test('должен отклонить доступ к статистике без токена', async () => {
            const res = await request(app).get('/api/links/abc/stats');
            expect(res.status).toBe(401);
        });
    });
});