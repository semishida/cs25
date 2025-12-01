const redisModel = require('../models/RedisModel');
const validate = require('../middleware/validation');
const telegramService = require('../utils/telegram');

class SuggestionsController {
  // Получить все предложения (админ)
  async getSuggestions(req, res) {
    try {
      const suggestions = await redisModel.getAllSuggestions();
      res.json(suggestions);
    } catch (error) {
      console.error('Error getting suggestions:', error);
      res.status(500).json({ error: 'Ошибка получения предложений' });
    }
  }

  // Создать предложение
  async createSuggestion(req, res) {
    try {
      const errors = validate.suggestion(req.body);
      if (errors.length > 0) {
        return res.status(400).json({ errors });
      }

      // Добавляем информацию о пользователе
      const suggestionData = {
        ...req.body,
        suggestedBy: req.session.username || 'Аноним'
      };

      const suggestion = await redisModel.createSuggestion(suggestionData);

      // Отправляем уведомление в Telegram
      const settings = await redisModel.getSettings();
      await telegramService.initialize(settings);
      
      await telegramService.sendSuggestionNotification(
        suggestion.type,
        suggestion.title,
        suggestion.description,
        suggestion.suggestedBy,
        suggestion.nominationTitle
      );

      res.status(201).json(suggestion);
    } catch (error) {
      console.error('Error creating suggestion:', error);
      res.status(500).json({ error: 'Ошибка создания предложения' });
    }
  }

  // Обновить статус предложения
  async updateSuggestion(req, res) {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!['pending', 'approved', 'rejected'].includes(status)) {
        return res.status(400).json({ error: 'Некорректный статус' });
      }

      const suggestion = await redisModel.updateSuggestion(id, { status });
      if (!suggestion) {
        return res.status(404).json({ error: 'Предложение не найдено' });
      }

      res.json(suggestion);
    } catch (error) {
      console.error('Error updating suggestion:', error);
      res.status(500).json({ error: 'Ошибка обновления предложения' });
    }
  }

  // Одобрить предложение и создать номинацию/номинанта
  async approveSuggestion(req, res) {
    try {
        const { id } = req.params;
        const suggestion = await redisModel.updateSuggestion(id, { status: 'approved' });
        
        if (!suggestion) {
            return res.status(404).json({ error: 'Предложение не найдена' });
        }

        let result = {};
        let nominationId = req.body.nominationId || suggestion.nominationId; // Используем let вместо const
        
        if (suggestion.type === 'nomination') {
            // Создаем номинацию из предложения
            const nomination = await redisModel.createNomination({
                title: suggestion.title,
                description: suggestion.description,
                isSpecial: false,
                image: suggestion.image || ''
            });
            
            result = {
                success: true,
                message: 'Номинация создана из предложения',
                nomination,
                fromSuggestion: suggestion.id
            };
            
            // Обновляем предложение информацией о созданной номинации
            await redisModel.updateSuggestion(id, {
                processedResult: `Создана номинация: ${nomination.id}`
            });
            
        } else if (suggestion.type === 'nominee') {
            // Если ID номинации не указан, ищем подходящую
            if (!nominationId) {
                const nominations = await redisModel.getAllNominations();
                const regularNominations = nominations.filter(n => n.isActive && !n.isSpecial);
                
                if (regularNominations.length === 0) {
                    return res.status(400).json({ error: 'Нет доступных номинаций для добавления номинанта' });
                }
                
                // Используем первую обычную номинацию
                nominationId = regularNominations[0].id;
            }
            
            const nomination = await redisModel.getNomination(nominationId);
            if (!nomination) {
                return res.status(404).json({ error: 'Номинация не найдена' });
            }

            const nominee = await redisModel.createNominee(nominationId, {
                name: suggestion.title,
                image: suggestion.image || '',
                link: suggestion.link || '',
                gender: suggestion.gender || 'male'
            });
            
            result = {
                success: true,
                message: 'Номинант добавлен из предложения',
                nominee,
                nominationId: nominationId,
                nominationTitle: nomination.title,
                fromSuggestion: suggestion.id
            };
            
            await redisModel.updateSuggestion(id, {
                processedResult: `Добавлен номинант: ${nominee.name} в номинацию "${nomination.title}"`
            });
        }

        res.json(result);
    } catch (error) {
        console.error('Error approving suggestion:', error);
        res.status(500).json({ 
            error: 'Ошибка одобрения предложения',
            details: error.message 
        });
    }
}

}

module.exports = new SuggestionsController();