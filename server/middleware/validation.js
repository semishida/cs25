const validate = {
    nomination: (data) => {
      const errors = [];
      if (!data.title || data.title.trim().length < 2) {
        errors.push('Название должно содержать минимум 2 символа');
      }
      if (!data.description || data.description.trim().length < 10) {
        errors.push('Описание должно содержать минимум 10 символов');
      }
      return errors;
    },
  
    nominee: (data) => {
      const errors = [];
      if (!data.name || data.name.trim().length < 2) {
        errors.push('Имя должно содержать минимум 2 символа');
      }
      if (data.image && !isValidUrl(data.image)) {
        errors.push('Некорректный URL изображения');
      }
      if (data.link && !isValidUrl(data.link)) {
        errors.push('Некорректный URL ссылки');
      }
      return errors;
    },
  
    suggestion: (data) => {
      const errors = [];
      if (!data.title || data.title.trim().length < 2) {
        errors.push('Название должно содержать минимум 2 символа');
      }
      if (!data.description || data.description.trim().length < 10) {
        errors.push('Описание должно содержать минимум 10 символов');
      }
      if (!['nomination', 'nominee'].includes(data.type)) {
        errors.push('Некорректный тип предложения');
      }
      return errors;
    }
  };
  
  function isValidUrl(string) {
    try {
      new URL(string);
      return true;
    } catch (_) {
      return false;
    }
  }
  
  module.exports = validate;