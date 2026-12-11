// =====================================================
//  Telegram Smart Tracker
//  Backend: Google Apps Script. Данные: Google Sheets.
// =====================================================

const HABITS_SHEET = 'Habits';
const CHECKS_SHEET = 'Checks';

// PRO: XP за одну выполненную отметку и XP на уровень
const XP_PER_CHECK = 10;
const XP_PER_LEVEL = 100;

// PRO: категории привычек (сферы жизни)
const SPHERES = [
  { name: 'Здоровье',    emoji: '🏃' },
  { name: 'Учёба',       emoji: '📚' },
  { name: 'Работа',      emoji: '💼' },
  { name: 'Отдых',       emoji: '🌴' },
  { name: 'Отношения',   emoji: '❤️' },
  { name: 'Развитие',    emoji: '🌱' },
  { name: 'Творчество',  emoji: '🎨' },
  { name: 'Финансы',     emoji: '💰' }
];
const DEFAULT_SPHERE = 'Развитие';
const MAX_NAME_LENGTH = 80;

// Колонки листа Habits (индексы с нуля)
const COL_ID = 0;
const COL_NAME = 1;
const COL_ACTIVE = 2;
const COL_CREATED = 3;
const COL_CATEGORY = 4; // новая колонка, которой нет в Starter Code


// ===================== НАСТРОЙКА =====================

function setupProject() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  PropertiesService
    .getScriptProperties()
    .setProperty('SPREADSHEET_ID', ss.getId());

  let habits = ss.getSheetByName(HABITS_SHEET);
  if (!habits) {
    habits = ss.insertSheet(HABITS_SHEET);
    habits.appendRow(['id', 'name', 'active', 'created_at', 'category']);
  } else if (habits.getRange(1, COL_CATEGORY + 1).getValue() !== 'category') {
    // Таблица создана по старому шаблону — добавляем колонку category
    habits.getRange(1, COL_CATEGORY + 1).setValue('category');
  }

  let checks = ss.getSheetByName(CHECKS_SHEET);
  if (!checks) {
    checks = ss.insertSheet(CHECKS_SHEET);
    checks.appendRow(['habit_id', 'date', 'done']);
  }

  return 'Готово';
}

function getDB_() {
  const id = PropertiesService
    .getScriptProperties()
    .getProperty('SPREADSHEET_ID');
  return SpreadsheetApp.openById(id);
}

function today_() {
  const db = getDB_();
  return Utilities.formatDate(
    new Date(),
    db.getSpreadsheetTimeZone(),
    'yyyy-MM-dd'
  );
}

function normalizeDate_(value, timezone) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, timezone, 'yyyy-MM-dd');
  }
  return String(value).trim();
}

// Последние 7 дат (включая сегодня) в часовом поясе таблицы
function lastDays_(count, timezone) {
  const days = [];
  const now = Date.now();
  for (let i = count - 1; i >= 0; i--) {
    days.push(Utilities.formatDate(
      new Date(now - i * 24 * 60 * 60 * 1000),
      timezone,
      'yyyy-MM-dd'
    ));
  }
  return days;
}


// ===================== КАТЕГОРИИ =====================

function findSphere_(name) {
  const key = String(name || '').trim().toLowerCase().replace(/ё/g, 'е');
  return SPHERES.find(s =>
    s.name.toLowerCase().replace(/ё/g, 'е') === key
  ) || null;
}

function normalizeCategory_(name) {
  const sphere = findSphere_(name);
  return sphere ? sphere.name : DEFAULT_SPHERE;
}

function sphereEmoji_(name) {
  const sphere = findSphere_(name);
  return sphere ? sphere.emoji : '🌱';
}

function getSpheres() {
  return SPHERES;
}


// ===================== CRUD =====================

// CREATE
function addHabit(name, category) {
  name = String(name || '').trim();

  if (!name) {
    throw new Error('Введите название');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error('Название слишком длинное (максимум ' + MAX_NAME_LENGTH + ' символов)');
  }

  const db = getDB_();
  const sheet = db.getSheetByName(HABITS_SHEET);
  const id = 'H' + Date.now() + Math.floor(Math.random() * 1000);

  sheet.appendRow([
    id,
    name,
    true,
    new Date(),
    normalizeCategory_(category)
  ]);

  return getHabits();
}

