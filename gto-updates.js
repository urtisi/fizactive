'use strict';

/* Enhancements for the existing vanilla app. No unverified normative values are embedded. */
(() => {
  const STORAGE_KEY = 'fiz-progress-state-v1';
  const $ = (id) => document.getElementById(id);
  const ageInput = $('studentAge');
  const genderInput = $('studentGender');
  const originalRenderStudents = window.renderStudents;
  const originalRenderGto = window.renderGto;
  const stageRanges = [
    [1, 6, 7], [2, 8, 9], [3, 10, 11], [4, 12, 13], [5, 14, 15],
    [6, 16, 17], [7, 18, 19], [8, 20, 24], [9, 25, 29], [10, 30, 34],
    [11, 35, 39], [12, 40, 44], [13, 45, 49], [14, 50, 54],
    [15, 55, 59], [16, 60, 64], [17, 65, 69], [18, 70, 120]
  ];

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (_) { if (typeof showToast === 'function') showToast('Не удалось сохранить изменения в браузере.', 'error'); }
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }
  function findStudent(id) { return state.students.find((student) => student.id === id); }
  function stageForAge(age) { return stageRanges.find(([, min, max]) => Number(age) >= min && Number(age) <= max)?.[0] || null; }
  function updateStageSelector(student) {
    const stage = $('gtoAgeStep');
    const gender = $('gtoGender');
    if (student && stage && student.age) {
      const stageNumber = stageForAge(student.age);
      if (stageNumber) {
        if (![...stage.options].some((option) => option.value === String(stageNumber))) {
          stage.innerHTML = stageRanges.map(([number, min, max]) => `<option value="${number}">Ступень ${number}: ${min}${max === 120 ? '+' : `–${max}`} лет</option>`).join('');
        }
        stage.value = String(stageNumber);
      }
    }
    if (student && gender && student.gender) gender.value = student.gender;
  }
  function updateGtoStudentOptions() {
    const select = $('gtoStudentFilter');
    if (!select) return;
    const previous = select.value;
    select.innerHTML = '<option value="">Выберите студента</option>' + state.students.map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} · ${escapeHtml(student.group)}</option>`).join('');
    select.value = state.students.some((student) => student.id === previous) ? previous : (state.students[0]?.id || '');
  }
  function assessStudent(student) {
    if (!student) return 'Выберите студента.';
    if (!student.age || !student.gender) return 'Добавьте возраст и пол в карточке студента.';
    return 'Результаты показываются в истории. Значок не рассчитан: числовые нормативы ГТО должны быть подтверждены официальной таблицей для этой ступени и пола.';
  }
  function renderStudentGto() {
    const filter = $('gtoStudentFilter');
    const list = $('gtoList');
    const summary = $('gtoSummary');
    if (!filter || !list || !summary) return;
    updateGtoStudentOptions();
    const student = findStudent(filter.value);
    if (!student) {
      list.innerHTML = '<div class="empty-state">Добавьте студента, чтобы видеть его результаты.</div>';
      summary.innerHTML = '<div class="metric"><strong>Предварительный значок</strong><span>Нет данных</span></div>';
      return;
    }
    updateStageSelector(student);
    const results = state.results.filter((result) => result.studentId === student.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const manualRecords = state.gtoRecords.filter((record) => record.studentId === student.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const rows = results.map((result) => `<div class="gto-item"><div><strong>${escapeHtml(result.test)}</strong><span>${escapeHtml(formatDate(result.date))} · ${escapeHtml(result.value)} ${escapeHtml(result.unit)}</span></div><span>Внесено в результаты · оценка норматива не настроена</span></div>`);
    const manualRows = manualRecords.map((record) => `<div class="gto-item"><div><strong>${escapeHtml(record.exercise)}</strong><span>${escapeHtml(formatDate(record.date))} · ${escapeHtml(record.value)} ${escapeHtml(record.unit)}</span></div><span>${escapeHtml(record.status || 'Результат ГТО')}</span></div>`);
    list.innerHTML = [...rows, ...manualRows].join('') || '<div class="empty-state">У студента ещё нет результатов.</div>';
    summary.innerHTML = `<div class="metric"><strong>Студент</strong><span>${escapeHtml(student.name)}</span></div><div class="metric"><strong>Возраст / пол</strong><span>${escapeHtml(student.age)} лет · ${escapeHtml(student.gender)}</span></div><div class="metric"><strong>Ступень по возрасту</strong><span>${stageForAge(student.age) || 'не определена'}</span></div><div class="metric"><strong>Предварительная оценка</strong><span>Значок не рассчитан</span></div><div class="metric"><strong>Почему</strong><span>${escapeHtml(assessStudent(student))}</span></div>`;
  }

  // Capture before the existing handler resets the form; commit values after it saves the student.
  document.addEventListener('submit', (event) => {
    if (event.target !== $('studentForm')) return;
    const details = {
      id: $('studentId').value,
      name: $('studentName').value.trim(),
      group: $('studentGroup').value.trim(),
      age: Number(ageInput?.value),
      gender: genderInput?.value || ''
    };
    queueMicrotask(() => {
      const student = details.id ? findStudent(details.id) : [...state.students].reverse().find((item) => item.name === details.name && item.group === details.group);
      if (!student) return;
      student.age = details.age;
      student.gender = details.gender;
      persist();
      renderStudents();
      updateGtoStudentOptions();
      renderStudentGto();
    });
  }, true);

  // Existing open/edit handlers run first; use the resulting student id to populate added fields.
  document.addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit-student]');
    const add = event.target.closest('#addStudentBtn');
    if (!edit && !add) return;
    queueMicrotask(() => {
      const student = findStudent($('studentId')?.value);
      if (ageInput) ageInput.value = student?.age || '';
      if (genderInput) genderInput.value = student?.gender || '';
    });
  });

  if (typeof originalRenderStudents === 'function') {
    window.renderStudents = function renderStudentsWithAge() {
      originalRenderStudents();
      const header = document.querySelector('#students thead tr');
      if (header && !header.querySelector('[data-age-column]')) {
        const age = document.createElement('th'); age.dataset.ageColumn = 'true'; age.textContent = 'Возраст';
        const gender = document.createElement('th'); gender.dataset.genderColumn = 'true'; gender.textContent = 'Пол';
        header.children[2]?.after(age, gender);
      }
      document.querySelectorAll('#studentsTableBody tr').forEach((row) => {
        if (row.children.length !== 6) return;
        const name = row.querySelector('td strong')?.textContent;
        const student = state.students.find((item) => item.name === name);
        const age = document.createElement('td'); age.textContent = student?.age ? `${student.age} лет` : '—';
        const gender = document.createElement('td'); gender.textContent = student?.gender || '—';
        row.children[2]?.after(age, gender);
      });
    };
  }

  if (typeof originalRenderGto === 'function') {
    window.renderGto = function renderGtoWithStudentDetails() {
      originalRenderGto();
      renderStudentGto();
    };
  }

  $('gtoStudentFilter')?.addEventListener('change', renderStudentGto);
  $('gtoAgeStep')?.addEventListener('change', renderStudentGto);
  $('gtoGender')?.addEventListener('change', renderStudentGto);

  // Remove the demonstration entries previously requested to be deleted, including their records.
  const removedIds = new Set(['stu-1', 'stu-5']);
  const removedNames = /(?:Александр\s+Петров|Иван\s+Кузнецов)/i;
  const removed = new Set(state.students.filter((student) => removedIds.has(student.id) || removedNames.test(student.name || '')).map((student) => student.id));
  if (removed.size) {
    state.students = state.students.filter((student) => !removed.has(student.id));
    state.results = state.results.filter((result) => !removed.has(result.studentId));
    state.gtoRecords = state.gtoRecords.filter((record) => !removed.has(record.studentId));
    persist();
  }

  updateGtoStudentOptions();
  if (typeof window.renderStudents === 'function') window.renderStudents();
  renderStudentGto();
})();
