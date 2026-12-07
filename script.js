// ===== STATE =====
let currentFile = null;
let currentTemplate = null;
let currentExtractedText = '';
let uploadedDocuments = JSON.parse(localStorage.getItem('hc_documents') || '[]');

// ===== TOAST =====
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    toast.style.transition = 'all 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ===== MODAL =====
function openModal(name) {
  const modal = document.getElementById('modal-' + name);
  if (modal) modal.classList.add('active');
}

function closeModal(name) {
  const modal = document.getElementById('modal-' + name);
  if (modal) modal.classList.remove('active');
}

document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.remove('active');
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
  }
});

// ===== NAVIGATION =====
function showHome() {
  document.getElementById('homePage').style.display = 'block';
  document.getElementById('analysisPage').classList.remove('active');
  document.getElementById('templatesPage').classList.remove('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showTemplatesPage() {
  document.getElementById('homePage').style.display = 'none';
  document.getElementById('analysisPage').classList.remove('active');
  document.getElementById('templatesPage').classList.add('active');
  renderTemplatesPage();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showAnalysisPage() {
  document.getElementById('homePage').style.display = 'none';
  document.getElementById('templatesPage').classList.remove('active');
  document.getElementById('analysisPage').classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function scrollToSection(id) {
  showHome();
  setTimeout(() => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }, 100);
}

// ===== FILE UPLOAD =====
const uploadZone = document.getElementById('uploadZone');

uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadZone.classList.add('dragover');
});

uploadZone.addEventListener('dragleave', () => {
  uploadZone.classList.remove('dragover');
});

uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) processFile(file);
});

function handleFileSelect(event) {
  const file = event.target.files[0];
  if (file) processFile(file);
}

function processFile(file) {
  const allowed = ['application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'];
  const ext = file.name.split('.').pop().toLowerCase();

  if (!allowed.includes(file.type) && !['pdf','doc','docx','txt'].includes(ext)) {
    showToast('Неподдерживаемый формат файла', 'error');
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    showToast('Файл слишком большой (макс. 10 МБ)', 'error');
    return;
  }

  if (ext === 'doc') {
    showToast('Формат .doc устарел. Сохраните файл как .docx', 'warning');
    return;
  }

  currentFile = file;
  document.getElementById('fileName').textContent = file.name;
  document.getElementById('fileSize').textContent = formatFileSize(file.size);
  document.getElementById('uploadedFile').classList.add('active');
  document.getElementById('analyzeBtn').disabled = false;
  showToast('Файл загружен: ' + file.name, 'success');
}

function removeFile() {
  currentFile = null;
  currentExtractedText = '';
  document.getElementById('uploadedFile').classList.remove('active');
  document.getElementById('fileInput').value = '';
  document.getElementById('analyzeBtn').disabled = true;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' КБ';
  return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
}

// ===== TEXT EXTRACTION =====
async function extractText(file) {
  const ext = file.name.split('.').pop().toLowerCase();

  if (ext === 'txt') {
    return await readTextFile(file);
  } else if (ext === 'pdf') {
    return await readPdfFile(file);
  } else if (ext === 'docx') {
    return await readDocxFile(file);
  } else {
    throw new Error('Неподдерживаемый формат');
  }
}

function readTextFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Ошибка чтения файла'));
    reader.readAsText(file, 'UTF-8');
  });
}

async function readPdfFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let fullText = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map(item => item.str)
      .join(' ')
      .replace(/\s+/g, ' ');
    fullText += pageText + '\n\n';
  }

  return fullText.trim();
}

async function readDocxFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value;
}

