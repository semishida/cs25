const redisModel = require('../models/RedisModel');
const telegramService = require('../utils/telegram');

class VotingController {
  async vote(req, res) {
    try {
      const { nominationId, nomineeId } = req.body;
      const userId = req.session.userId;

      if (!nominationId || !nomineeId) {
        return res.status(400).json({ error: 'Требуется nominationId и nomineeId' });
      }

      // Проверяем настройки голосования
      const settings = await redisModel.getSettings();
      if (!settings.voting.isActive) {
        return res.status(400).json({ error: 'Голосование приостановлено' });
      }

      // Проверяем, не голосовал ли уже пользователь в этой номинации
      const hasVoted = await redisModel.hasUserVotedInNomination(userId, nominationId);
      if (hasVoted) {
        return res.status(400).json({ error: 'Вы уже голосовали в этой номинации' });
      }

      // Проверяем, существует ли номинация
      const nomination = await redisModel.getNomination(nominationId);
      if (!nomination || !nomination.isActive) {
        return res.status(404).json({ error: 'Номинация не найдена или неактивна' });
      }

      // Проверяем, существует ли номинант
      const nominee = await redisModel.getNominee(nominationId, nomineeId);
      if (!nominee) {
        return res.status(404).json({ error: 'Номинант не найден' });
      }

      // Добавляем голос
      await redisModel.addVote(userId, nominationId, nomineeId);

      // Отправляем уведомление в Telegram
      await telegramService.initialize(settings);
      await telegramService.sendVoteNotification(
        req.session.username,
        nomination.title,
        nominee.name
      );

      res.json({ 
        success: true, 
        message: 'Ваш голос учтен!',
        nomination: nomination.title,
        nominee: nominee.name
      });
    } catch (error) {
      console.error('Error voting:', error);
      res.status(500).json({ error: 'Ошибка при голосовании' });
    }
  }
}

module.exports = new VotingController();