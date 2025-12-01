const axios = require('axios');

async function testLogin() {
  console.log('🔐 Тестируем вход...\n');
  
  try {
    // 1. Проверяем сервер
    console.log('1. Проверяем доступность API...');
    const health = await axios.get('http://localhost:5000/api/health');
    console.log('✅ Сервер работает:', health.data.status);

    // 2. Проверяем simple-me без входа
    console.log('\n2. Проверяем сессию (должно быть false)...');
    const meBefore = await axios.get('http://localhost:5000/api/simple-me', {
      withCredentials: true
    });
    console.log('✅ API работает:');
    console.log('   Аутентифицирован:', meBefore.data.authenticated);
    console.log('   ID сессии:', meBefore.data.sessionId);

    // 3. Пробуем войти
    console.log('\n3. Пробуем войти как admin...');
    const loginRes = await axios.post(
      'http://localhost:5000/api/simple-login',
      {
        username: 'admin',
        password: 'admin123'
      },
      { withCredentials: true }
    );
    
    console.log('✅ Вход успешен!');
    console.log('   Пользователь:', loginRes.data.user.username);
    console.log('   Роль:', loginRes.data.user.role);
    console.log('   ID сессии:', loginRes.data.session.userId);

    // 4. Проверяем сессию после входа
    console.log('\n4. Проверяем сессию после входа...');
    const meAfter = await axios.get('http://localhost:5000/api/simple-me', {
      withCredentials: true
    });
    console.log('✅ Сессия обновлена:');
    console.log('   Аутентифицирован:', meAfter.data.authenticated);
    console.log('   Имя пользователя:', meAfter.data.session.username);
    console.log('   Роль:', meAfter.data.session.role);

    // 5. Пробуем получить номинации (публичный эндпоинт)
    console.log('\n5. Проверяем получение номинаций...');
    const nominations = await axios.get('http://localhost:5000/api/nominations');
    console.log('✅ Номинации получены:', nominations.data.length, 'шт.');
    nominations.data.forEach(n => {
      console.log(`   - ${n.title} (${n.isSpecial ? '⭐' : '📌'})`);
    });

    // 6. Пробуем выйти
    console.log('\n6. Пробуем выйти...');
    const logoutRes = await axios.post(
      'http://localhost:5000/api/simple-logout',
      {},
      { withCredentials: true }
    );
    console.log('✅ Выход успешен:', logoutRes.data.success);

    console.log('\n🎉 ВСЕ ТЕСТЫ ПРОЙДЕНЫ УСПЕШНО!');
    console.log('👉 Откройте http://localhost:5000 в браузере');
    console.log('👉 Логин: admin / admin123');
    console.log('👉 Админка: http://localhost:5000/admin');

  } catch (error) {
    console.error('\n❌ ОШИБКА ТЕСТА!');
    console.error('Сообщение:', error.message);
    
    if (error.response) {
      console.error('Статус:', error.response.status);
      console.error('Данные:', JSON.stringify(error.response.data, null, 2));
      
      if (error.response.status === 404) {
        console.error('\n💡 API маршрут не найден!');
        console.error('Добавьте маршруты в server/routes/api.js:');
        console.error('  - GET /api/simple-me');
        console.error('  - POST /api/simple-login');
        console.error('  - POST /api/simple-logout');
      }
    }
    
    process.exit(1);
  }
}

// Проверяем установлен ли axios
if (typeof axios === 'undefined') {
  console.log('⚠️ Устанавливаем axios...');
  const { execSync } = require('child_process');
  execSync('npm install axios --no-save', { stdio: 'inherit' });
  console.log('✅ Axios установлен, запускаем тест...');
  setTimeout(() => {
    require('axios');
    testLogin();
  }, 2000);
} else {
  testLogin();
}