// ===== DOCUMENT ANALYSIS =====
function analyzeDocument(text, fileName) {
  const findings = [];
  const lowerText = text.toLowerCase();

  // Разбиваем текст на пункты/абзацы
  const paragraphs = text
    .split(/\n+/)
    .map(p => p.trim())
    .filter(p => p.length > 10);

  // 1. Определяем тип договора
  const contractType = detectContractType(lowerText, fileName);
  findings.push({
    type: 'safe',
    label: '✓ Тип договора',
    text: `Определён тип: ${contractType}.`
  });

  // 2. Проверяем наличие сторон
  const hasParties = /сторон[аы]|заказчик|исполнитель|продавец|покупатель|арендодатель|арендатор|заимодавец|заёмщик/i.test(text);
  if (hasParties) {
    findings.push({
      type: 'safe',
      label: '✓ Стороны договора',
      text: 'Стороны договора указаны.'
    });
  } else {
    findings.push({
      type: 'risk',
      label: '! Риск',
      text: 'Не удалось определить стороны договора. Убедитесь, что указаны все участники сделки.'
    });
  }

  // 3. Предмет договора
  const hasSubject = /предмет|объект|услуг|работ|товар|имуществ/i.test(text);
  if (hasSubject) {
    findings.push({
      type: 'safe',
      label: '✓ Предмет договора',
      text: 'Предмет договора описан.'
    });
  } else {
    findings.push({
      type: 'risk',
      label: '! Риск',
      text: 'Предмет договора не определён или описан неясно.'
    });
  }

  // 4. Срок действия
  const termMatch = text.match(/(\d+)\s*(лет|год|месяц|дн|день|недел)/i);
  if (termMatch) {
    const num = parseInt(termMatch[1]);
    const unit = termMatch[2].toLowerCase();
    let months = num;
    if (unit.includes('лет') || unit.includes('год')) months = num * 12;

    if (months > 36) {
      findings.push({
        type: 'warning',
        label: '! Внимание',
        text: `Срок действия договора: ${num} ${termMatch[2]} — значительно превышает обычную практику.`
      });
    } else if (months > 12) {
      findings.push({
        type: 'warning',
        label: '! Внимание',
        text: `Срок действия договора: ${num} ${termMatch[2]}. Убедитесь, что это соответствует вашим интересам.`
      });
    } else {
      findings.push({
        type: 'safe',
        label: '✓ Срок действия',
        text: `Срок договора: ${num} ${termMatch[2]} — в пределах нормы.`
      });
    }
  } else {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Срок действия договора не указан или не удалось его определить.'
    });
  }

  // 5. Неограниченная ответственность
  if (/неограниченн.*ответственн|ответственн.*неограниченн/i.test(text)) {
    findings.push({
      type: 'risk',
      label: '! Риск',
      text: 'Обнаружена неограниченная ответственность одной из сторон. Это может привести к значительным финансовым потерям.'
    });
  }

  // 6. Косвенные убытки
  if (/косвенн|случайн|последующ.*убытк/i.test(text)) {
    findings.push({
      type: 'risk',
      label: '! Риск',
      text: 'Упоминаются косвенные, случайные или последующие убытки. Проверьте, не возлагается ли на вас ответственность за них.'
    });
  }

  // 7. Штрафы и неустойки
  const penaltyMatch = text.match(/(\d+)\s*%\s*(штраф|неустойк|пени)/i) ||
                       text.match(/(штраф|неустойк|пени).*?(\d+)\s*%/i);
  if (penaltyMatch) {
    const percent = parseInt(penaltyMatch[1] || penaltyMatch[2]);
    if (percent > 20) {
      findings.push({
        type: 'risk',
        label: '! Риск',
        text: `Высокий размер неустойки: ${percent}%. Суд может снизить его, но это потребует времени.`
      });
    } else if (percent > 10) {
      findings.push({
        type: 'warning',
        label: '! Внимание',
        text: `Размер неустойки: ${percent}%. Выше среднерыночного уровня.`
      });
    } else {
      findings.push({
        type: 'safe',
        label: '✓ Неустойка',
        text: `Размер неустойки: ${percent}% — в пределах разумного.`
      });
    }
  }

  // 8. Одностороннее расторжение
  if (/односторонн.*расторж|расторж.*односторонн|вправе.*расторгнуть.*без/i.test(text)) {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Договор может быть расторгнут одной из сторон в одностороннем порядке. Уточните условия уведомления.'
    });
  }

  // 9. Форс-мажор
  if (/форс.?мажор|непреодолим.*сил|обстоятельств.*непреодолим/i.test(text)) {
    findings.push({
      type: 'safe',
      label: '✓ Форс-мажор',
      text: 'Условие о форс-мажоре присутствует.'
    });
  } else {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Отсутствует условие о форс-мажоре. Рекомендуется добавить.'
    });
  }

  // 10. Разрешение споров
  if (/разреш.*спор|арбитраж|третейск|суд.*компетенц|подсудност/i.test(text)) {
    findings.push({
      type: 'safe',
      label: '✓ Разрешение споров',
      text: 'Порядок разрешения споров определён.'
    });
  } else {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Не найден раздел о порядке разрешения споров.'
    });
  }

  // 11. Конфиденциальность
  if (/конфиденц|неразглаш|коммерч.*тайн/i.test(text)) {
    findings.push({
      type: 'safe',
      label: '✓ Конфиденциальность',
      text: 'Условие о конфиденциальности присутствует.'
    });
  }

  // 12. Автоматическая пролонгация
  if (/автомат.*пролонгац|пролонгац.*автомат|автомат.*продлев|продлев.*автомат/i.test(text)) {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Договор продлевается автоматически. Убедитесь, что вы хотите продолжать сотрудничество после окончания срока.'
    });
  }

  // 13. Подсудность (выбор суда)
  if (/арбитраж.*суд|третейск.*суд/i.test(text)) {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Споры передаются в арбитражный/третейский суд. Проверьте, удобно ли вам это.'
    });
  }

  // 14. Изменение условий в одностороннем порядке
  if (/измен.*услов.*односторонн|односторонн.*измен.*услов/i.test(text)) {
    findings.push({
      type: 'risk',
      label: '! Риск',
      text: 'Одна из сторон может изменять условия договора в одностороннем порядке.'
    });
  }

  // 15. Оплата и цены
  if (/оплат|цена|стоимост|сумм.*договор/i.test(text)) {
    findings.push({
      type: 'safe',
      label: '✓ Оплата',
      text: 'Условия оплаты/стоимости описаны.'
    });
  } else {
    findings.push({
      type: 'risk',
      label: '! Риск',
      text: 'Не найдены условия об оплате или стоимости.'
    });
  }

  // 16. Аванс/предоплата
  if (/аванс|предоплат/i.test(text)) {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Предусмотрен аванс/предоплата. Убедитесь, что условия возврата прописаны.'
    });
  }

  // 17. Проверка длины документа
  if (text.length < 200) {
    findings.push({
      type: 'warning',
      label: '! Внимание',
      text: 'Документ очень короткий. Возможно, это не полный текст договора.'
    });
  }

  // 18. Персональные данные
  if (/персональн.*данн|обработк.*данн/i.test(text)) {
    findings.push({
      type: 'safe',
      label: '✓ Персональные данные',
      text: 'Условия обработки персональных данных присутствуют.'
    });
  }

  return findings;
}

