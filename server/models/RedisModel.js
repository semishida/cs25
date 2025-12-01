const Redis = require('ioredis');
const { v4: uuidv4 } = require('uuid');

class RedisModel {
  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: process.env.REDIS_PORT || 6379,
      password: process.env.REDIS_PASSWORD || '',
      lazyConnect: true,
      retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        return delay;
      }
    });

    this.redis.on('error', (err) => {
      console.error('❌ Redis error:', err.message);
    });

    this.redis.on('connect', () => {
      console.log('✅ Connected to Redis');
    });
  }

  // Генерация ID
  generateId(prefix = '') {
    return `${prefix}${uuidv4()}`;
  }

  // Ключи Redis
  keys = {
    nominations: 'nominations',
    nomination: (id) => `nomination:${id}`,
    nominees: (nominationId) => `nominees:${nominationId}`,
    nominee: (nominationId, nomineeId) => `nominee:${nominationId}:${nomineeId}`,
    users: 'users',
    user: (id) => `user:${id}`,
    userByUsername: (username) => `user:username:${username}`,
    votes: (userId) => `votes:${userId}`,
    suggestions: 'suggestions',
    suggestion: (id) => `suggestion:${id}`,
    settings: 'settings'
  };

  // Базовые методы
  async setJson(key, data) {
    await this.redis.set(key, JSON.stringify(data));
  }

  async getJson(key) {
    const data = await this.redis.get(key);
    return data ? JSON.parse(data) : null;
  }

  // ========== НОМИНАЦИИ ==========
  async getAllNominations() {
    const nominations = await this.redis.hgetall(this.keys.nominations);
    if (!nominations || Object.keys(nominations).length === 0) {
      return [];
    }
    return Object.values(nominations).map(JSON.parse);
  }

  async getNomination(id) {
    const nomination = await this.redis.hget(this.keys.nominations, id);
    return nomination ? JSON.parse(nomination) : null;
  }

  async createNomination(data) {
    const id = this.generateId('nom_');
    const nomination = {
      id,
      ...data,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await this.redis.hset(this.keys.nominations, id, JSON.stringify(nomination));
    return nomination;
  }

  async updateNomination(id, data) {
    const existing = await this.getNomination(id);
    if (!existing) return null;

    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date().toISOString()
    };

    await this.redis.hset(this.keys.nominations, id, JSON.stringify(updated));
    return updated;
  }

  async deleteNomination(id) {
    await this.redis.hdel(this.keys.nominations, id);
    const nomineeKeys = await this.redis.keys(`nominee:${id}:*`);
    if (nomineeKeys.length > 0) {
      await this.redis.del(...nomineeKeys);
    }
    return true;
  }

  // ========== НОМИНАНТЫ ==========
  async getNominees(nominationId) {
    const pattern = `nominee:${nominationId}:*`;
    const keys = await this.redis.keys(pattern);
    
    if (keys.length === 0) return [];
    
    const nominees = await this.redis.mget(keys);
    return nominees
      .filter(n => n !== null)
      .map(n => JSON.parse(n))
      .sort((a, b) => (b.votes || 0) - (a.votes || 0));
  }

  async getNominee(nominationId, nomineeId) {
    const nominee = await this.redis.get(this.keys.nominee(nominationId, nomineeId));
    return nominee ? JSON.parse(nominee) : null;
  }

  async createNominee(nominationId, data) {
    const id = this.generateId('nm_');
    const nominee = {
      id,
      nominationId,
      ...data,
      votes: 0,
      createdAt: new Date().toISOString()
    };

    await this.redis.set(
      this.keys.nominee(nominationId, id), 
      JSON.stringify(nominee)
    );
    return nominee;
  }

  async updateNomineeVotes(nominationId, nomineeId, increment = 1) {
    const nominee = await this.getNominee(nominationId, nomineeId);
    if (!nominee) return null;

    nominee.votes = (nominee.votes || 0) + increment;
    nominee.updatedAt = new Date().toISOString();

    await this.redis.set(
      this.keys.nominee(nominationId, nomineeId),
      JSON.stringify(nominee)
    );

    return nominee;
  }

  async deleteNominee(nominationId, nomineeId) {
    await this.redis.del(this.keys.nominee(nominationId, nomineeId));
    return true;
  }

  // ========== ПОЛЬЗОВАТЕЛИ ==========
  async getAllUsers() {
    console.log('🔄 Получение всех пользователей...');
    
    try {
      // Получаем все ключи пользователей
      const keys = await this.redis.keys('user:*');
      console.log('   Найдено ключей:', keys.length);
      
      // Фильтруем только ключи пользователей
      const userKeys = keys.filter(key => {
        const isUserKey = key.startsWith('user:') && !key.includes(':username:');
        const isNotSession = !key.includes('session:');
        const isNotVotes = !key.includes('votes:');
        return isUserKey && isNotSession && isNotVotes;
      });
      
      console.log('   Отфильтровано ключей пользователей:', userKeys.length);
      
      if (userKeys.length === 0) {
        console.log('   Нет пользователей в базе');
        return [];
      }
      
      // Получаем всех пользователей
      const usersData = await this.redis.mget(userKeys);
      
      const users = usersData
        .filter(data => data !== null)
        .map(data => {
          try {
            const user = JSON.parse(data);
            // ВОТ ИЗМЕНЕНИЕ: Не удаляем пароль!
            // Просто возвращаем пользователя с паролем
            return {
              id: user.id,
              username: user.username,
              password: user.password || 'не установлен',
              role: user.role || 'user',
              isActive: user.isActive !== false,
              hasVoted: user.hasVoted || false,
              createdAt: user.createdAt || new Date().toISOString(),
              updatedAt: user.updatedAt || null
            };
          } catch (parseError) {
            console.error('   Ошибка парсинга пользователя:', parseError);
            return null;
          }
        })
        .filter(user => user !== null)
        .sort((a, b) => {
          // Сортируем по дате создания (новые сверху)
          const dateA = a.createdAt ? new Date(a.createdAt) : new Date(0);
          const dateB = b.createdAt ? new Date(b.createdAt) : new Date(0);
          return dateB - dateA;
        });
      
      console.log('   Успешно загружено пользователей:', users.length);
      return users;
      
    } catch (error) {
      console.error('❌ Ошибка получения пользователей:', error);
      return [];
    }
  }

  async getUser(id) {
    const user = await this.redis.get(this.keys.user(id));
    return user ? JSON.parse(user) : null;
  }

  async getUserByUsername(username) {
    const userId = await this.redis.get(this.keys.userByUsername(username));
    if (!userId) return null;
    return await this.getUser(userId);
  }

  async createUser(data) {
    const id = this.generateId('usr_');
    const user = {
      id,
      ...data,
      hasVoted: false,
      isActive: true,
      createdAt: new Date().toISOString()
    };

    await this.redis.set(this.keys.user(id), JSON.stringify(user));
    await this.redis.set(this.keys.userByUsername(user.username), id);
    
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  async updateUser(id, data) {
    const existing = await this.getUser(id);
    if (!existing) return null;

    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date().toISOString()
    };

    await this.redis.set(this.keys.user(id), JSON.stringify(updated));
    
    const { password, ...userWithoutPassword } = updated;
    return userWithoutPassword;
  }

  async authenticateUser(username, password) {
    const user = await this.getUserByUsername(username);
    if (!user) {
      console.log(`❌ Пользователь не найден: ${username}`);
      return null;
    }
    
    console.log(`🔍 Проверка пароля для ${username}:`, {
      введенный: password,
      ожидаемый: user.password
    });
    
    // Временно упрощаем проверку для теста
    if (user.password === password && user.isActive) {
      const { password, ...userWithoutPassword } = user;
      console.log(`✅ Авторизация успешна: ${username}`);
      return userWithoutPassword;
    }
    
    console.log(`❌ Неверный пароль для: ${username}`);
    return null;
  }

  // ========== ГОЛОСА ==========
  async getUserVotes(userId) {
    const votes = await this.redis.hgetall(this.keys.votes(userId));
    return votes || {};
  }

  async addVote(userId, nominationId, nomineeId) {
    await this.redis.hset(this.keys.votes(userId), nominationId, nomineeId);
    await this.updateUser(userId, { hasVoted: true });
    await this.updateNomineeVotes(nominationId, nomineeId, 1);
    return true;
  }

  async hasUserVotedInNomination(userId, nominationId) {
    const vote = await this.redis.hget(this.keys.votes(userId), nominationId);
    return vote !== null;
  }

  // ========== ПРЕДЛОЖЕНИЯ ==========
