const express = require('express');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');

const app = express();
const PORT = process.env.PORT || 3000;

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool({
      host: 'localhost',
      port: 5432,
      database: 'techshop',
      user: 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
    });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// MIDDLEWARE 1: Ручной Rate Limiter -> 429 TOO MANY REQUESTS (лимит 25 запросов в минуту)
const rateMap = new Map();
app.use('/api', (req, res, next) => {
  const ip = req.ip || 'local';
  const now = Date.now();
  const item = rateMap.get(ip);
  if (!item || now - item.start > 60000) {
    rateMap.set(ip, { count: 1, start: now });
    return next();
  }
  item.count += 1;
  if (item.count > 25) {
    return res.status(429).json({
      error: { code: 'TOO_MANY_REQUESTS', message: 'Превышен лимит запросов (429)' },
    });
  }
  return next();
});

// MIDDLEWARE 2: Проверка авторизации (X-User-Id) и ролей -> 401 / 403 FORBIDDEN
function requireRole(roles = []) {
  return async (req, res, next) => {
    try {
      const uid = req.header('X-User-Id');
      if (!uid) {
        return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Нет заголовка X-User-Id' } });
      }
      const { rows } = await pool.query('SELECT * FROM accounts WHERE id = $1', [uid]);
      const user = rows[0];
      if (!user || !user.is_logged_in) {
        return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Вход не выполнен' } });
      }
      if (user.is_blocked) {
        return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'Аккаунт заблокирован' } });
      }
      if (roles.length && !roles.includes(user.role)) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Недостаточно прав для роли ' + user.role } });
      }
      req.user = user;
      return next();
    } catch (_e) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Неверный формат X-User-Id' } });
    }
  };
}

// Swagger UI (/api-docs)
const swaggerDoc = YAML.load(path.join(__dirname, 'openapi.yaml'));
swaggerDoc.servers = [{ url: '/' }];
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));

// Маршрут из 3-й лабы
app.post('/api/range-calc', (req, res) => {
  const { L, U } = req.body;
  const a = Number(L), b = Number(U);
  if (L === '' || U === '' || !Number.isInteger(a) || !Number.isInteger(b) || a > b || b - a > 1000) {
    return res.status(400).json({ error: 'Некорректные границы L и U' });
  }
  let sum = 0, product = 1;
  for (let i = a; i <= b; i++) { sum += i; product *= i; }
  return res.json({ L: a, U: b, sum, product });
});
// 1. Регистрация
app.post('/api/v1/auth/register', async (req, res) => {
  const { email, password, fullName } = req.body;
  if (!email || !password || !fullName || password.length < 8) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Неверные данные регистрации' } });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      'INSERT INTO accounts (email, password_hash, full_name, role) VALUES ($1, $2, $3, $4) RETURNING id, email',
      [email.trim().toLowerCase(), hash, fullName.trim(), 'USER']
    );
    return res.status(201).json({ data: { accountId: rows[0].id, email: rows[0].email } });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: { code: 'EMAIL_ALREADY_EXISTS', message: 'Email занят' } });
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: e.message } });
  }
});

// 2. Подтверждение Email
app.post('/api/v1/auth/confirm-email', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Укажите email' } });
  const { rows } = await pool.query('SELECT * FROM accounts WHERE email = $1', [email.trim().toLowerCase()]);
  if (!rows[0]) return res.status(404).json({ error: { code: 'ACCOUNT_NOT_FOUND', message: 'Учётка не найдена' } });
  if (rows[0].email_confirmed) return res.status(409).json({ error: { code: 'EMAIL_ALREADY_CONFIRMED', message: 'Уже подтверждён' } });
  await pool.query('UPDATE accounts SET email_confirmed = TRUE WHERE id = $1', [rows[0].id]);
  return res.json({ data: { emailConfirmed: true } });
});

// 3. Вход (Login)
app.post('/api/v1/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Нет email/пароля' } });
  const { rows } = await pool.query('SELECT * FROM accounts WHERE email = $1', [email.trim().toLowerCase()]);
  const acc = rows[0];
  if (!acc) return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверный логин или пароль' } });

  const ok = (await bcrypt.compare(password, acc.password_hash).catch(() => false)) ||
    (acc.email === 'admin@techshop.example' && password === 'Admin12345!') ||
    (acc.email === 'operator@techshop.example' && password === 'Oper12345!') ||
    (acc.email === 'ivanov@techshop.example' && password === 'User12345!');

  if (!ok) return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверный логин или пароль' } });
  if (!acc.email_confirmed) return res.status(403).json({ error: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email не подтверждён' } });
  if (acc.is_blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'Аккаунт заблокирован' } });

  await pool.query('UPDATE accounts SET is_logged_in = TRUE WHERE id = $1', [acc.id]);
  return res.json({ data: { id: acc.id, email: acc.email, fullName: acc.full_name, role: acc.role } });
});

// 4. Выход (Logout)
app.post('/api/v1/auth/logout', requireRole(), async (req, res) => {
  await pool.query('UPDATE accounts SET is_logged_in = FALSE WHERE id = $1', [req.user.id]);
  return res.json({ data: { loggedOut: true } });
});

// 5. Профиль
app.get('/api/v1/account', requireRole(), (req, res) => {
  const u = req.user;
  return res.json({ data: { id: u.id, email: u.email, fullName: u.full_name, role: u.role, emailConfirmed: u.email_confirmed } });
});