// READ
function getHabits() {
  const db = getDB_();
  const timezone = db.getSpreadsheetTimeZone();

  const habitRows = db.getSheetByName(HABITS_SHEET).getDataRange().getValues();
  const checkRows = db.getSheetByName(CHECKS_SHEET).getDataRange().getValues();

  const date = today_();
  const completed = new Set();

  for (let i = 1; i < checkRows.length; i++) {
    if (
      normalizeDate_(checkRows[i][1], timezone) === date &&
      checkRows[i][2] === true
    ) {
      completed.add(String(checkRows[i][0]));
    }
  }

  const result = [];
  for (let i = 1; i < habitRows.length; i++) {
    if (habitRows[i][COL_ACTIVE] !== true) continue;

    const category = normalizeCategory_(habitRows[i][COL_CATEGORY]);
    result.push({
      id: String(habitRows[i][COL_ID]),
      name: String(habitRows[i][COL_NAME]),
      category: category,
      emoji: sphereEmoji_(category),
      done: completed.has(String(habitRows[i][COL_ID]))
    });
  }

  return result;
}

function clearTodayChecks_(sheet, rows, id, date, timezone) {
  for (let i = rows.length - 1; i >= 1; i--) {
    if (
      String(rows[i][0]) === String(id) &&
      normalizeDate_(rows[i][1], timezone) === date &&
      rows[i][2] === true
    ) {
      sheet.deleteRow(i + 1);
    }
  }
}

// UPDATE
function toggleHabit(id) {
  if (!getHabits().some(h => h.id === String(id))) {
    throw new Error('Нет такой привычки');
  }

  const db = getDB_();
  const timezone = db.getSpreadsheetTimeZone();
  const sheet = db.getSheetByName(CHECKS_SHEET);
  const rows = sheet.getDataRange().getValues();
  const date = today_();

  for (let i = 1; i < rows.length; i++) {
    if (
      String(rows[i][0]) === String(id) &&
      normalizeDate_(rows[i][1], timezone) === date &&
      rows[i][2] === true
    ) {
      clearTodayChecks_(sheet, rows, id, date, timezone);
      return getHabits();
    }
  }

  sheet.appendRow([id, date, true]);
  return getHabits();
}


// ============ PRO: статистика и XP ============

// Уникальные выполнения: не больше одной отметки на привычку за день
function uniqueChecks_(checkRows, timezone, habitIds) {
  const seen = new Set();
  const list = [];
  for (let i = 1; i < checkRows.length; i++) {
    if (checkRows[i][2] !== true) continue;
    const id = String(checkRows[i][0]);
    if (!habitIds.has(id)) continue;
    const date = normalizeDate_(checkRows[i][1], timezone);
    const key = id + '|' + date;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ id: id, date: date });
  }
  return list;
}

function getStats() {
  const db = getDB_();
  const timezone = db.getSpreadsheetTimeZone();
  const habitRows = db.getSheetByName(HABITS_SHEET).getDataRange().getValues();
  const checkRows = db.getSheetByName(CHECKS_SHEET).getDataRange().getValues();

  const days = lastDays_(7, timezone);
  const daySet = new Set(days);
  const today = days[days.length - 1];

  // Активные привычки
  const habits = [];
  const allIds = new Set();
  for (let i = 1; i < habitRows.length; i++) {
    const id = String(habitRows[i][COL_ID]);
    allIds.add(id);
    if (habitRows[i][COL_ACTIVE] !== true) continue;
    const category = normalizeCategory_(habitRows[i][COL_CATEGORY]);
    habits.push({
      id: id,
      name: String(habitRows[i][COL_NAME]),
      category: category,
      emoji: sphereEmoji_(category),
      count: 0
    });
  }
  const byId = {};
  habits.forEach(h => byId[h.id] = h);

  const checks = uniqueChecks_(checkRows, timezone, allIds);

  // PRO: XP за все выполнения всех привычек
  const xp = checks.length * XP_PER_CHECK;
  const level = 1 + Math.floor(xp / XP_PER_LEVEL);

  // PRO: сколько раз каждая привычка выполнена за 7 дней
  let todayDone = 0;
  checks.forEach(c => {
    const habit = byId[c.id];
    if (!habit) return;
    if (daySet.has(c.date)) habit.count++;
    if (c.date === today) todayDone++;
  });

  return {
    days: days,
    habits: habits,
    xp: xp,
    level: level,
    xpInLevel: xp % XP_PER_LEVEL,
    xpPerLevel: XP_PER_LEVEL,
    todayDone: todayDone,
    todayTotal: habits.length
  };
}

