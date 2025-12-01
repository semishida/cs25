const redisModel = require('../models/RedisModel');
const telegramService = require('../utils/telegram');

class SettingsController {
  // Получить настройки
  async getSettings(req, res) {
    try {
      const settings = await redisModel.getSettings();
      res.json(settings);
    } catch (error) {
      console.error('Error getting settings:', error);
      res.status(500).json({ error: 'Ошибка получения настроек' });
    }
  }

  // Обновить настройки
  async updateSettings(req, res) {
    try {
      const updatedSettings = await redisModel.updateSettings(req.body);
      
      // Обновляем Telegram сервис
      await telegramService.initialize(updatedSettings);
      
      res.json(updatedSettings);
    } catch (error) {
      console.error('Error updating settings:', error);
      res.status(500).json({ error: 'Ошибка обновления настроек' });
    }
  }

  // Тест Telegram
  async testTelegram(req, res) {
    try {
      const { botToken, chatId } = req.body;
      
      if (!botToken || !chatId) {
        return res.status(400).json({ error: 'Требуется botToken и chatId' });
      }

      const success = await telegramService.testConnection(botToken, chatId);
      
      if (success) {
        res.json({ 
          success: true, 
          message: 'Тестовое сообщение отправлено успешно!' 
        });
      } else {
        res.status(400).json({ 
          error: 'Не удалось отправить тестовое сообщение. Проверьте токен и chatId.' 
        });
      }
    } catch (error) {
      console.error('Error testing telegram:', error);
      res.status(500).json({ error: 'Ошибка тестирования Telegram' });
    }
  }
}

module.exports = new SettingsController();