const redisModel = require('../models/RedisModel');

class NominationsController {
  async getNominations(req, res) {
    try {
      const nominations = await redisModel.getAllNominations();
      const activeNominations = nominations.filter(n => n.isActive);
      res.json(activeNominations);
    } catch (error) {
      console.error('Error getting nominations:', error);
      res.status(500).json({ error: 'Ошибка получения номинаций' });
    }
  }

  async getAdminNominations(req, res) {
    try {
      const nominations = await redisModel.getAllNominations();
      res.json(nominations);
    } catch (error) {
      console.error('Error getting admin nominations:', error);
      res.status(500).json({ error: 'Ошибка получения номинаций' });
    }
  }

  async getNominees(req, res) {
    try {
      const { nominationId } = req.params;
      const nominees = await redisModel.getNominees(nominationId);
      res.json(nominees);
    } catch (error) {
      console.error('Error getting nominees:', error);
      res.status(500).json({ error: 'Ошибка получения номинантов' });
    }
  }

  async createNomination(req, res) {
    try {
      const nomination = await redisModel.createNomination(req.body);
      res.status(201).json(nomination);
    } catch (error) {
      console.error('Error creating nomination:', error);
      res.status(500).json({ error: 'Ошибка создания номинации' });
    }
  }

  async updateNomination(req, res) {
    try {
      const { id } = req.params;
      const nomination = await redisModel.updateNomination(id, req.body);
      if (!nomination) {
        return res.status(404).json({ error: 'Номинация не найдена' });
      }
      res.json(nomination);
    } catch (error) {
      console.error('Error updating nomination:', error);
      res.status(500).json({ error: 'Ошибка обновления номинации' });
    }
  }

  async deleteNomination(req, res) {
    try {
      const { id } = req.params;
      const deleted = await redisModel.deleteNomination(id);
      if (!deleted) {
        return res.status(404).json({ error: 'Номинация не найдена' });
      }
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting nomination:', error);
      res.status(500).json({ error: 'Ошибка удаления номинации' });
    }
  }

  async toggleNomination(req, res) {
    try {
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
      console.error('Error toggling nomination:', error);
      res.status(500).json({ error: 'Ошибка изменения статуса номинации' });
    }
  }

  async createNominee(req, res) {
    try {
      const { nominationId } = req.params;
      const nominee = await redisModel.createNominee(nominationId, req.body);
      res.status(201).json(nominee);
    } catch (error) {
      console.error('Error creating nominee:', error);
      res.status(500).json({ error: 'Ошибка создания номинанта' });
    }
  }

  async deleteNominee(req, res) {
    try {
      const { nominationId, nomineeId } = req.params;
      const deleted = await redisModel.deleteNominee(nominationId, nomineeId);
      if (!deleted) {
        return res.status(404).json({ error: 'Номинант не найден' });
      }
      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting nominee:', error);
      res.status(500).json({ error: 'Ошибка удаления номинанта' });
    }
  }
}

module.exports = new NominationsController();