function detectContractType(text, fileName) {
  const name = (fileName + ' ' + text).toLowerCase();

  if (/купл[ия].*продаж|продаж|купл/i.test(name)) return 'Купля-продажа';
  if (/аренд|найм/i.test(name)) return 'Аренда';
  if (/неразглаш|nda|конфиденц/i.test(name)) return 'NDA (Неразглашение)';
  if (/услуг|исполн.*работ/i.test(name)) return 'Оказание услуг';
  if (/заём|займ/i.test(name)) return 'Заём';
  if (/подряд/i.test(name)) return 'Подряд';
  if (/поставк/i.test(name)) return 'Поставка';
  if (/трудов|работник|работодат/i.test(name)) return 'Трудовой договор';
  if (/доверенност/i.test(name)) return 'Доверенность';

  return 'Договор (тип не определён)';
}

// ===== START ANALYSIS =====
async function startAnalysis() {
  if (!currentFile) return;

  document.getElementById('uploadActions').style.display = 'none';
  document.getElementById('uploadedFile').style.display = 'none';
  document.getElementById('uploadZone').style.display = 'none';
  document.getElementById('analyzingState').classList.add('active');

  const steps = [
    'Читаем документ...',
    'Извлекаем текст...',
    'Анализируем условия...',
    'Ищем риски...',
    'Формируем отчёт...'
  ];

  let step = 0;
  const stepInterval = setInterval(() => {
    if (step < steps.length) {
      document.getElementById('analyzingText').textContent = steps[step];
      step++;
    }
  }, 700);

  try {
    const text = await extractText(currentFile);

    if (!text || text.trim().length < 20) {
      throw new Error('Не удалось извлечь текст из документа. Возможно, файл повреждён или содержит только изображения.');
    }

    currentExtractedText = text;

    // Имитация задержки анализа
    await new Promise(r => setTimeout(r, 1500));

    clearInterval(stepInterval);
    closeModal('upload');
    resetUploadModal();

    const findings = analyzeDocument(text, currentFile.name);
    displayAnalysisResults(currentFile.name, text, findings);

    // Сохраняем в localStorage
    uploadedDocuments.push({
      name: currentFile.name,
      date: new Date().toISOString(),
      findings: findings,
      textLength: text.length
    });
    localStorage.setItem('hc_documents', JSON.stringify(uploadedDocuments));

    showToast('Анализ завершён: найдено ' + findings.length + ' пунктов', 'success');
  } catch (error) {
    clearInterval(stepInterval);
    resetUploadModal();
    showToast('Ошибка: ' + error.message, 'error');
  }
}

