const redisModel = require('../models/RedisModel');

const authMiddleware = {
  requireAuth: async (req, res, next) => {
    console.log('🔐 Проверка авторизации...');
    console.log('   Session ID:', req.sessionID);
    console.log('   Session data:', req.session);
    console.log('   UserId в сессии:', req.session.userId);
    
    if (!req.session.userId) {
      console.log('❌ Нет userId в сессии');
      return res.status(401).json({ error: 'Требуется авторизация' });
    }
    
    try {
      const user = await redisModel.getUser(req.session.userId);
      console.log('   Пользователь из БД:', user?.username);
      
      if (!user || !user.isActive) {
        console.log('❌ Пользователь не найден или неактивен');
        req.session.userId = null;
        req.session.username = null;
        req.session.role = null;
        return res.status(401).json({ error: 'Пользователь не найден или заблокирован' });
      }
      
      req.user = user;
      console.log('✅ Авторизация пройдена:', user.username);
      next();
    } catch (error) {
      console.error('❌ Ошибка проверки авторизации:', error);
      res.status(500).json({ error: 'Ошибка проверки авторизации' });
    }
  },

  requireAdmin: async (req, res, next) => {
    console.log('👑 Проверка прав администратора...');
    console.log('   Session username:', req.session.username);
    console.log('   Session role:', req.session.role);
    
    if (!req.session.userId) {
      return res.status(401).json({ error: 'Требуется авторизация' });
    }
    
    try {
      const user = await redisModel.getUser(req.session.userId);
      
      if (!user || !user.isActive) {
        req.session.userId = null;
        req.session.username = null;
        req.session.role = null;
        return res.status(401).json({ error: 'Пользователь не найден или заблокирован' });
      }
      
      // Проверяем, что это администратор
      if (user.username !== 'admin') {
        console.log('❌ Недостаточно прав:', user.username);
        return res.status(403).json({ error: 'Требуются права администратора' });
      }
      
      req.user = user;
      console.log('✅ Доступ администратора подтвержден');
      next();
    } catch (error) {
      console.error('❌ Ошибка проверки прав администратора:', error);
      res.status(500).json({ error: 'Ошибка проверки прав' });
    }
  }
};

module.exports = authMiddleware;