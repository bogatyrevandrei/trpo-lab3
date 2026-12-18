INSERT INTO product_statuses (code, title, sort_order) VALUES
('IN_STOCK', 'В наличии', 1),
('ON_ORDER', 'Под заказ', 2),
('OUT_OF_STOCK', 'Нет на складе', 3)
ON CONFLICT (code) DO NOTHING;

INSERT INTO accounts (id, email, password_hash, full_name, role, email_confirmed, is_logged_in, is_blocked) VALUES
('44444444-4444-4444-8444-444444444401', 'admin@techshop.example', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1/4x0Z9X9p.F5Y5e5r5u5y5w5z5O', 'Владелец Магазина', 'ADMIN', TRUE, FALSE, FALSE),
('44444444-4444-4444-8444-444444444402', 'operator@techshop.example', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1/4x0Z9X9p.F5Y5e5r5u5y5w5z5O', 'Сидоров Петр Сергеевич', 'OPERATOR', TRUE, FALSE, FALSE),
('44444444-4444-4444-8444-444444444403', 'ivanov@techshop.example', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1/4x0Z9X9p.F5Y5e5r5u5y5w5z5O', 'Иванов Иван Иванович', 'USER', TRUE, FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO categories (id, name) VALUES
('11111111-1111-4111-8111-111111111101', 'Ноутбуки'),
('11111111-1111-4111-8111-111111111102', 'Смартфоны'),
('11111111-1111-4111-8111-111111111103', 'Бытовая техника')
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (id, category_id, status_code, name, specs, price) VALUES
('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'IN_STOCK', 'Ноутбук ASUS VivoBook 15', '15.6" IPS, Core i5, 16 ГБ RAM, 512 ГБ SSD', 2450.00),
('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'IN_STOCK', 'Смартфон Samsung Galaxy A55', '6.6" AMOLED 120Hz, 8/256 ГБ', 1399.00),
('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111103', 'ON_ORDER', 'Кофемашина DeLonghi Magnifica S', 'Автоматическая, 15 бар, капучинатор', 1620.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO reviews (id, product_id, account_id, rating, comment, is_moderated) VALUES
('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', '44444444-4444-4444-8444-444444444403', 5, 'Отличный ноутбук, работает тихо и быстро.', FALSE),
('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222202', '44444444-4444-4444-8444-444444444403', 4, 'Хороший экран и батарея. [Отредактировано оператором]', TRUE)
ON CONFLICT (id) DO NOTHING;