function displayAnalysisResults(fileName, text, findings) {
  const safe = findings.filter(f => f.type === 'safe').length;
  const warning = findings.filter(f => f.type === 'warning').length;
  const risk = findings.filter(f => f.type === 'risk').length;

  document.getElementById('statSafe').textContent = safe;
  document.getElementById('statWarning').textContent = warning;
  document.getElementById('statRisk').textContent = risk;
  document.getElementById('analysisDocTitle').textContent = fileName;

  // Показываем первые 3000 символов текста
  const previewText = text.length > 3000 ? text.substring(0, 3000) + '\n\n... (показаны первые 3000 символов)' : text;
  document.getElementById('analysisDocText').textContent = previewText;

  const list = document.getElementById('findingsList');
  list.innerHTML = '';

  // Сортируем: сначала риски, потом предупреждения, потом безопасные
  const order = { risk: 0, warning: 1, safe: 2 };
  findings.sort((a, b) => order[a.type] - order[b.type]);

  findings.forEach(f => {
    const item = document.createElement('div');
    item.className = 'finding-item ' + f.type;
    item.innerHTML = `<div class="label">${f.label}</div>${f.text}`;
    list.appendChild(item);
  });

  showAnalysisPage();
}

function resetUploadModal() {
  document.getElementById('uploadActions').style.display = 'flex';
  document.getElementById('uploadedFile').style.display = 'flex';
  document.getElementById('uploadZone').style.display = 'block';
  document.getElementById('analyzingState').classList.remove('active');
  document.getElementById('analyzeBtn').disabled = true;
  removeFile();
}

function rerunAnalysis() {
  if (!currentExtractedText) {
    showToast('Сначала загрузите документ', 'warning');
    return;
  }

  showToast('Перезапуск анализа...', 'success');
  const fill = document.getElementById('progressFill');
  const percent = document.getElementById('progressPercent');
  fill.style.width = '0%';
  percent.textContent = '0';

  let p = 0;
  const interval = setInterval(() => {
    p += Math.random() * 15;
    if (p >= 100) {
      p = 100;
      clearInterval(interval);

      const findings = analyzeDocument(currentExtractedText, 'Текущий документ');
      displayAnalysisResults('Текущий документ', currentExtractedText, findings);
      showToast('Анализ завершён', 'success');
    }
    fill.style.width = p + '%';
    percent.textContent = Math.round(p);
  }, 150);
}

// ===== TEMPLATE =====
function openTemplateModal(name) {
  currentTemplate = name;
  document.getElementById('templateTitle').textContent = 'Шаблон: ' + name;
  document.getElementById('tplParty1').value = '';
  document.getElementById('tplParty2').value = '';
  document.getElementById('tplSubject').value = '';
  document.getElementById('tplTerm').value = '';
  document.getElementById('tplPrice').value = '';
  openModal('template');
}

function generateTemplate() {
  const p1 = document.getElementById('tplParty1').value.trim();
  const p2 = document.getElementById('tplParty2').value.trim();
  const subject = document.getElementById('tplSubject').value.trim();

  if (!p1 || !p2 || !subject) {
    showToast('Заполните обязательные поля', 'error');
    return;
  }

  const docText =
    `ДОГОВОР: ${currentTemplate.toUpperCase()}\n\n` +
    `Сторона 1: ${p1}\n` +
    `Сторона 2: ${p2}\n\n` +
    `ПРЕДМЕТ: ${subject}\n\n` +
    `СРОК: ${document.getElementById('tplTerm').value || 'не указан'}\n` +
    `СУММА: ${document.getElementById('tplPrice').value || 'не указана'}\n\n` +
    `Дата составления: ${new Date().toLocaleDateString('ru-RU')}\n\n` +
    `Подписи сторон:\n_________________ / ${p1}\n_________________ / ${p2}`;

  const findings = analyzeDocument(docText, currentTemplate);
  displayAnalysisResults(currentTemplate + ' (создан)', docText, findings);

  closeModal('template');
  showToast('Договор создан и проанализирован', 'success');
}

