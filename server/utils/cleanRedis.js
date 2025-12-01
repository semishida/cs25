const redisModel = require('../models/RedisModel');

async function cleanRedis() {
  try {
    await redisModel.redis.connect();
    await redisModel.flushAll();
    console.log('✅ Redis очищен');
    process.exit(0);
  } catch (error) {
    console.error('❌ Ошибка очистки Redis:', error);
    process.exit(1);
  }
}

cleanRedis();