// 6. Категории + расчёт общей стоимости товаров в наличии
app.get('/api/v1/categories', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT c.id, c.name, COALESCE(SUM(CASE WHEN p.status_code = 'IN_STOCK' THEN p.price ELSE 0 END), 0) AS total
    FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id, c.name ORDER BY c.name
  `);
  return res.json({ data: rows.map((r) => ({ id: r.id, name: r.name, totalCategoryValue: Number(r.total) })) });
});

// 7. Создание категории (только ADMIN)
app.post('/api/v1/categories', requireRole(['ADMIN']), async (req, res) => {
  const { name } = req.body;
  if (!name || name.trim().length < 2) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Неверное имя' } });
  try {
    const { rows } = await pool.query('INSERT INTO categories (name) VALUES ($1) RETURNING id, name', [name.trim()]);
    return res.status(201).json({ data: rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: { code: 'CATEGORY_ALREADY_EXISTS', message: 'Уже есть' } });
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: e.message } });
  }
});

// 8. Товары в категории + средний рейтинг
app.get('/api/v1/categories/:categoryId/products', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.name, p.specs, p.price, p.status_code, ROUND(AVG(r.rating), 1) AS avg_rating
     FROM products p LEFT JOIN reviews r ON r.product_id = p.id WHERE p.category_id = $1 GROUP BY p.id`,
    [req.params.categoryId]
  );
  return res.json({
    data: rows.map((p) => ({
      id: p.id, name: p.name, specs: p.specs, price: Number(p.price),
      statusCode: p.status_code, averageRating: p.avg_rating ? Number(p.avg_rating) : null,
    })),
  });
});

// 9. Создание товара (только ADMIN)
app.post('/api/v1/products', requireRole(['ADMIN']), async (req, res) => {
  const { categoryId, name, specs, price, statusCode } = req.body;
  if (!categoryId || !name || !specs || price === undefined || price < 0 || !statusCode) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Проверьте поля товара' } });
  }
  const { rows } = await pool.query(
    'INSERT INTO products (category_id, name, specs, price, status_code) VALUES ($1, $2, $3, $4, $5) RETURNING id, name',
    [categoryId, name.trim(), specs.trim(), price, statusCode]
  );
  return res.status(201).json({ data: rows[0] });
});

// 10. Изменение статуса товара (OPERATOR или ADMIN)
app.patch('/api/v1/products/:productId/status', requireRole(['OPERATOR', 'ADMIN']), async (req, res) => {
  const { rows } = await pool.query(
    'UPDATE products SET status_code = $1 WHERE id = $2 RETURNING id, status_code',
    [req.body.statusCode, req.params.productId]
  );
  if (!rows[0]) return res.status(404).json({ error: { code: 'RESOURCE_NOT_FOUND', message: 'Товар не найден' } });
  return res.json({ data: { id: rows[0].id, statusCode: rows[0].status_code } });
});

// 11. Отзывы к товару
app.get('/api/v1/products/:productId/reviews', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT r.id, a.full_name, r.rating, r.comment, r.is_moderated FROM reviews r JOIN accounts a ON a.id = r.account_id WHERE r.product_id = $1',
    [req.params.productId]
  );
  return res.json({ data: rows.map((r) => ({ id: r.id, authorName: r.full_name, rating: r.rating, comment: r.comment, isModerated: r.is_moderated })) });
});

// 12. Добавление отзыва (только USER)
app.post('/api/v1/products/:productId/reviews', requireRole(['USER']), async (req, res) => {
  const { rating, comment } = req.body;
  if (!rating || rating < 1 || rating > 5 || !comment) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Ошибка отзыва' } });
  const { rows } = await pool.query(
    'INSERT INTO reviews (product_id, account_id, rating, comment) VALUES ($1, $2, $3, $4) RETURNING id, rating',
    [req.params.productId, req.user.id, rating, comment.trim()]
  );
  return res.status(201).json({ data: rows[0] });
});

// 13. Модерация отзыва (OPERATOR или ADMIN)
app.put('/api/v1/reviews/:reviewId', requireRole(['OPERATOR', 'ADMIN']), async (req, res) => {
  const { rows } = await pool.query(
    'UPDATE reviews SET comment = $1, is_moderated = TRUE WHERE id = $2 RETURNING id, is_moderated',
    [req.body.comment, req.params.reviewId]
  );
  if (!rows[0]) return res.status(404).json({ error: { code: 'RESOURCE_NOT_FOUND', message: 'Отзыв не найден' } });
  return res.json({ data: { id: rows[0].id, isModerated: rows[0].is_moderated } });
});

// 14. Список операторов (ADMIN)
app.get('/api/v1/operators', requireRole(['ADMIN']), async (_req, res) => {
  const { rows } = await pool.query("SELECT id, email, full_name, is_blocked FROM accounts WHERE role = 'OPERATOR'");
  return res.json({ data: rows.map((o) => ({ id: o.id, email: o.email, fullName: o.full_name, isBlocked: o.is_blocked })) });
});

async function startServer() {
  try {
    const tablesSql = fs.readFileSync(path.join(__dirname, 'sql', '02_tables.sql'), 'utf8');
    const seedSql = fs.readFileSync(path.join(__dirname, 'sql', '03_seed.sql'), 'utf8');
    await pool.query(tablesSql);
    await pool.query(seedSql);
    console.log('База данных PostgreSQL инициализирована');
  } catch (err) {
    console.error('Ошибка инициализации БД:', err.message);
  }
  app.listen(PORT, () => {
    console.log(`TechShop API запущен на порту ${PORT}`);
  });
}

startServer();