// Для сайта: всё сразу за один запрос
function getDashboard() {
  return { habits: getHabits(), stats: getStats() };
}

function addHabitWeb(name, category) {
  addHabit(name, category);
  return getDashboard();
}

function toggleHabitWeb(id) {
  toggleHabit(id);
  return getDashboard();
}

function bar_(value, max, width) {
  width = width || 10;
  const filled = max ? Math.round(value / max * width) : 0;
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function formatStatsText_(stats) {
  let text = '📊 Последние 7 дней\n\n';
  if (stats.habits.length === 0) {
    text += 'Привычек пока нет.\n';
  }
  stats.habits.forEach(h => {
    text += `${h.emoji} ${h.name} ${h.count}/7 ${bar_(h.count, 7)}\n`;
  });
  text += `\n⭐ XP: ${stats.xp}\n🏆 Level: ${stats.level}`;
  text += `\nДо следующего уровня: ${stats.xpPerLevel - stats.xpInLevel} XP`;
  return text;
}

// ===================== ЭКСПОРТ ДЛЯ AI =====================

function exportForAI() {
  const stats = getStats();

  let text = 'Проанализируй мои привычки за последние 7 дней.\n\n';
  stats.habits.forEach(h => {
    text += `${h.name} (${h.category}): ${h.count}/7\n`;
  });


  text +=
    '\nОтветь кратко:\n' +
    '1. Что получается лучше всего?\n' +
    '2. Где есть проблемы?\n' +
    '3. Какой один небольшой шаг стоит попробовать на следующей неделе?';

  return text;
}


// ===================== WEB =====================

function doGet() {
  return HtmlService
    .createHtmlOutputFromFile('Index')
    .setTitle('Smart Tracker')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}


// ===================== TELEGRAM =====================

function telegramToken_() {
  return PropertiesService
    .getScriptProperties()
    .getProperty('TELEGRAM_TOKEN');
}

function sendTelegram_(chatId, text) {
  const token = telegramToken_();
  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: chatId, text: text })
  });
}

function hasSeenTelegramUpdate_(updateId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const key = 'telegram_update_' + updateId;
    if (cache.get(key)) return true;
    cache.put(key, '1', 21600);
    return false;
  } finally {
    lock.releaseLock();
  }
}

