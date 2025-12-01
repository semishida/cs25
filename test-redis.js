const Redis = require('ioredis');

async function testRedis() {
  console.log('🔍 Тестируем подключение к Redis...');
  
  const redis = new Redis({
    host: 'localhost',
    port: 6379,
    connectTimeout: 5000,
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      console.log(`⌛ Попытка подключения #${times}`);
      const delay = Math.min(times * 100, 3000);
      return delay;
    }
  });

  redis.on('connect', () => {
    console.log('✅ УСПЕХ: Подключение к Redis установлено!');
  });

  redis.on('error', (err) => {
    console.error('❌ ОШИБКА Redis:', err.message);
  });

  redis.on('ready', () => {
    console.log('🚀 Redis готов к работе!');
  });

  try {
    // Пробуем ping
    const result = await redis.ping();
    console.log(`✅ Ping: ${result}`);

    // Тест записи
    await redis.set('china_slay_test', 'Докер работает! ' + new Date().toISOString());
    
    // Тест чтения
    const value = await redis.get('china_slay_test');
    console.log(`✅ Тест записи/чтения: "${value}"`);

    // Проверяем конфигурацию
    const info = await redis.info();
    console.log('📊 Redis версия:', info.split('\n')[1]);

    console.log('\n🎉 ВСЕ ТЕСТЫ ПРОЙДЕНЫ! Redis работает корректно.');
    
    await redis.quit();
    process.exit(0);
  } catch (error) {
    console.error('❌ ТЕСТ НЕ ПРОЙДЕН:', error.message);
    console.error('💡 Проверьте:');
    console.error('   1. Docker Desktop запущен?');
    console.error('   2. Контейнер redis-china-slay работает? (docker ps)');
    console.error('   3. Порт 6379 свободен? (netstat -ano | findstr :6379)');
    process.exit(1);
  }
}

testRedis();