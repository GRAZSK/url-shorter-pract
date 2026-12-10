const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');


const NGINX_DIR = 'C:/nginx/nginx-1.31.9'; 

const NGINX_EXE = path.join(NGINX_DIR, 'nginx.exe');
const HTML_DIR = path.join(NGINX_DIR, 'html');
const CONF_DIR = path.join(NGINX_DIR, 'conf');
const LOGS_DIR = path.join(NGINX_DIR, 'logs');
const TEMP_DIR = path.join(NGINX_DIR, 'temp');

const SITE_HTML = path.join(HTML_DIR, 'index.html');
const NGINX_CONF = path.join(CONF_DIR, 'nginx.conf');

// Проверка: а точно ли Nginx лежит по этому пути?
if (!fs.existsSync(NGINX_EXE)) {
    console.error(` Ошибка: Файл nginx.exe не найден по пути: ${NGINX_EXE}`);
    console.error(' Возможно, вы распаковали архив в подпапку (например, C:/nginx/nginx-1.31.9).');
    
    process.exit(1);
}

console.log(' Начинаем автоматический деплой через JavaScript');

// 2. Создаем все необходимые папки, если их нет
const dirsToCreate = [HTML_DIR, CONF_DIR, LOGS_DIR, TEMP_DIR];
dirsToCreate.forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
});
console.log(' Проверка и создание необходимых папок завершено.');

// 3. Генерируем index.html
const htmlContent = `
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <title>Мой сайт на Nginx</title>
    <style>
        body { font-family: Arial, sans-serif; text-align: center; margin-top: 50px; }
        h1 { color: #2c3e50; }
    </style>
</head>
<body>
    <h1>Привет! Сайт успешно развернут через Node.js скрипт 🚀</h1>
    <p>Сервер Nginx работает на Windows.</p>
</body>
</html>
`;
fs.writeFileSync(SITE_HTML, htmlContent);
console.log(' Файл index.html создан.');

// 4. Генерируем конфиг Nginx
const nginxConfig = `
worker_processes  1;

events {
    worker_connections  1024;
}

http {
    include       mime.types;
    default_type  application/octet-stream;
    sendfile        on;
    keepalive_timeout  65;

    server {
        listen       3333;
        server_name  localhost; 

        location / {
            root   html;
            index  index.html index.htm;
        }
    }
}
`;
fs.writeFileSync(NGINX_CONF, nginxConfig);
console.log(' Конфигурация nginx.conf сгенерирована');

// 5. Останавливаем Nginx, если он уже запущен
try {
    execSync('taskkill /IM nginx.exe /F', { stdio: 'ignore' });
    console.log(' Предыдущий процесс Nginx остановлен.');
} catch (e) {
    // Nginx не был запущен, это нормально
}

// 6. Запускаем Nginx
try {
    execSync(`start "" "${NGINX_EXE}"`, { cwd: NGINX_DIR, windowsHide: true });
    console.log(' Nginx успешно запущен!\n');
    console.log(' Откройте браузер и перейдите по адресу: http://localhost:3000');
} catch (error) {
    console.error('Ошибка при запуске Nginx. Проверьте, не занят ли порт 3333 другим приложением (например, Skype).');
}