// "/add Пить воду #здоровье" → { name: 'Пить воду', category: 'Здоровье' }
function parseAddCommand_(text) {
  let rest = text.replace(/^\/add(@\w+)?/i, '').trim();
  let category = null;

  const tag = rest.match(/#(\S+)\s*$/);
  if (tag) {
    category = findSphere_(tag[1]) ? findSphere_(tag[1]).name : null;
    if (!category) {
      throw new Error('Нет такой категории: ' + tag[1] + '\nСписок: /spheres');
    }
    rest = rest.slice(0, tag.index).trim();
  }

  return { name: rest, category: category };
}

const HELP_TEXT =
  '🔥 Smart Tracker\n\n' +
  '/list — список на сегодня\n' +
  '/add текст — добавить\n' +
  '/add текст #категория — добавить в категорию\n' +
  '/done номер — выполнить / снять отметку\n' +
  '/stats — статистика, XP и уровень\n' +
  '/spheres — список категорий\n' +
  '/ai — экспорт для AI';

function doPost(e) {
  let chatId = null;

  try {
    const update = JSON.parse(e.postData.contents);

    if (hasSeenTelegramUpdate_(update.update_id)) {
      return HtmlService.createHtmlOutput('ok');
    }
    if (!update.message) {
      return HtmlService.createHtmlOutput('ok');
    }

    chatId = update.message.chat.id;
    const text = String(update.message.text || '').trim();
    const command = text.split(/\s+/)[0].replace(/@\w+$/, '').toLowerCase();

    if (command === '/start' || command === '/help') {
      sendTelegram_(chatId, HELP_TEXT);
    }
    else if (command === '/list') {
      sendHabitList_(chatId);
    }
    else if (command === '/add') {
      const parsed = parseAddCommand_(text);
      if (!parsed.name) {
        sendTelegram_(chatId, 'Напишите название после /add\nНапример: /add Пить воду #здоровье');
      } else {
        addHabit(parsed.name, parsed.category);
        const category = normalizeCategory_(parsed.category);
        sendTelegram_(
          chatId,
          '✅ Добавлено:\n' + parsed.name +
          '\n' + sphereEmoji_(category) + ' ' + category +
          (parsed.category ? '' : ' (по умолчанию)')
        );
      }
    }
    else if (command === '/done') {
      const number = Number(text.split(/\s+/)[1]);
      toggleHabitByNumber_(number);
      sendHabitList_(chatId);
    }
    else if (command === '/stats') {
      sendTelegram_(chatId, formatStatsText_(getStats()));
    }
    else if (command === '/spheres') {
      sendTelegram_(
        chatId,
        '🗂 Категории:\n\n' +
        SPHERES.map(s => `${s.emoji} ${s.name}`).join('\n') +
        '\n\nПример: /add Пробежка #здоровье'
      );
    }
    else if (command === '/ai') {
      sendTelegram_(chatId, exportForAI());
    }
    else {
      sendTelegram_(chatId, 'Не понимаю команду.\nИспользуйте /start');
    }
  } catch (error) {
    console.error(error.stack || error);
    // Своё изменение: бот сообщает об ошибке, а не молчит
    if (chatId) {
      try {
        sendTelegram_(chatId, '⚠️ ' + error.message);
      } catch (sendError) {
        console.error(sendError);
      }
    }
  }

  return HtmlService.createHtmlOutput('ok');
}

function sendHabitList_(chatId) {
  const habits = getHabits();

  if (habits.length === 0) {
    sendTelegram_(chatId, 'Список пока пуст.\nДобавьте: /add Пить воду #здоровье');
    return;
  }

  const done = habits.filter(h => h.done).length;
  let text = `🔥 Сегодня: ${done}/${habits.length}\n\n`;

  habits.forEach((habit, index) => {
    text +=
      `${habit.done ? '✅' : '⬜'} ` +
      `${index + 1}. ${habit.emoji} ${habit.name}\n`;
  });

  text += '\n/done номер';
  sendTelegram_(chatId, text);
}

function toggleHabitByNumber_(number) {
  const habits = getHabits();

  if (!Number.isInteger(number) || number < 1 || number > habits.length) {
    throw new Error('Нет привычки с таким номером. Посмотрите номера: /list');
  }

  return toggleHabit(habits[number - 1].id);
}


// ===================== WEBHOOK =====================

function checkTelegramWebhook() {
  const token = telegramToken_();
  const response = UrlFetchApp.fetch(
    `https://api.telegram.org/bot${token}/getWebhookInfo`
  );
  const info = JSON.parse(response.getContentText()).result;
  console.log(JSON.stringify({
    url: info.url,
    pending_update_count: info.pending_update_count,
    last_error_date: info.last_error_date || null,
    last_error_message: info.last_error_message || null
  }, null, 2));
}

function setTelegramWebhook() {
  const token = telegramToken_();
  const webAppUrl = PropertiesService
    .getScriptProperties()
    .getProperty('WEB_APP_URL');

  const response = UrlFetchApp.fetch(
    `https://api.telegram.org/bot${token}/setWebhook`,
    {
      method: 'post',
      payload: { url: webAppUrl, max_connections: 1 }
    }
  );

  console.log(response.getContentText());
}
