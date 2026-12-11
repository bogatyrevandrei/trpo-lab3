const express = require('express');
const path = require('path');
const app = express();
const PORT = 3000;

// Позволяем серверу принимать JSON и отдавать статическую страницу клиента
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Endpoint для Варианта №1: сумма и произведение чисел от L до U
app.post('/api/range-calc', (req, res) => {
  const { L, U } = req.body;

  // 1. Проверка: переданы ли оба параметра
  if (L === undefined || U === undefined || L === '' || U === '') {
    return res.status(400).json({
      error: 'Необходимо передать оба параметра: L и U'
    });
  }

  const lower = Number(L);
  const upper = Number(U);

  // 2. Проверка: являются ли значения целыми числами
  if (!Number.isInteger(lower) || !Number.isInteger(upper)) {
    return res.status(400).json({
      error: 'Границы диапазона L и U должны быть целыми числами'
    });
  }

  // 3. Проверка: нижняя граница не должна превышать верхнюю
  if (lower > upper) {
    return res.status(400).json({
      error: 'Нижняя граница L не может быть больше верхней границы U'
    });
  }

  // 4. Защита от переполнения при слишком большом диапазоне
  if (upper - lower > 1000) {
    return res.status(400).json({
      error: 'Слишком большой диапазон (максимум 1000 чисел)'
    });
  }

  // Вычисление суммы и произведения от L до U
  let sum = 0;
  let product = 1;

  for (let i = lower; i <= upper; i++) {
    sum += i;
    product *= i;
  }

  const result = {
    L: lower,
    U: upper,
    sum: sum,
    product: product
  };

  // Вывод результата в консоль сервера (по условию задачи)
  console.log(`Диапазон [${lower}..${upper}] -> Сумма: ${sum}, Произведение: ${product}`);

  // Отправка результата клиенту
  return res.status(200).json(result);
});

app.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
});
