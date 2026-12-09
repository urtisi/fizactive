'use strict';

/* Student DOB, result-to-GTO synchronization, and transparent badge assessment. */
(() => {
  const STORAGE_KEY = 'fiz-progress-state-v1';
  const $ = (id) => document.getElementById(id);
  const baseRenderStudents = window.renderStudents;
  const baseRenderGto = window.renderGto;
  const stageRanges = [
    [1, 6, 7], [2, 8, 9], [3, 10, 11], [4, 12, 13], [5, 14, 15], [6, 16, 17],
    [7, 18, 19], [8, 20, 24], [9, 25, 29], [10, 30, 34], [11, 35, 39],
    [12, 40, 44], [13, 45, 49], [14, 50, 54], [15, 55, 59],
    [16, 60, 64], [17, 65, 69], [18, 70, 120]
  ];
  const aliases = [
    [/бег\s*100\s*м|100\s*м\s*бег/i, 'Бег 100 м'],
    [/бег\s*60\s*м|60\s*м\s*бег/i, 'Бег 60 м'],
    [/бег\s*30\s*м|30\s*м\s*бег/i, 'Бег 30 м'],
    [/прыж.*длин.*места|длин.*места/i, 'Прыжок в длину с места'],
    [/подтягив/i, 'Подтягивания'],
    [/отжиман|сгибан.*разгибан.*рук/i, 'Сгибание и разгибание рук'],
    [/наклон.*впер[её]д/i, 'Наклон вперед'],
    [/подниман.*туловищ|пресс/i, 'Поднимание туловища'],
    [/бег\s*3000\s*м|3000\s*м/i, 'Бег 3000 м'],
    [/бег\s*2000\s*м|2000\s*м/i, 'Бег 2000 м'],
    [/плаван.*50\s*м|50\s*м.*плаван/i, 'Плавание 50 м'],
    [/челноч/i, 'Челночный бег']
  ];

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (_) { showToast('Не удалось сохранить данные в браузере.', 'error'); }
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }
  function studentById(id) { return state.students.find((student) => student.id === id); }
  function ageAt(birthDate, onDate = new Date()) {
    if (!birthDate) return null;
    const born = new Date(`${birthDate}T00:00:00`);
    const date = onDate instanceof Date ? onDate : new Date(`${onDate || new Date().toISOString().slice(0, 10)}T00:00:00`);
    if (Number.isNaN(born.getTime()) || Number.isNaN(date.getTime()) || born > date) return null;
    let age = date.getFullYear() - born.getFullYear();
    if (date.getMonth() < born.getMonth() || (date.getMonth() === born.getMonth() && date.getDate() < born.getDate())) age--;
    return age;
  }
  function stageForAge(age) { return stageRanges.find(([, min, max]) => age >= min && age <= max)?.[0] || null; }
  function prettyDate(value) {
    if (!value) return '—';
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('ru-RU');
  }
  function normalizeExercise(name) {
    const text = String(name || '').trim();
    for (const [pattern, canonical] of aliases) if (pattern.test(text)) return canonical;
    return text;
  }
  function syncResultToGto(result) {
    const student = studentById(result.studentId);
    if (!student) return;
    state.gtoRecords = state.gtoRecords.filter((record) => record.sourceResultId !== result.id);
    const age = ageAt(student.birthDate, result.date);
    const stage = stageForAge(age);
    state.gtoRecords.push({
      id: `result-${result.id}`, sourceResultId: result.id, studentId: student.id,
      age, ageStep: stage ? String(stage) : '', gender: student.gender || '',
      exercise: normalizeExercise(result.test), originalExercise: result.test,
      date: result.date, value: Number(result.value), unit: result.unit,
      status: 'Из результатов · норматив не подтверждён'
    });
  }
  function syncAllResults() {
    const resultIds = new Set(state.results.map((item) => item.id));
    state.gtoRecords = state.gtoRecords.filter((record) => !record.sourceResultId || resultIds.has(record.sourceResultId));
    state.results.forEach(syncResultToGto);
    persist();
  }
  function ageAndStage(student) {
    const age = ageAt(student?.birthDate);
    const stage = age === null ? null : stageForAge(age);
    return { age, stage };
  }
  function updateStudentSelect() {
    const select = $('gtoStudentFilter');
    if (!select) return;
    const selected = select.value;
    select.innerHTML = '<option value="">Выберите студента</option>' + state.students.map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} · ${escapeHtml(student.group)}</option>`).join('');
    select.value = state.students.some((student) => student.id === selected) ? selected : (state.students[0]?.id || '');
  }
  function setGtoSelectors(student) {
    const stageSelect = $('gtoAgeStep');
    const genderSelect = $('gtoGender');
    if (stageSelect) {
      stageSelect.innerHTML = stageRanges.map(([n, min, max]) => `<option value="${n}">Ступень ${n}: ${min}${max === 120 ? '+' : `–${max}`} лет</option>`).join('');
      const stage = ageAndStage(student).stage;
      if (stage) stageSelect.value = String(stage);
    }
    if (genderSelect && student?.gender) genderSelect.value = student.gender;
  }
  function renderGtoPanel() {
    const selector = $('gtoStudentFilter');
    const list = $('gtoList');
    const summary = $('gtoSummary');
    if (!selector || !list || !summary) return;
    updateStudentSelect();
    const student = studentById(selector.value);
    if (!student) {
      list.innerHTML = '<div class="empty-state">Сначала добавьте студента в реестр.</div>';
      summary.innerHTML = '<div class="metric"><strong>Предварительный знак</strong><span>Нет данных</span></div>';
      return;
    }
    setGtoSelectors(student);
    const records = state.gtoRecords.filter((record) => record.studentId === student.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    list.innerHTML = records.length ? records.map((record) => `
      <div class="gto-item"><div><strong>${escapeHtml(record.exercise)}</strong><span>${escapeHtml(prettyDate(record.date))} · ${escapeHtml(record.value)} ${escapeHtml(record.unit)}</span></div><span>${escapeHtml(record.status || 'Результат сохранён')}</span></div>
    `).join('') : '<div class="empty-state">Добавьте измерение в разделе «Результаты» — оно появится здесь автоматически.</div>';
    const { age, stage } = ageAndStage(student);
    const officialNormsAvailable = false;
    const badge = officialNormsAvailable ? 'Оценка доступна' : 'Не рассчитан';
    summary.innerHTML = `
      <div class="metric"><strong>Студент</strong><span>${escapeHtml(student.name)}</span></div>
      <div class="metric"><strong>Дата рождения</strong><span>${escapeHtml(prettyDate(student.birthDate))}</span></div>
      <div class="metric"><strong>Возраст / пол</strong><span>${age === null ? '—' : `${age} лет`} · ${escapeHtml(student.gender || 'не указан')}</span></div>
      <div class="metric"><strong>Возрастная ступень</strong><span>${stage ? `Ступень ${stage} (${stageRanges[stage - 1][1]}–${stageRanges[stage - 1][2]} лет)` : '—'}</span></div>
      <div class="metric"><strong>Предварительный знак</strong><span>${badge}</span></div>
      <p class="small-note">Результаты синхронизируются автоматически. Значок нельзя корректно рассчитать без проверенных официальных порогов и требования к обязательным испытаниям. Этот экран не заменяет официальное решение центра ГТО.</p>
    `;
  }
  function wireDobField() {
    const age = $('studentAge');
    if (!age) return;
    age.type = 'date';
    age.id = 'studentBirthDate';
    age.name = 'birthDate';
    age.min = '1900-01-01';
    age.max = new Date().toISOString().slice(0, 10);
    const label = age.closest('label');
    const caption = label?.querySelector('.field-label');
    if (caption) caption.textContent = 'Дата рождения';
    age.setAttribute('aria-label', 'Дата рождения студента');
    age.required = true;
  }
  function getDobField() { return $('studentBirthDate') || $('studentAge'); }
  function fillStudentForm(student) {
    const dob = getDobField();
    if (dob) dob.value = student?.birthDate || '';
    if ($('studentGender')) $('studentGender').value = student?.gender || '';
  }

  // Capture submitted DOB before app.js resets the form, then merge it into the saved student.
  document.addEventListener('submit', (event) => {
    if (event.target !== $('studentForm')) return;
    const detail = {
      id: $('studentId').value,
      name: $('studentName').value.trim(),
      group: $('studentGroup').value.trim(),
      birthDate: getDobField()?.value || '',
      gender: $('studentGender')?.value || ''
    };
    queueMicrotask(() => {
      const student = detail.id ? studentById(detail.id) : [...state.students].reverse().find((item) => item.name === detail.name && item.group === detail.group);
      if (!student) return;
      student.birthDate = detail.birthDate;
      student.gender = detail.gender;
      // Remove legacy age-only value so the app does not mistake it for a birth date.
      delete student.age;
      persist();
      renderStudents();
      updateStudentSelect();
      syncAllResults();
      renderGtoPanel();
    });
  }, true);

  document.addEventListener('click', (event) => {
    const editButton = event.target.closest('[data-edit-student]');
    const addButton = event.target.closest('#addStudentBtn');
    if (!editButton && !addButton) return;
    queueMicrotask(() => fillStudentForm(studentById($('studentId')?.value)));
  });

  // On result form save, sync the persisted/edited result to the GTO ledger.
  document.addEventListener('submit', (event) => {
    if (event.target !== $('resultForm')) return;
    const detail = { id: $('resultId').value, studentId: $('resultStudent').value, test: $('resultTest').value.trim(), date: $('resultDate').value, value: Number($('resultValue').value), unit: $('resultUnit').value.trim() };
    queueMicrotask(() => {
      const result = detail.id ? state.results.find((item) => item.id === detail.id) : [...state.results].reverse().find((item) => item.studentId === detail.studentId && item.test === detail.test && item.date === detail.date && Number(item.value) === detail.value);
      if (!result) return;
      syncResultToGto(result);
      persist();
      renderGtoPanel();
    });
  }, true);

  if (typeof baseRenderStudents === 'function') {
    window.renderStudents = function renderStudentsWithBirthDate() {
      baseRenderStudents();
      const header = document.querySelector('#students thead tr');
      if (header && !header.querySelector('[data-birth-date-heading]')) {
        const th = document.createElement('th'); th.dataset.birthDateHeading = 'true'; th.textContent = 'Дата рождения';
        const genderTh = document.createElement('th'); genderTh.dataset.genderHeading = 'true'; genderTh.textContent = 'Пол';
        const courseIndex = [...header.children].findIndex((cell) => cell.textContent.trim() === 'Курс');
        if (courseIndex >= 0) header.children[courseIndex].after(th, genderTh);
      }
      document.querySelectorAll('#studentsTableBody tr').forEach((row) => {
        const button = row.querySelector('[data-edit-student]');
        const student = button ? studentById(button.dataset.editStudent) : null;
        if (!student || row.querySelector('[data-birth-date-cell]')) return;
        const dateCell = document.createElement('td'); dateCell.dataset.birthDateCell = 'true'; dateCell.textContent = prettyDate(student.birthDate);
        const genderCell = document.createElement('td'); genderCell.dataset.genderCell = 'true'; genderCell.textContent = student.gender || '—';
        const courseCell = [...row.children].find((cell, index) => index === 2);
        if (courseCell) courseCell.after(dateCell, genderCell);
      });
    };
  }
  if (typeof baseRenderGto === 'function') {
    window.renderGto = function renderGtoWithAutomaticSync() {
      baseRenderGto();
      syncAllResults();
      renderGtoPanel();
    };
  }

  // Keep the auto-generated GTO ledger in sync on result edits/deletes and student deletion.
  if (typeof window.deleteResult === 'function') {
    const baseDeleteResult = window.deleteResult;
    window.deleteResult = function (id) { baseDeleteResult(id); syncAllResults(); renderGtoPanel(); };
  }
  if (typeof window.deleteStudent === 'function') {
    const baseDeleteStudent = window.deleteStudent;
    window.deleteStudent = function (id) { baseDeleteStudent(id); syncAllResults(); updateStudentSelect(); renderGtoPanel(); };
  }
  $('gtoStudentFilter')?.addEventListener('change', renderGtoPanel);
  $('gtoAgeStep')?.addEventListener('change', renderGtoPanel);
  $('gtoGender')?.addEventListener('change', renderGtoPanel);

  // Drop only the two demo students and their linked records, as requested earlier.
  const demoIds = new Set(['stu-1', 'stu-5']);
  const demoNames = /(?:Александр\s+Петров|Иван\s+Кузнецов)/i;
  const removedIds = new Set(state.students.filter((s) => demoIds.has(s.id) || demoNames.test(s.name || '')).map((s) => s.id));
  if (removedIds.size) {
    state.students = state.students.filter((s) => !removedIds.has(s.id));
    state.results = state.results.filter((r) => !removedIds.has(r.studentId));
    state.gtoRecords = state.gtoRecords.filter((r) => !removedIds.has(r.studentId));
    persist();
  }

  wireDobField();
  updateStudentSelect();
  syncAllResults();
  if (typeof window.renderStudents === 'function') window.renderStudents();
  renderGtoPanel();
})();
