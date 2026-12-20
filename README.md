# Noticias en español

Агрегатор испанских новостей на Node.js. Источники — бесплатные RSS-ленты (без ключей): BBC Mundo, El País, DW Español, elDiario.es и 20minutos. Список в `FEEDS` в `server.js`.

## Запуск
    npm install
    npm run build        # собирает Tailwind-стили в public/style.css
    npm start            # http://localhost:3000

Разработка: в одном терминале `npm run dev` (пересборка стилей), в другом `npm start`.

## Docker
Стили собираются автоматически в первом этапе сборки.

    docker build -t news-site .
    docker run -p 3000:3000 news-site

## Настройки (переменные окружения)
- `PORT` — порт (по умолчанию 3000)
- `CACHE_TTL` — время кеша лент в секундах (по умолчанию 300)

## Что внутри
- Бэкенд-прокси `/api/news`, `/api/sites`: кеш, дедупликация запросов, отдача устаревших данных при сбое источника, таймаут, rate limit 120 req/мин, валидация параметров
- Helmet + строгий CSP, gzip, `/healthz`, graceful shutdown
- Фронтенд без фреймворков: поиск, фильтр по источнику, пагинация, сохранённые истории, переключение сетки/списка, ручное обновление, тёмная/светлая тема, адаптивные страницы материалов с атрибуцией и ссылкой на полный оригинал, состояние поиска в URL, защита от XSS (только textContent)
- Страницы Codebase и приватности; полные тексты публикаций остаются на сайтах их авторов, а Codebase показывает RSS-экстракт и ведёт на источник
- SEO: описательные meta/Open Graph/Twitter теги, canonical URL, JSON-LD для сайта, динамические robots.txt и sitemap.xml, фирменный favicon Codebase

## Добавление источников
Добавьте строку `'Название': 'https://…/rss.xml'` в объект `FEEDS` в `server.js` — она сразу появится в ленте и в фильтре. Нужен обычный RSS 2.0.

## Дизайн
Tailwind CSS 3, собирается через CLI (`tailwind.config.js`, `src/input.css`). Классы лежат в `public/index.html` и `public/app.js`. Тёмная тема — класс `dark` на `<html>`, цвета источников — объект `SRC` в `app.js`.
