'use strict';

/*
 * Norm file format (JSON):
 * {
 *   "sourceUrl": "https://gto.ru/normativy/",
 *   "verifiedAt": "YYYY-MM-DD",
 *   "rules": [{
 *     "ageMin": 18, "ageMax": 24, "gender": "мужской",
 *     "exercise": "Бег 100 м", "unit": "с", "direction": "lower",
 *     "bronze": 15.0, "silver": 14.0, "gold": 13.0,
 *     "category": "скорость"
 *   }],
 *   "awardRequirements": [{
 *     "ageMin":18,"ageMax":24,"gender":"мужской",
 *     "bronze":{"minimumTests":5,"requiredCategories":["скорость","сила"]},
 *     "silver":{"minimumTests":5,"requiredCategories":["скорость","сила"]},
 *     "gold":{"minimumTests":5,"requiredCategories":["скорость","сила"]}
 *   }]
 * }
 * Numerical values are deliberately not bundled: only import verified current norms.
 */
(() => {
  const NORM_KEY = 'fiz-progress-gto-norms-v1';
  const $ = (id) => document.getElementById(id);
  const form = $('studentForm');
  const ageInput = $('studentAge');
  const genderInput = $('studentGender');
  const norms = readNorms();
  let pendingResult = null;

  function readNorms() {
    try { return JSON.parse(localStorage.getItem(NORM_KEY) || 'null'); }
    catch (_) { return null; }
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function safePersist() {
    try { localStorage.setItem('fiz-progress-state-v1', JSON.stringify(state)); }
    catch (_) { if (typeof showToast === 'function') showToast('Не удалось сохранить данные в браузере.', 'error'); }
  }
  function studentFor(id) { return state.students.find((student) => student.id === id); }
  function normalized(value) { return String(value || '').trim().toLocaleLowerCase('ru-RU').replace(/\s+/g, ' '); }
  function applicableRule(student, exercise) {
    if (!norms || !Array.isArray(norms.rules) || !student || !Number(student.age) || !student.gender) return null;
    return norms.rules.find((rule) => Number(student.age) >= Number(rule.ageMin) && Number(student.age) <= Number(rule.ageMax) && normalized(rule.gender) === normalized(student.gender) && normalized(rule.exercise) === normalized(exercise));
  }
  function passed(value, threshold, direction) {
    if (threshold === undefined || threshold === null || threshold === '') return false;
    return direction === 'higher' ? Number(value) >= Number(threshold) : Number(value) <= Number(threshold);
  }
  function resultLevel(rule, value, unit) {
    if (!rule || normalized(rule.unit) !== normalized(unit)) return null;
    if (passed(value, rule.gold, rule.direction)) return 'Золото';
    if (passed(value, rule.silver, rule.direction)) return 'Серебро';
    if (passed(value, rule.bronze, rule.direction)) return 'Бронза';
    return null;
  }
  function assessment(student) {
    if (!norms || !Array.isArray(norms.rules)) return { award: 'Нет данных нормативов', message: 'Импортируйте проверенную таблицу нормативов для автоматической оценки.' };
    if (!student || !Number(student.age) || !student.gender) return { award: 'Недостаточно данных', message: 'Укажите возраст и пол студента в его карточке.' };
    const req = (norms.awardRequirements || []).find((item) => Number(student.age) >= Number(item.ageMin) && Number(student.age) <= Number(item.ageMax) && normalized(item.gender) === normalized(student.gender));
    if (!req) return { award: 'Нормативы не настроены', message: 'Для этой возрастной категории и пола нет требований к количеству испытаний.' };
    const latestByExercise = new Map();
    state.results.filter((item) => item.studentId === student.id).sort((a,b) => String(a.date).localeCompare(String(b.date))).forEach((item) => latestByExercise.set(normalized(item.test), item));
    const achieved = [];
    for (const [exerciseKey, result] of latestByExercise) {
      const rule = applicableRule(student, result.test);
      const level = resultLevel(rule, result.value, result.unit);
      if (level) achieved.push({ exercise: rule.exercise, category: rule.category || '', level });
    }
    const levels = ['Золото', 'Серебро', 'Бронза'];
    for (const level of levels) {
      const key = level === 'Золото' ? 'gold' : level === 'Серебро' ? 'silver' : 'bronze';
      const requirement = req[key];
      if (!requirement) continue;
      const rank = { 'Бронза': 1, 'Серебро': 2, 'Золото': 3 };
      const qualifying = achieved.filter((item) => rank[item.level] >= rank[level]);
      const categorySet = new Set(qualifying.map((item) => normalized(item.category)));
      const categoriesMet = (requirement.requiredCategories || []).every((category) => categorySet.has(normalized(category)));
      if (qualifying.length >= Number(requirement.minimumTests || 0) && categoriesMet) {
        return { award: `Претендует на ${level.toLocaleLowerCase('ru-RU')} знак*`, message: `${qualifying.length} испытаний соответствуют импортированным порогам${categoriesMet ? '; требования по категориям выполнены' : ''}.` };
      }
    }
    return { award: 'Порог пока не достигнут', message: `${achieved.length} испытаний из ${Number(req.bronze?.minimumTests || 0)} необходимых для бронзового уровня.` };
  }
  function updateAutoRecord(result) {
    const student = studentFor(result.studentId);
    const rule = applicableRule(student, result.test);
    const level = resultLevel(rule, result.value, result.unit);
    state.gtoRecords = state.gtoRecords.filter((record) => record.sourceResultId !== result.id);
    if (level) {
      state.gtoRecords.push({ id: `auto-${result.id}`, sourceResultId: result.id, studentId: result.studentId, ageStep: String($('gtoAgeStep')?.value || ''), gender: student.gender, exercise: result.test, date: result.date, value: Number(result.value), unit: result.unit, status: `${level} · предварительно` });
    }
  }
  function syncAllAutomaticRecords() {
    state.gtoRecords = state.gtoRecords.filter((record) => !record.sourceResultId);
    state.results.forEach(updateAutoRecord);
    safePersist();
  }
  function createNormControls() {
    const gto = $('gto');
    const toolbar = gto?.querySelector('.gto-toolbar');
    if (!toolbar) return;
    const label = document.createElement('label');
    label.className = 'field';
    label.innerHTML = '<span class="field-label">Студент для сводки</span><select id="gtoStudentFilter" aria-label="Студент для сводки ГТО"></select>';
    toolbar.prepend(label);
    const controls = document.createElement('div');
    controls.className = 'card norm-controls';
    controls.innerHTML = `<div class="card-head"><div><h3>Источник нормативов</h3><p class="small-note" id="normStatus"></p></div><div class="button-group"><button id="importNormsBtn" class="ghost-btn" type="button">Загрузить JSON нормативов</button><input id="normsFile" type="file" accept=".json,application/json" class="hidden" /></div></div><p class="small-note">Встроенные числовые пороги не используются: загрузите официально проверенный набор по указанной в документации схеме. Автоматический результат — предварительная оценка, не присвоение знака.</p>`;
    gto.querySelector('.page-header')?.after(controls);
    $('importNormsBtn').addEventListener('click', () => $('normsFile').click());
    $('normsFile').addEventListener('change', importNormFile);
    $('gtoStudentFilter').addEventListener('change', renderGtoEnhanced);
    updateNormStatus();
    updateGtoStudentOptions();
  }
  function updateNormStatus() {
    const status = $('normStatus');
    if (!status) return;
    status.textContent = norms?.rules?.length ? `${norms.rules.length} упражнений · источник: ${norms.sourceUrl || 'не указан'} · проверено: ${norms.verifiedAt || 'дата не указана'}` : 'Проверенная таблица нормативов не загружена; значок не рассчитывается.';
  }
  function importNormFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const candidate = JSON.parse(String(reader.result));
        if (!Array.isArray(candidate.rules) || !candidate.rules.length || !Array.isArray(candidate.awardRequirements) || !candidate.awardRequirements.length) throw new Error('В JSON должны быть rules и awardRequirements.');
        candidate.rules.forEach((rule) => {
          if (!Number.isFinite(Number(rule.ageMin)) || !Number.isFinite(Number(rule.ageMax)) || !rule.gender || !rule.exercise || !rule.unit || !['lower','higher'].includes(rule.direction)) throw new Error('Есть неполная запись норматива.');
        });
        localStorage.setItem(NORM_KEY, JSON.stringify(candidate));
        location.reload();
      } catch (error) {
        if (typeof showToast === 'function') showToast(`Не удалось загрузить нормативы: ${error.message}`, 'error');
      } finally { event.target.value = ''; }
    };
    reader.readAsText(file);
  }
  function updateGtoStudentOptions() {
    const select = $('gtoStudentFilter');
    if (!select) return;
    const old = select.value;
    select.innerHTML = '<option value="">Выберите студента</option>' + state.students.map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} · ${escapeHtml(student.group)}</option>`).join('');
    select.value = state.students.some((student) => student.id === old) ? old : (state.students[0]?.id || '');
  }
  function renderGtoEnhanced() {
    const select = $('gtoStudentFilter');
    if (!select) return;
    updateGtoStudentOptions();
    const student = studentFor(select.value);
    const summary = $('gtoSummary');
    const list = $('gtoList');
    if (!student) {
      summary.innerHTML = '<div class="empty-state">Добавьте студента, чтобы увидеть сводку ГТО.</div>';
      list.innerHTML = '<div class="empty-state">Нет данных для отображения.</div>';
      return;
    }
    const result = assessment(student);
    const records = state.gtoRecords.filter((record) => record.studentId === student.id).sort((a,b) => String(b.date).localeCompare(String(a.date)));
    const history = state.results.filter((item) => item.studentId === student.id).map((item) => {
      const level = resultLevel(applicableRule(student, item.test), item.value, item.unit);
      return `<div class="gto-item"><div><strong>${escapeHtml(item.test)}</strong><span>${escapeHtml(item.date)} · ${escapeHtml(item.value)} ${escapeHtml(item.unit)}</span></div><span>${level ? `${level} · автоматом` : 'Порог не пройден / норма не найдена'}</span></div>`;
    }).join('');
    list.innerHTML = records.length ? records.map((record) => `<div class="gto-item"><div><strong>${escapeHtml(record.exercise)}</strong><span>${escapeHtml(record.date)} · ${escapeHtml(record.value)} ${escapeHtml(record.unit)}</span></div><span>${escapeHtml(record.status || 'Внесено вручную')}</span></div>`).join('') + history : (history || '<div class="empty-state">Для э��ого студента результатов пока нет.</div>');
    summary.innerHTML = `<div class="metric"><strong>Студент</strong><span>${escapeHtml(student.name)}</span></div><div class="metric"><strong>Возраст / пол</strong><span>${escapeHtml(student.age || '—')} лет · ${escapeHtml(student.gender || 'не указан')}</span></div><div class="metric"><strong>Предварительная оценка</strong><span>${escapeHtml(result.award)}</span></div><div class="metric"><strong>Пояснение</strong><span>${escapeHtml(result.message)}</span></div><div class="metric"><strong>Записей ГТО</strong><span>${records.length}</span></div>`;
    const ageStep = $('gtoAgeStep');
    if (ageStep && student.age) {
      const approx = Number(student.age) < 9 ? '1' : Number(student.age) < 11 ? '2' : Number(student.age) < 13 ? '3' : Number(student.age) < 16 ? '4' : Number(student.age) < 18 ? '5' : '6';
      ageStep.value = approx;
    }
    const gender = $('gtoGender');
    if (gender && student.gender) gender.value = student.gender;
  }

  // Student form additions are captured after the existing CRUD handler has committed.
  document.addEventListener('submit', (event) => {
    if (event.target !== form) return;
    const details = { id: $('studentId').value, name: $('studentName').value.trim(), group: $('studentGroup').value.trim(), age: Number(ageInput.value), gender: genderInput.value };
    queueMicrotask(() => {
      const student = details.id ? studentFor(details.id) : [...state.students].reverse().find((item) => item.name === details.name && item.group === details.group);
      if (student) { student.age = details.age; student.gender = details.gender; safePersist(); renderStudents(); renderGtoEnhanced(); }
    });
  });
  document.addEventListener('submit', (event) => {
    if (event.target !== $('resultForm')) return;
    pendingResult = { id: $('resultId').value, studentId: $('resultStudent').value, test: $('resultTest').value.trim(), date: $('resultDate').value, value: Number($('resultValue').value), unit: $('resultUnit').value.trim() };
    queueMicrotask(() => {
      if (!pendingResult) return;
      const saved = state.results.find((item) => item.id === pendingResult.id) || [...state.results].reverse().find((item) => item.studentId === pendingResult.studentId && item.test === pendingResult.test && item.date === pendingResult.date && Number(item.value) === pendingResult.value);
      if (saved) { updateAutoRecord(saved); safePersist(); renderGtoEnhanced(); }
      pendingResult = null;
    });
  });

  const originalOpen = window.openStudentForm;
  if (typeof originalOpen === 'function') window.openStudentForm = function(id) {
    originalOpen(id);
    const student = id ? studentFor(id) : null;
    ageInput.value = student?.age || '';
    genderInput.value = student?.gender || '';
  };
  const originalRenderStudents = window.renderStudents;
  if (typeof originalRenderStudents === 'function') window.renderStudents = function() {
    originalRenderStudents();
    const header = document.querySelector('#students thead tr');
    if (header && !header.querySelector('[data-age-heading]')) {
      const th = document.createElement('th'); th.dataset.ageHeading='true'; th.textContent='Возраст'; header.children[1]?.after(th);
    }
    document.querySelectorAll('#studentsTableBody tr').forEach((row) => {
      if (row.children.length < 7) {
        const name = row.querySelector('td strong')?.textContent;
        const student = state.students.find((item) => item.name === name);
        const td = document.createElement('td'); td.textContent = student?.age ? `${student.age} лет` : '—'; row.children[1]?.after(td);
      }
    });
  };

  // Expose full editable assessment in the GTO panel and apply existing results on load.
  if (typeof renderGto === 'function') window.renderGto = renderGtoEnhanced;
  window.renderGtoEnhanced = renderGtoEnhanced;
  createNormControls();
  syncAllAutomaticRecords();
  updateGtoStudentOptions();
  renderGtoEnhanced();
})();
