const express = require('express');
const path = require('path');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const validator = require('validator');
const { pool, initDb } = require('./db');
const { encodeBase62, decodeBase62, LRUCache } = require('./algorithms');
require('dotenv').config();

const app = express();


// 1. MIDDLEWARE (сначала JSON и CORS)

app.use(express.json());
app.use(cors());


// 2. LRU КЭШ (на 100 ссылок)

const cache = new LRUCache(100);


// 3. КОНФИГУРАЦИЯ JWT

const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

// 4. MIDDLEWARE АВТОРИЗАЦИИ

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


// 5. API РОУТЫ (ОБЯЗАТЕЛЬНО ДО СТАТИКИ!)

app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Нужны username и password' });
    }
    try {
        const hash = await bcrypt.hash(password, 10);
        const result = await pool.query(
            'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username',
            [username, hash]
        );
        res.status(201).json({ id: result.rows[0].id, username: result.rows[0].username });
    } catch (e) {
        if (e.code === '23505') {
            return res.status(409).json({ error: 'Пользователь уже существует' });
        }
        console.error('Ошибка регистрации:', e);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

//  Логин
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Нужны username и password' });
    }
    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Неверные данные' });
        }
        const user = result.rows[0];
        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
            return res.status(401).json({ error: 'Неверные данные' });
        }
        const token = jwt.sign(
            { id: user.id, username: user.username },
            JWT_SECRET,
            { expiresIn: '24h' }
        );
        res.json({ token, username: user.username });
    } catch (e) {
        console.error('Ошибка логина:', e);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Создание короткой ссылки (только для авторизованных)
app.post('/api/shorten', authenticate, async (req, res) => {
    const { url, customAlias, ttlHours } = req.body;

    if (!url || !validator.isURL(url, { protocols: ['http', 'https'], require_protocol: true })) {
    return res.status(400).json({ error: 'Невалидный URL' });
}

    let shortCode = customAlias;

    try {
        // Если кастомный алиас не задан — генерируем через Base62
        if (!shortCode) {
            const idRes = await pool.query('SELECT COALESCE(MAX(id), 0) + 1 as next_id FROM links');
            shortCode = encodeBase62(idRes.rows[0].next_id);
        } else {
            // Валидация кастомного алиаса (только буквы, цифры, дефис, подчёркивание)
            if (!/^[a-zA-Z0-9_-]+$/.test(shortCode)) {
                return res.status(400).json({ error: 'Алиас может содержать только буквы, цифры, - и _' });
            }
        }

        const expiresAt = ttlHours
            ? new Date(Date.now() + ttlHours * 3600 * 1000)
            : null;

        const result = await pool.query(
            `INSERT INTO links 
             (user_id, original_url, short_code, custom_alias, expires_at) 
             VALUES ($1, $2, $3, $4, $5) 
             RETURNING id, short_code`,
            [req.user.id, url, shortCode, customAlias || null, expiresAt]
        );

        const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
        const fullShortUrl = `${baseUrl}/${shortCode}`;

        res.status(201).json({
            shortCode,
            fullShortUrl,
            shortUrl: fullShortUrl 
        });
    } catch (e) {
        if (e.code === '23505') {
            return res.status(409).json({ error: 'Алиас уже занят' });
        }
        console.error('Ошибка создания ссылки:', e);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

//  Список всех ссылок текущего пользователя
app.get('/api/links', authenticate, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT short_code, custom_alias, original_url, created_at, expires_at 
             FROM links 
             WHERE user_id = $1 
             ORDER BY created_at DESC`,
            [req.user.id]
        );
        res.json(result.rows);
    } catch (e) {
        console.error('Ошибка получения списка ссылок:', e);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

//  Статистика по ссылке 
app.get('/api/links/:code/stats', authenticate, async (req, res) => {
    const { code } = req.params;
    try {
        const link = await pool.query(
            `SELECT id FROM links 
             WHERE (short_code = $1 OR custom_alias = $1) 
             AND user_id = $2`,
            [code, req.user.id]
        );
        if (link.rows.length === 0) {
            return res.status(404).json({ error: 'Ссылка не найдена или нет прав' });
        }

        const linkId = link.rows[0].id;

        const totalClicks = await pool.query(
            'SELECT COUNT(*) FROM clicks WHERE link_id = $1',
            [linkId]
        );

        const recentClicks = await pool.query(
            `SELECT clicked_at, user_agent, ip_address 
             FROM clicks 
             WHERE link_id = $1 
             ORDER BY clicked_at DESC 
             LIMIT 10`,
            [linkId]
        );

        res.json({
            shortCode: code,
            totalClicks: parseInt(totalClicks.rows[0].count),
            recentClicks: recentClicks.rows
        });
    } catch (e) {
        console.error('Ошибка получения статистики:', e);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

//  Удаление ссылки 
app.delete('/api/links/:code', authenticate, async (req, res) => {
    const { code } = req.params;
    try {
        const result = await pool.query(
            `DELETE FROM links 
             WHERE (short_code = $1 OR custom_alias = $1) 
             AND user_id = $2 
             RETURNING id, short_code, custom_alias`,
            [code, req.user.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ссылка не найдена или нет прав' });
        }

        // Очищаем кэш при удалении
        cache.delete(code);

        res.json({ message: 'Ссылка удалена', deleted: result.rows[0] });
    } catch (e) {
        console.error('Ошибка удаления ссылки:', e);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});


// 6. ПУБЛИЧНЫЙ РЕДИРЕКТ (GET /:code)

app.get('/:code', async (req, res) => {
    const { code } = req.params;

    // Игнорируем системные пути, чтобы не ломать фронтенд
    if (code === 'favicon.ico' || code.startsWith('.')) {
        return res.status(404).send('Not Found');
    }

    try {
        // Сначала ищем в LRU кэше
        let link = cache.get(code);

        if (!link) {
            const result = await pool.query(
                `SELECT * FROM links 
                 WHERE short_code = $1 OR custom_alias = $1`,
                [code]
            );
            if (result.rows.length === 0) {
                return res.status(404).send('Ссылка не найдена (404)');
            }
            link = result.rows[0];
            // Сохраняем в LRU кэш
            cache.put(code, link);
        }

        // Проверка TTL (срок жизни)
        if (link.expires_at && new Date(link.expires_at) < new Date()) {
            return res.status(410).send('Срок жизни ссылки истёк (410 Gone)');
        }

        // Логируем клик (асинхронно, не блокируя редирект)
        pool.query(
            'INSERT INTO clicks (link_id, ip_address, user_agent) VALUES ($1, $2, $3)',
            [link.id, req.ip, req.headers['user-agent'] || 'unknown']
        ).catch(err => console.error('Ошибка логирования клика:', err));

        // HTTP-редирект 302
        res.redirect(302, link.original_url);
    } catch (e) {
        console.error('Ошибка редиректа:', e);
        res.status(500).send('Внутренняя ошибка сервера');
    }
});


// 7. СТАТИКА (ФРОНТЕНД) — В САМОМ КОНЦЕ!

app.use(express.static(path.join(__dirname, '../public')));

// Fallback для SPA: если роут не найден — отдаём index.html
app.get('{*path}', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});


// 8. ЗАПУСК СЕРВЕРА

const PORT = process.env.PORT || 8080;

initDb()
    .then(() => {
        app.listen(PORT, '0.0.0.0', () => {
            console.log(`База данных инициализирована`);
            console.log(`Сервер запущен на порту ${PORT}`);
            console.log(`Статика раздаётся из: ${path.join(__dirname, '../public')}`);
        });
    })
    .catch((err) => {
        console.error(' Ошибка инициализации БД:', err);
        process.exit(1);
    });

module.exports = app;