async getSuggestion(id) {
    const suggestion = await this.redis.get(`suggestion:${id}`);
    return suggestion ? JSON.parse(suggestion) : null;
  }
  
  async updateSuggestion(id, data) {
    const existing = await this.getSuggestion(id);
    if (!existing) return null;
  
    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date().toISOString()
    };
  
    await this.redis.set(`suggestion:${id}`, JSON.stringify(updated));
    return updated;
  }

  // ========== НАСТРОЙКИ ==========
  async getSettings() {
    const settings = await this.getJson(this.keys.settings);
    if (!settings) {
      const defaultSettings = {
        telegram: {
          botToken: '',
          chatId: '',
          isEnabled: false
        },
        voting: {
          isActive: true,
          maxVotesPerUser: 10
        },
        system: {
          allowSuggestions: true,
          allowVoting: true
        }
      };
      await this.setJson(this.keys.settings, defaultSettings);
      return defaultSettings;
    }
    return settings;
  }

  async updateSettings(data) {
    const existing = await this.getSettings();
    const updated = {
      ...existing,
      ...data
    };
    
    await this.setJson(this.keys.settings, updated);
    return updated;
  }

  // ========== СТАТИСТИКА ==========
  async getStats() {
    const nominations = await this.getAllNominations();
    const users = await this.getAllUsers();
    
    let totalVotes = 0;
    const votesCount = {};
    const userKeys = await this.redis.keys('votes:*');
    
    for (const key of userKeys) {
      const userVotes = await this.redis.hgetall(key);
      if (userVotes && Object.keys(userVotes).length > 0) {
        totalVotes += Object.keys(userVotes).length;
        
        Object.keys(userVotes).forEach(nominationId => {
          votesCount[nominationId] = (votesCount[nominationId] || 0) + 1;
        });
      }
    }

    const nomineesCount = {};
    for (const nomination of nominations) {
      const nominees = await this.getNominees(nomination.id);
      nomineesCount[nomination.id] = nominees.length;
    }

    return {
      totalUsers: users.length,
      activeUsers: users.filter(u => u.isActive).length,
      votedUsers: users.filter(u => u.hasVoted).length,
      totalVotes,
      totalNominations: nominations.filter(n => n.isActive).length,
      pendingSuggestions: 0,
      nomineesCount,
      votesCount
    };
  }
  // ========== ПРЕДЛОЖЕНИЯ ==========
  async createSuggestion(data) {
    const id = this.generateId('sug_');
    const suggestion = {
        id,
        ...data,
        status: 'pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    // Сохраняем в Redis
    await this.redis.set(`suggestion:${id}`, JSON.stringify(suggestion));
    
    // Добавляем в список предложений
    await this.redis.lpush('suggestions:list', id);
    
    return suggestion;
}


async getSuggestion(id) {
  const suggestion = await this.redis.get(`suggestion:${id}`);
  return suggestion ? JSON.parse(suggestion) : null;
}

async getAllSuggestions() {
  try {
    // Получаем все ID предложений
    const suggestionIds = await this.redis.lrange('suggestions:list', 0, -1);
    
    if (suggestionIds.length === 0) {
      return [];
    }
    
    // Получаем все предложения
    const suggestions = [];
    for (const id of suggestionIds) {
      const suggestion = await this.redis.get(`suggestion:${id}`);
      if (suggestion) {
        suggestions.push(JSON.parse(suggestion));
      }
    }
    
    // Сортируем по дате создания (новые сверху)
    return suggestions.sort((a, b) => 
      new Date(b.createdAt) - new Date(a.createdAt)
    );
  } catch (error) {
    console.error('Error getting suggestions:', error);
    return [];
  }
}

async updateSuggestion(id, data) {
  const existing = await this.getSuggestion(id);
  if (!existing) return null;

  const updated = {
    ...existing,
    ...data,
    updatedAt: new Date().toISOString()
  };

  await this.redis.set(`suggestion:${id}`, JSON.stringify(updated));
  return updated;
}

async deleteSuggestion(id) {
  // Удаляем из списка
  await this.redis.lrem('suggestions:list', 0, id);
  // Удаляем саму запись
  await this.redis.del(`suggestion:${id}`);
  return true;
}

  
  async getAllSuggestions() {
    try {
      // Получаем все ID предложений
      const suggestionIds = await this.redis.lrange('suggestions:list', 0, -1);
      
      if (suggestionIds.length === 0) {
        return [];
      }
      
      // Получаем все предложения
      const suggestions = [];
      for (const id of suggestionIds) {
        const suggestion = await this.redis.get(`suggestion:${id}`);
        if (suggestion) {
          suggestions.push(JSON.parse(suggestion));
        }
      }
      
      // Сортируем по дате создания (новые сверху)
      return suggestions.sort((a, b) => 
        new Date(b.createdAt) - new Date(a.createdAt)
      );
    } catch (error) {
      console.error('Error getting suggestions:', error);
      return [];
    }
  }

  // ========== ИНИЦИАЛИЗАЦИЯ ДАННЫХ ==========
  async initializeDefaultData() {
    const users = await this.getAllUsers();
    if (users.length === 0) {
        console.log('📦 Initializing default data...');
        
        // Создаем администратора
        const admin = await this.createUser({
            username: 'admin',
            password: 'admin123',
            role: 'admin'
        });

        // Создаем тестового пользователя
        const testUser = await this.createUser({
            username: 'test',
            password: 'test123',
            role: 'user'
        });

        // Создаем еще несколько тестовых пользователей
        for (let i = 1; i <= 5; i++) {
            await this.createUser({
                username: `user${i}`,
                password: `pass${i}23`,
                role: 'user'
            });
        }

        console.log('✅ Users created:', {
            admin: admin.username,
            test: testUser.username,
            total: users.length + 7 // admin + test + 5 users
        });

      console.log('✅ Users created:', {
        admin: admin.username,
        test: testUser.username
      });

      // Создаем основные номинации
      const nominationsData = [
        {
          title: 'China King',
          description: 'Лучший представитель мужского пола',
          image: 'https://images.unsplash.com/photo-1535016120720-40c646be5580?w=400&h=300&fit=crop',
          isSpecial: true
        },
        {
          title: 'China Queen',
          description: 'Лучшая представительница женского пола',
          image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=400&h=300&fit=crop',
          isSpecial: true
        },
        {
          title: 'Лучший стиль',
          description: 'За самый яркий и запоминающийся образ',
          image: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=400&h=300&fit=crop',
          isSpecial: false
        }
      ];

      for (const nomData of nominationsData) {
        const nomination = await this.createNomination(nomData);
        
        const malePhotos = [
          'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200&h=200&fit=crop&crop=face',
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop&crop=face'
        ];
        
        const femalePhotos = [
          'https://images.unsplash.com/photo-1494790108755-2616b612b786?w=200&h=200&fit=crop&crop=face',
          'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=200&h=200&fit=crop&crop=face'
        ];
        
        const isMaleNomination = nomData.title.includes('King');
        
        for (let i = 1; i <= 2; i++) {
          await this.createNominee(nomination.id, {
            name: isMaleNomination ? `Участник ${i}` : `Участница ${i}`,
            image: isMaleNomination ? malePhotos[i-1] : femalePhotos[i-1],
            link: 'https://instagram.com/example',
            gender: isMaleNomination ? 'male' : 'female'
          });
        }

        console.log(`✅ Nomination "${nomination.title}" created with 2 nominees`);
      }

      console.log('✅ Default data initialization completed');
    } else {
      console.log('✅ Using existing data');
    }
  }
}

module.exports = new RedisModel();