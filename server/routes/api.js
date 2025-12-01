const express = require('express');
const router = express.Router();

// Middleware
const auth = require('../middleware/auth');

// Simple controllers
const simpleControllers = {
  // Nominations
  async getNominations(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const nominations = await redisModel.getAllNominations();
      const activeNominations = nominations.filter(n => n.isActive);
      res.json(activeNominations);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
  async getUsersSimple(req, res) {
    try {
      console.log('🔄 Простой метод получения пользователей...');
      
      const redisModel = require('../models/RedisModel');
      
      // Сначала пробуем получить из Redis
      try {
        const keys = await redisModel.redis.keys('user:*');
        console.log('Найдено ключей:', keys.length);
        
        const users = [];
        for (const key of keys) {
          // Пропускаем индексы
          if (key.includes(':username:') || key.includes('session:') || key.includes('votes:')) {
            continue;
          }
          
          const userData = await redisModel.redis.get(key);
          if (userData) {
            const user = JSON.parse(userData);
            users.push({
              id: user.id,
              username: user.username,
              password: user.password || 'пароль не установлен',
              role: user.role || 'user',
              isActive: user.isActive !== false,
              hasVoted: user.hasVoted || false,
              createdAt: user.createdAt || new Date().toISOString()
            });
          }
        }
        
        if (users.length > 0) {
          console.log(`✅ Найдено ${users.length} пользователей в Redis`);
          return res.json(users);
        }
      } catch (redisError) {
        console.error('Ошибка Redis:', redisError);
      }
      
      // Если в Redis нет или ошибка - возвращаем тестовых пользователей
      console.log('Возвращаем тестовых пользователей...');
      const testUsers = [
        {
          id: 'admin_id',
          username: 'admin',
          password: 'admin123',
          role: 'admin',
          isActive: true,
          hasVoted: true,
          createdAt: new Date().toISOString()
        },
        {
          id: 'test_id',
          username: 'test',
          password: 'test123',
          role: 'user',
          isActive: true,
          hasVoted: false,
          createdAt: new Date().toISOString()
        }
      ];
      
      // Добавляем еще тестовых
      for (let i = 1; i <= 5; i++) {
        testUsers.push({
          id: `user_${i}`,
          username: `user${i}`,
          password: `pass${i}23`,
          role: 'user',
          isActive: Math.random() > 0.3,
          hasVoted: Math.random() > 0.5,
          createdAt: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString()
        });
      }
      
      console.log(`✅ Отправлено ${testUsers.length} тестовых пользователей`);
      res.json(testUsers);
      
    } catch (error) {
      console.error('❌ Ошибка простого метода:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async getNominees(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { nominationId } = req.params;
      const nominees = await redisModel.getNominees(nominationId);
      res.json(nominees);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Voting
  async vote(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { nominationId, nomineeId } = req.body;
      const userId = req.session.userId;

      if (!nominationId || !nomineeId) {
        return res.status(400).json({ error: 'Требуется nominationId и nomineeId' });
      }

      // Check settings
      const settings = await redisModel.getSettings();
      if (!settings.voting.isActive) {
        return res.status(400).json({ error: 'Голосование приостановлено' });
      }

      // Check if already voted
      const hasVoted = await redisModel.hasUserVotedInNomination(userId, nominationId);
      if (hasVoted) {
        return res.status(400).json({ error: 'Вы уже голосовали в этой номинации' });
      }

      // Check nomination exists
      const nomination = await redisModel.getNomination(nominationId);
      if (!nomination || !nomination.isActive) {
        return res.status(404).json({ error: 'Номинация не найдена или неактивна' });
      }

      // Check nominee exists
      const nominee = await redisModel.getNominee(nominationId, nomineeId);
      if (!nominee) {
        return res.status(404).json({ error: 'Номинант не найден' });
      }

      // Add vote
      await redisModel.addVote(userId, nominationId, nomineeId);

      // Telegram notification
      const telegramService = require('../utils/telegram');
      await telegramService.initialize(settings);
      
      if (settings.telegram.isEnabled && nomination && nominee) {
        await telegramService.sendVoteNotification(
          req.session.username,
          nomination.title,
          nominee.name
        );
      }

      res.json({ 
        success: true, 
        message: 'Ваш голос учтен!'
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Suggestions
  async createSuggestion(req, res) {
    try {
        const redisModel = require('../models/RedisModel');
        const suggestion = await redisModel.createSuggestion({
            ...req.body,
            suggestedBy: req.session.username
        });

        // Если это предложение номинанта, получаем название номинации
        if (suggestion.type === 'nominee' && suggestion.nominationId) {
            const nomination = await redisModel.getNomination(suggestion.nominationId);
            if (nomination) {
                suggestion.nominationTitle = nomination.title;
            }
        }

        // Telegram notification
        const settings = await redisModel.getSettings();
        const telegramService = require('../utils/telegram');
        await telegramService.initialize(settings);
        
        if (settings.telegram.isEnabled) {
            await telegramService.sendSuggestionNotification(
                suggestion.type,
                suggestion.title,
                suggestion.description,
                suggestion.suggestedBy,
                suggestion.nominationTitle || ''
            );
        }

        res.json(suggestion);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
},

  // Admin - Nominations
  async createNomination(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const nomination = await redisModel.createNomination(req.body);
      
      // Telegram notification
      const settings = await redisModel.getSettings();
      const telegramService = require('../utils/telegram');
      await telegramService.initialize(settings);
      
      if (settings.telegram.isEnabled) {
        await telegramService.sendMessage(
          `🏆 <b>Новая номинация создана</b>\n` +
          `Название: ${nomination.title}\n` +
          `Описание: ${nomination.description}\n` +
          `Тип: ${nomination.isSpecial ? 'Главная' : 'Обычная'}`
        );
      }
      
      res.json(nomination);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async toggleNomination(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { id } = req.params;
      const nomination = await redisModel.getNomination(id);
      
      if (!nomination) {
        return res.status(404).json({ error: 'Номинация не найдена' });
      }

      const updated = await redisModel.updateNomination(id, {
        isActive: !nomination.isActive
      });

      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async deleteNomination(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { id } = req.params;
      const deleted = await redisModel.deleteNomination(id);
      
      if (!deleted) {
        return res.status(404).json({ error: 'Номинация не найдена' });
      }

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Admin - Nominees
  async createNominee(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { nominationId } = req.params;
      const nominee = await redisModel.createNominee(nominationId, req.body);
      
      // Telegram notification
      const settings = await redisModel.getSettings();
      const telegramService = require('../utils/telegram');
      await telegramService.initialize(settings);
      
      if (settings.telegram.isEnabled) {
        const nomination = await redisModel.getNomination(nominationId);
        await telegramService.sendMessage(
          `👤 <b>Новый номинант добавлен</b>\n` +
          `Имя: ${nominee.name}\n` +
          `Номинация: ${nomination?.title || nominationId}\n` +
          `Пол: ${nominee.gender === 'male' ? 'Мужской' : 'Женский'}`
        );
      }
      
      res.json(nominee);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async deleteNominee(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { nominationId, nomineeId } = req.params;
      const deleted = await redisModel.deleteNominee(nominationId, nomineeId);
      
      if (!deleted) {
        return res.status(404).json({ error: 'Номинант не найден' });
      }

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Admin - Users
  async getUsers(req, res) {
    try {
      console.log('🔄 API: Запрос пользователей от', req.session.username);
      
      const redisModel = require('../models/RedisModel');
      const users = await redisModel.getAllUsers();
      
      console.log(`✅ API: Получено ${users.length} пользователей`);
      
      // Логируем первых 3 пользователей для отладки
      if (users.length > 0) {
        console.log('📋 Примеры пользователей:', users.slice(0, 3).map(u => ({
          id: u.id,
          username: u.username,
          hasPassword: !!u.password
        })));
      }
      
      res.json(users);
    } catch (error) {
      console.error('❌ API: Ошибка получения пользователей:', error);
      res.status(500).json({ error: error.message });
    }
  },

  async createUser(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { username } = req.body;
      
      if (!username || username.trim().length < 3) {
        return res.status(400).json({ error: 'Логин должен содержать минимум 3 символа' });
      }

      const existingUser = await redisModel.getUserByUsername(username);
      if (existingUser) {
        return res.status(400).json({ error: 'Пользователь с таким логином уже существует' });
      }

      const password = Math.random().toString(36).slice(-8);
      
      const user = await redisModel.createUser({
        username: username.trim(),
        password,
        role: 'user'
      });
      
      res.json({
        ...user,
        password
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async toggleUser(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const { id } = req.params;
      const user = await redisModel.getUser(id);
      
      if (!user) {
        return res.status(404).json({ error: 'Пользователь не найден' });
      }

      const updated = await redisModel.updateUser(id, {
        isActive: !user.isActive
      });

      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Stats
  async getStats(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const stats = await redisModel.getStats();
      res.json(stats);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Settings
  async getSettings(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const settings = await redisModel.getSettings();
      res.json(settings);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async updateSettings(req, res) {
    try {
      const redisModel = require('../models/RedisModel');
      const updated = await redisModel.updateSettings(req.body);
      
      // Reinitialize telegram service
      const telegramService = require('../utils/telegram');
      await telegramService.initialize(updated);
      
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async testTelegram(req, res) {
    try {
      const telegramService = require('../utils/telegram');
      const success = await telegramService.testConnection(
        req.body.botToken,
        req.body.chatId
      );
      
      if (success) {
        res.json({ success: true, message: 'Тестовое сообщение отправлено!' });
      } else {
        res.status(400).json({ error: 'Не удалось отправить сообщение' });
      }
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  // Suggestions controllers
  suggestions: {
    async getSuggestions(req, res) {
      try {
        const redisModel = require('../models/RedisModel');
        const suggestions = await redisModel.getAllSuggestions();
        res.json(suggestions);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    },
  
    async approveSuggestion(req, res) {
      try {
        const redisModel = require('../models/RedisModel');
        const { id } = req.params;
        
        // Получаем предложение
        const suggestion = await redisModel.getSuggestion(id);
        if (!suggestion) {
          return res.status(404).json({ error: 'Предложение не найдено' });
        }
        
        // Обновляем статус
        const updated = await redisModel.updateSuggestion(id, {
          status: 'approved',
          processedAt: new Date().toISOString(),
          processedBy: req.session.username
        });
        
        // Если это предложение номинации - создаем номинацию
        if (suggestion.type === 'nomination') {
          const nomination = await redisModel.createNomination({
            title: suggestion.title,
            description: suggestion.description,
            image: suggestion.image || '',
            isSpecial: false
          });
          
          updated.processedResult = `Создана номинация: ${nomination.id}`;
        }
        
        res.json(updated);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    },
  
    async rejectSuggestion(req, res) {
      try {
        const redisModel = require('../models/RedisModel');
        const { id } = req.params;
        
        const updated = await redisModel.updateSuggestion(id, {
          status: 'rejected',
          processedAt: new Date().toISOString(),
          processedBy: req.session.username
        });
        
        res.json(updated);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    },
  
    async deleteSuggestion(req, res) {
      try {
        const redisModel = require('../models/RedisModel');
        const { id } = req.params;
        
        // Удаляем из списка
        await redisModel.redis.lrem('suggestions:list', 0, id);
        // Удаляем саму запись
        await redisModel.redis.del(`suggestion:${id}`);
        
        res.json({ success: true });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    }
  }
};

// ========== ПРОСТЫЕ АВТОРИЗАЦИОННЫЕ РОУТЫ (ПУБЛИЧНЫЕ) ==========

// Информация о текущей сессии
router.get('/simple-me', (req, res) => {
  res.json({
    authenticated: !!req.session.userId,
    session: req.session,
    sessionId: req.sessionID
  });
});

// Простой вход
router.post('/simple-login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'Логин и пароль обязательны' });
    }

    const redisModel = require('../models/RedisModel');
    const user = await redisModel.authenticateUser(username, password);
    
    if (!user) {
      return res.status(401).json({ error: 'Неверные учетные данные' });
    }

    // Сохраняем в сессию
    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.role = user.role;
    req.session.lastLogin = new Date().toISOString();

    res.json({
      success: true,
      message: 'Вход выполнен успешно',
      user: {
        id: user.id,
        username: user.username,
        role: user.role
      },
      session: req.session
    });
    
  } catch (error) {
    console.error('❌ Ошибка входа:', error);
    res.status(500).json({ error: 'Ошибка входа' });
  }
});

// Простой выход
router.post('/simple-logout', (req, res) => {
  // Очищаем сессию
  req.session.userId = null;
  req.session.username = null;
  req.session.role = null;
  
  res.clearCookie('chinaSlaySid');
  res.json({ success: true });
});

// ========== ПУБЛИЧНЫЕ API ==========

// Номинации
router.get('/nominations', simpleControllers.getNominations);
router.get('/nominations/:nominationId/nominees', simpleControllers.getNominees);

// Голосование
router.post('/vote', auth.requireAuth, simpleControllers.vote);

// Предложения
router.post('/suggestions', auth.requireAuth, simpleControllers.createSuggestion);

// Статистика
router.get('/stats', simpleControllers.getStats);

// ========== АДМИН API ==========

// Номинации
router.post('/admin/nominations', auth.requireAdmin, simpleControllers.createNomination);
router.patch('/admin/nominations/:id/toggle', auth.requireAdmin, simpleControllers.toggleNomination);
router.delete('/admin/nominations/:id', auth.requireAdmin, simpleControllers.deleteNomination);

// Номинанты
router.post('/admin/nominations/:nominationId/nominees', auth.requireAdmin, simpleControllers.createNominee);
router.delete('/admin/nominations/:nominationId/nominees/:nomineeId', auth.requireAdmin, simpleControllers.deleteNominee);

// Пользователи
router.get('/admin/users', auth.requireAdmin, async (req, res) => {
    try {
        console.log('🔄 Запрос пользователей через /api/admin/users');
        const redisModel = require('../models/RedisModel');
        const users = await redisModel.getAllUsers();
        
        console.log(`✅ Получено ${users.length} пользователей`);
        res.json(users);
    } catch (error) {
        console.error('❌ Ошибка получения пользователей:', error);
        res.status(500).json({ error: error.message });
    }
});

// Новый маршрут для простого получения пользователей (уже есть)
router.get('/admin/users-simple', auth.requireAdmin, simpleControllers.getUsersSimple);

// Остальные маршруты остаются как есть
router.post('/admin/users', auth.requireAdmin, simpleControllers.createUser);
router.patch('/admin/users/:id/toggle', auth.requireAdmin, simpleControllers.toggleUser);

// Настройки
router.get('/admin/settings', auth.requireAdmin, simpleControllers.getSettings);
router.put('/admin/settings', auth.requireAdmin, simpleControllers.updateSettings);
router.post('/admin/telegram/test', auth.requireAdmin, simpleControllers.testTelegram);

// Предложения
router.get('/admin/suggestions', auth.requireAdmin, simpleControllers.suggestions.getSuggestions);
router.patch('/admin/suggestions/:id/approve', auth.requireAdmin, async (req, res) => {
    try {
        // Используем исправленный метод из SuggestionsController
        const suggestionsController = require('../controllers/SuggestionsController');
        return suggestionsController.approveSuggestion(req, res);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});
router.patch('/admin/suggestions/:id/reject', auth.requireAdmin, simpleControllers.suggestions.rejectSuggestion);
router.delete('/admin/suggestions/:id', auth.requireAdmin, simpleControllers.suggestions.deleteSuggestion);

module.exports = router;