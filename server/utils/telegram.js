const axios = require('axios');

class TelegramService {
  constructor() {
    this.enabled = false;
    this.botToken = '';
    this.chatId = '';
  }

  async initialize(settings) {
    this.enabled = settings.telegram.isEnabled;
    this.botToken = settings.telegram.botToken;
    this.chatId = settings.telegram.chatId;
  }

  async sendMessage(text, parseMode = 'HTML') {
    if (!this.enabled || !this.botToken || !this.chatId) {
      return false;
    }

    try {
      await axios.post(`https://api.telegram.org/bot${this.botToken}/sendMessage`, {
        chat_id: this.chatId,
        text,
        parse_mode: parseMode
      });
      return true;
    } catch (error) {
      console.error('❌ Telegram error:', error.message);
      return false;
    }
  }

  async sendNewUserNotification(username, password) {
    const message = `👤 <b>Новый пользователь</b>\nЛогин: ${username}\nПароль: ${password}`;
    return await this.sendMessage(message);
  }

  async sendVoteNotification(username, nominationTitle, nomineeName) {
    const message = `🗳️ <b>Новый голос</b>\nПользователь: ${username}\nНоминация: ${nominationTitle}\nНоминант: ${nomineeName}`;
    return await this.sendMessage(message);
  }

  async sendSuggestionNotification(type, title, description, suggestedBy, nominationTitle = '') {
    let message = '';
    if (type === 'nomination') {
      message = `💡 <b>Новое предложение номинации</b>\nНоминация: ${title}\nОписание: ${description}\nОт: ${suggestedBy}`;
    } else {
      message = `💡 <b>Новое предложение номинанта</b>\nНоминант: ${title}\nНоминация: ${nominationTitle}\nОбоснование: ${description}\nОт: ${suggestedBy}`;
    }
    return await this.sendMessage(message);
  }

  async testConnection(botToken, chatId) {
    try {
      await axios.post(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        chat_id: chatId,
        text: '🔔 <b>Тестовое сообщение</b>\nБот работает корректно!',
        parse_mode: 'HTML'
      });
      return true;
    } catch (error) {
      console.error('❌ Telegram test error:', error.message);
      return false;
    }
  }
}

module.exports = new TelegramService();