function renderTemplatesPage() {
  const templates = [
    { name: 'Купля-продажа', desc: 'Передача имущества и порядок расчётов' },
    { name: 'Аренда', desc: 'Срок, арендная плата и обязанности сторон' },
    { name: 'Неразглашение (NDA)', desc: 'Конфиденциальность и защита информации' },
    { name: 'Оказание услуг', desc: 'Объём работ, оплата и приёмка результата' },
    { name: 'Заём', desc: 'Сумма, проценты и порядок возврата' },
    { name: 'Подряд', desc: 'Выполнение работ по заданию заказчика' },
    { name: 'Поставка', desc: 'Регулярные поставки товаров' },
    { name: 'Трудовой договор', desc: 'Отношения работодателя и работника' }
  ];

  const grid = document.getElementById('templatesPageGrid');
  grid.innerHTML = '';
  templates.forEach(t => {
    const card = document.createElement('div');
    card.className = 'template-card';
    card.onclick = () => openTemplateModal(t.name);
    card.innerHTML = `
      <div class="template-preview">
        <div class="mini-doc">
          <div class="doc-title">${t.name}</div>
          <div class="doc-subtitle">ШАБЛОН</div>
          <div class="doc-item"><strong>Готов к заполнению</strong></div>
          <div class="doc-item">${t.desc}</div>
        </div>
      </div>
      <div class="template-info">
        <h3>${t.name}</h3>
        <p>${t.desc}</p>
        <a class="select-link">Использовать шаблон →</a>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ===== FORM HANDLERS =====
function handleLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass = document.getElementById('loginPassword').value;
  if (!email || !pass) {
    showToast('Заполните все поля', 'error');
    return;
  }
  closeModal('login');
  showToast('Вы успешно вошли!', 'success');
  document.getElementById('loginEmail').value = '';
  document.getElementById('loginPassword').value = '';
}

function handleRegister() {
  const name = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const pass = document.getElementById('regPassword').value;
  if (!name || !email || !pass) {
    showToast('Заполните все поля', 'error');
    return;
  }
  if (pass.length < 8) {
    showToast('Пароль должен содержать минимум 8 символов', 'error');
    return;
  }
  closeModal('register');
  showToast('Аккаунт создан! Добро пожаловать, ' + name, 'success');
  document.getElementById('regName').value = '';
  document.getElementById('regEmail').value = '';
  document.getElementById('regPassword').value = '';
}

function submitCheck() {
  const name = document.getElementById('checkName').value.trim();
  const email = document.getElementById('checkEmail').value.trim();
  if (!name || !email) {
    showToast('Заполните имя и email', 'error');
    return;
  }
  closeModal('check');
  showToast('Заявка отправлена! Мы свяжемся с вами в течение 24 часов', 'success');
  document.getElementById('checkName').value = '';
  document.getElementById('checkEmail').value = '';
  document.getElementById('checkPhone').value = '';
  document.getElementById('checkComment').value = '';
}

function submitLawyer() {
  const name = document.getElementById('lawyerName').value.trim();
  const contact = document.getElementById('lawyerContact').value.trim();
  const task = document.getElementById('lawyerTask').value.trim();
  if (!name || !contact || !task) {
    showToast('Заполните все поля', 'error');
    return;
  }
  closeModal('lawyer');
  showToast('Заявка отправлена юристу!', 'success');
  document.getElementById('lawyerName').value = '';
  document.getElementById('lawyerContact').value = '';
  document.getElementById('lawyerTask').value = '';
}

function submitBusiness() {
  const company = document.getElementById('bizCompany').value.trim();
  const email = document.getElementById('bizEmail').value.trim();
  if (!company || !email) {
    showToast('Заполните все поля', 'error');
    return;
  }
  closeModal('business');
  showToast('Заявка принята! Менеджер свяжется с вами', 'success');
  document.getElementById('bizCompany').value = '';
  document.getElementById('bizEmail').value = '';
}

// ===== ACTIONS =====
function shareDocument() {
  if (navigator.share) {
    navigator.share({ title: 'Honest Contract', text: 'Проверь договор перед подписанием', url: window.location.href });
  } else {
    navigator.clipboard.writeText(window.location.href);
    showToast('Ссылка скопирована в буфер обмена', 'success');
  }
}

function downloadDocument() {
  const text = document.getElementById('analysisDocText').textContent;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'document_analysis.txt';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Документ скачан', 'success');
}

function downloadAnalysis() {
  const title = document.getElementById('analysisDocTitle').textContent;
  const text = document.getElementById('analysisDocText').textContent;
  const safe = document.getElementById('statSafe').textContent;
  const warning = document.getElementById('statWarning').textContent;
  const risk = document.getElementById('statRisk').textContent;

  const report =
    `ОТЧЁТ АНАЛИЗА ДОГОВОРА\n` +
    `========================\n\n` +
    `Документ: ${title}\n` +
    `Дата: ${new Date().toLocaleString('ru-RU')}\n\n` +
    `РЕЗУЛЬТАТЫ:\n` +
    `• Безопасных пунктов: ${safe}\n` +
    `• Требуют внимания: ${warning}\n` +
    `• Рисков: ${risk}\n\n` +
    `СОДЕРЖИМОЕ ДОКУМЕНТА:\n` +
    `------------------------\n` +
    text;

  const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'analysis_report.txt';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Отчёт скачан', 'success');
}

// Initial render
renderTemplatesPage();
