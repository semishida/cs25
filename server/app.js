require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const EventEmitter = require('events');
const cookieParser = require('cookie-parser');

// Инициализация Redis модели
const redisModel = require('./models/RedisModel');
const telegramService = require('./utils/telegram');

const app = express();
const PORT = process.env.PORT || 5000;

// ========== MIDDLEWARE ==========
app.use(cookieParser());
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// ========== СЕССИИ ==========
const redisClient = redisModel.redis;

class RedisSessionStore extends EventEmitter {
  constructor() {
    super();
    this.prefix = 'session:';
  }

  get(sid, callback) {
    const key = this.prefix + sid;
    redisClient.get(key)
      .then(data => callback(null, data ? JSON.parse(data) : null))
      .catch(error => callback(error));
  }

  set(sid, session, callback) {
    const key = this.prefix + sid;
    const ttl = 24 * 60 * 60;
    redisClient.setex(key, ttl, JSON.stringify(session))
      .then(() => callback(null))
      .catch(error => callback(error));
  }

  destroy(sid, callback) {
    const key = this.prefix + sid;
    redisClient.del(key)
      .then(() => callback(null))
      .catch(error => callback(error));
  }
}

// ========== ИСПРАВЛЕННЫЕ СЕССИИ ==========

// Простой магазин сессий в памяти
const sessions = new Map();

// Middleware для сессий
app.use((req, res, next) => {
  // Получаем ID сессии из куки
  const sessionId = req.cookies?.chinaSlaySid;
  
  if (sessionId && sessions.has(sessionId)) {
    // Загружаем существующую сессию
    req.session = sessions.get(sessionId);
    req.sessionID = sessionId;
  } else {
    // Создаем новую сессию
    req.sessionID = require('crypto').randomBytes(32).toString('hex');
    req.session = {
      userId: null,
      username: null,
      role: null,
      createdAt: new Date().toISOString()
    };
    sessions.set(req.sessionID, req.session);
  }
  
  next();
});

// Middleware для сохранения сессии ПОСЛЕ обработки запроса
app.use((req, res, next) => {
  // Сохраняем оригинальные методы
  const originalEnd = res.end;
  const originalJson = res.json;
  const originalSend = res.send;
  
  // Переопределяем res.end
  res.end = function(...args) {
    try {
      // Сохраняем сессию перед отправкой ответа
      if (req.sessionID && req.session) {
        sessions.set(req.sessionID, req.session);
        
        // Устанавливаем куку
        res.cookie('chinaSlaySid', req.sessionID, {
          maxAge: 7 * 24 * 60 * 60 * 1000,
          httpOnly: true,
          secure: false,
          sameSite: 'lax'
        });
      }
    } catch (error) {
      console.error('❌ Ошибка при сохранении сессии:', error.message);
    }
    
    return originalEnd.apply(res, args);
  };
  
  // Переопределяем res.json
  res.json = function(data) {
    try {
      // Сохраняем сессию перед отправкой ответа
      if (req.sessionID && req.session) {
        sessions.set(req.sessionID, req.session);
        
        // Устанавливаем куку
        res.cookie('chinaSlaySid', req.sessionID, {
          maxAge: 7 * 24 * 60 * 60 * 1000,
          httpOnly: true,
          secure: false,
          sameSite: 'lax'
        });
      }
    } catch (error) {
      console.error('❌ Ошибка при сохранении сессии в json:', error.message);
    }
    
    return originalJson.call(this, data);
  };
  
  // Переопределяем res.send
  res.send = function(data) {
    try {
      // Сохраняем сессию перед отправкой ответа
      if (req.sessionID && req.session) {
        sessions.set(req.sessionID, req.session);
        
        // Устанавливаем куку
        res.cookie('chinaSlaySid', req.sessionID, {
          maxAge: 7 * 24 * 60 * 60 * 1000,
          httpOnly: true,
          secure: false,
          sameSite: 'lax'
        });
      }
    } catch (error) {
      console.error('❌ Ошибка при сохранении сессии в send:', error.message);
    }
    
    return originalSend.call(this, data);
  };
  
  next();
});
// ========== СТАТИЧЕСКИЕ ФАЙЛЫ ==========
app.use(express.static(path.join(__dirname, '../public')));

// ========== API РОУТЫ ==========
const apiRoutes = require('./routes/api');
app.use('/api', apiRoutes);

// ========== СТРАНИЦЫ ==========

// Главная страница (красивый дизайн)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Страница голосования
app.get('/vote/:id', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/vote.html'));
});

// Админ-панель
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/admin.html'));
});

// Health check
app.get('/api/health', async (req, res) => {
  try {
    const stats = await redisModel.getStats();
    res.json({
      status: 'OK',
      serverTime: new Date().toISOString(),
      stats: {
        nominations: stats.totalNominations,
        users: stats.totalUsers,
        votes: stats.totalVotes
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ========== ЗАПУСК СЕРВЕРА ==========
async function startServer() {
  try {
    await redisModel.redis.connect();
    await redisModel.initializeDefaultData();
    
    const settings = await redisModel.getSettings();
    await telegramService.initialize(settings);

    app.listen(PORT, () => {
      console.log('🎉 ========== CHINA SLAY 2025 ==========');
      console.log(`🚀 Главная страница: http://localhost:${PORT}`);
      console.log(`⚙️ Админ-панель: http://localhost:${PORT}/admin`);
      console.log(`🔗 API: http://localhost:${PORT}/api/health`);
      console.log(`👑 China King & China Queen - система голосования`);
      console.log('=========================================');
    });

  } catch (error) {
    console.error('❌ Ошибка запуска:', error);
    process.exit(1);
  }
}

startServer();