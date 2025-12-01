const redisModel = require('../models/RedisModel');
const telegramService = require('../utils/telegram');

class UsersController {
  async getUsers(req, res) {
    try {
      const users = await redisModel.getAllUsers();
      res.json(users);
    } catch (error) {
      console.error('Error getting users:', error);
      res.status(500).json({ error: 'Ошибка получения пользователей' });
    }
  }

  async createUser(req, res) {
    try {
      const { username } = req.body;
      
      if (!username || username.trim().length < 3) {
        return res.status(400).json({ error: 'Логин должен содержать минимум 3 символа' });
      }

      const existingUser = await redisModel.getUserByUsername(username);
      if (existingUser) {
        return res.status(400).json({ error: 'Пользователь с таким логином уже существует' });
      }

      const password = Math.random().toString(36).slice(-8);
      
      const userData = {
        username: username.trim(),
        password,
        role: 'user'
      };

      const user = await redisModel.createUser(userData);
      
      const settings = await redisModel.getSettings();
      await telegramService.initialize(settings);
      await telegramService.sendNewUserNotification(username, password);

      res.status(201).json({
        ...user,
        password
      });
    } catch (error) {
      console.error('Error creating user:', error);
      res.status(500).json({ error: 'Ошибка создания пользователя' });
    }
  }

  async toggleUser(req, res) {
    try {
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
      console.error('Error toggling user:', error);
      res.status(500).json({ error: 'Ошибка изменения статуса пользователя' });
    }
  }

  async login(req, res) {
    try {
      const { username, password } = req.body;
      
      if (!username || !password) {
        return res.status(400).json({ error: 'Логин и пароль обязательны' });
      }

      const user = await redisModel.authenticateUser(username, password);
      
      if (!user) {
        return res.status(401).json({ error: 'Неверные учетные данные' });
      }

      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = user.role;

      await redisModel.updateUser(user.id, { lastLogin: new Date().toISOString() });

      res.json({
        user,
        session: {
          userId: user.id,
          username: user.username,
          role: user.role
        }
      });
    } catch (error) {
      console.error('Error logging in:', error);
      res.status(500).json({ error: 'Ошибка входа' });
    }
  }

  async logout(req, res) {
    try {
      req.session.destroy((err) => {
        if (err) {
          console.error('Error destroying session:', err);
          return res.status(500).json({ error: 'Ошибка выхода' });
        }
        res.json({ success: true });
      });
    } catch (error) {
      console.error('Error logging out:', error);
      res.status(500).json({ error: 'Ошибка выхода' });
    }
  }

  async getCurrentUser(req, res) {
    try {
      if (!req.session.userId) {
        return res.json({ user: null });
      }

      const user = await redisModel.getUser(req.session.userId);
      if (!user) {
        req.session.destroy();
        return res.json({ user: null });
      }

      res.json({ user });
    } catch (error) {
      console.error('Error getting current user:', error);
      res.status(500).json({ error: 'Ошибка получения данных пользователя' });
    }
  }
}

module.exports = new UsersController();