const redisModel = require('../models/RedisModel');

class StatsController {
  async getStats(req, res) {
    try {
      const stats = await redisModel.getStats();
      res.json(stats);
    } catch (error) {
      console.error('Error getting stats:', error);
      res.status(500).json({ error: 'Ошибка получения статистики' });
    }
  }
}

module.exports = new StatsController();