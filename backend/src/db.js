// backend/src/db.js
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'shortener',
    port: parseInt(process.env.DB_PORT) || 5432,
});

// Обработка ошибок пула (чтобы приложение не падало молча)
pool.on('error', (err) => {
    console.error('❌ Непредвиденная ошибка пула PostgreSQL:', err.message);
});

/**
 * Инициализация базы данных: создание таблиц, если их нет.
 * Использует retry-логику на случай, если БД ещё не готова к подключению.
 */
async function initDb() {
    const maxRetries = 15;
    const retryDelay = 2000; // 2 секунды между попытками

    const createTablesQuery = `
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            username VARCHAR(255) UNIQUE NOT NULL,
            password_hash VARCHAR(255) NOT NULL
        );
        CREATE TABLE IF NOT EXISTS links (
            id SERIAL PRIMARY KEY,
            user_id INT REFERENCES users(id) ON DELETE CASCADE,
            original_url TEXT NOT NULL,
            short_code VARCHAR(10) UNIQUE NOT NULL,
            custom_alias VARCHAR(50) UNIQUE,
            expires_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS clicks (
            id SERIAL PRIMARY KEY,
            link_id INT REFERENCES links(id) ON DELETE CASCADE,
            ip_address VARCHAR(45),
            user_agent TEXT,
            clicked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `;

    for (let i = 0; i < maxRetries; i++) {
        let client;
        try {
            client = await pool.connect();
            await client.query(createTablesQuery);
            console.log('✅ База данных инициализирована');
            client.release(); // освобождаем клиент только после успеха
            return; // выходим из функции — всё готово
        } catch (err) {
            // Если клиент был получен, но запрос упал — освобождаем его
            if (client) {
                client.release();
            }
            console.warn(`⚠️  Попытка ${i + 1}/${maxRetries} подключения к БД не удалась: ${err.message}`);
            if (i < maxRetries - 1) {
                console.log(`⏳ Ждём ${retryDelay / 1000} секунд...`);
                await new Promise(resolve => setTimeout(resolve, retryDelay));
            } else {
                console.error('❌ Все попытки подключения к БД исчерпаны');
                throw err;
            }
        }
    }
}

module.exports = { pool, initDb };