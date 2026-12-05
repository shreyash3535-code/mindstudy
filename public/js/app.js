// MindStudy Frontend Controller (Day 1 Foundation)

const VIEW_META = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Your personalized adaptive learning overview'
  },
  materials: {
    title: 'My Materials',
    subtitle: 'Upload and organize your PDFs, slides, and notes'
  },
  tutor: {
    title: 'AI Tutor',
    subtitle: 'Ask questions backed by your uploaded study materials'
  },
  quizzes: {
    title: 'Quizzes',
    subtitle: 'Generate and attempt adaptive quizzes from your notes'
  },
  analytics: {
    title: 'Analytics',
    subtitle: 'Topic-wise performance and knowledge gap analysis'
  },
  'learning-path': {
    title: 'Learning Path',
    subtitle: 'Personalized study roadmap with prerequisite recommendations'
  }
};

let progressChart = null;
let analyticsTopicChart = null;
let analyticsTrendChart = null;
let quizTopicsBySubject = {};
let activeQuiz = null;
let authMode = 'login';
let supabaseEnabled = false;

const TOKEN_STORAGE_KEY = 'mindstudy_access_token';

function getAuthToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

/**
 * Wrapper around fetch() that automatically attaches the Supabase JWT token
 * and opens the Sign In modal if the backend returns HTTP 401.
 */
async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await window.fetch(url, { ...options, headers });
  if (res.status === 401 && supabaseEnabled) {
    setAuthToken('');
    openAuthModal();
  }
  return res;
}

document.addEventListener('DOMContentLoaded', async () => {
  setupNavigation();
  setupMobileMenu();
  setupAuthUI();
  setupMaterialsUI();
  setupTutorUI();
  setupQuizzesUI();
  setupLearningPathUI();

  const ready = await checkAuthSession();
  if (ready) {
    await loadAllAppData();
  }
});

async function loadAllAppData() {
  await Promise.all([
    loadDashboardData(),
    loadMaterials(),
    loadTutorHistory(),
    loadQuizOptions(),
    loadAnalytics(),
    loadLearningPath()
  ]);
}

/**
 * Handles sidebar navigation and quick-action jumps between views.
 */
function setupNavigation() {
  const navButtons = document.querySelectorAll('.nav-item');
  const jumpButtons = document.querySelectorAll('[data-jump]');

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.view);
      closeMobileMenu();
    });
  });

  jumpButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.jump);
    });
  });
}

function switchView(viewName) {
  // Update sidebar active state
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  // Update visible section
  document.querySelectorAll('.view').forEach((section) => {
    section.classList.toggle('active', section.id === `view-${viewName}`);
  });

  // Update header title & subtitle
  const meta = VIEW_META[viewName] || VIEW_META.dashboard;
  document.getElementById('pageTitle').textContent = meta.title;
  document.getElementById('pageSubtitle').textContent = meta.subtitle;

  if (viewName === 'tutor') {
    loadTutorHistory();
  } else if (viewName === 'quizzes') {
    loadQuizOptions();
  } else if (viewName === 'analytics') {
    loadAnalytics();
  } else if (viewName === 'learning-path') {
    loadLearningPath();
  } else if (viewName === 'dashboard') {
    loadDashboardData();
  }
}

function setupMobileMenu() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const toggleBtn = document.getElementById('menuToggleBtn');

  toggleBtn.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('open');
  });

  overlay.addEventListener('click', closeMobileMenu);
}

function closeMobileMenu() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
}

/**
 * Calls GET /api/dashboard and renders stats, Chart.js graph, topic mastery, and insights.
 */
async function loadDashboardData() {
  try {
    const res = await apiFetch('/api/dashboard');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    document.getElementById('welcomeHeading').textContent = data.student.greeting;
    document.getElementById('statMaterials').textContent = data.stats.totalMaterials;
    document.getElementById('statHours').textContent = `${data.stats.studyHoursThisWeek}h`;
    document.getElementById('statQuizzes').textContent = data.stats.completedQuizzes;
    document.getElementById('statAvgScore').textContent = `${data.stats.averageScore}%`;

    const demoBanner = document.getElementById('demoBanner');
    if (demoBanner) {
      demoBanner.classList.toggle('hidden', !data.isDemoData);
    }

    renderWeeklyChart(data.weeklyProgress);
    renderTopicMastery(data.topicMastery);
    renderInsights(data.aiInsights);
  } catch (err) {
    console.error('Failed to load dashboard data:', err);
  }
}

function renderWeeklyChart(weekly) {
  const canvas = document.getElementById('weeklyProgressChart');
  if (!canvas || typeof Chart === 'undefined') return;

  if (progressChart) {
    progressChart.destroy();
  }

  progressChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: weekly.labels,
      datasets: [
        {
          label: 'Quiz Score (%)',
          data: weekly.quizScores,
          borderColor: '#8b5cf6',
          backgroundColor: 'rgba(167, 139, 250, 0.22)',
          fill: true,
          tension: 0.4,
          spanGaps: true,
          pointRadius: 5,
          pointHoverRadius: 7,
          pointBackgroundColor: '#f472b6',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          yAxisID: 'y'
        },
        {
          label: 'Study Hours',
          data: weekly.studyHours,
          borderColor: '#f472b6',
          backgroundColor: '#f472b6',
          borderDash: [5, 5],
          tension: 0.4,
          pointRadius: 4,
          pointHoverRadius: 6,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          type: 'linear',
          position: 'left',
          min: 0,
          max: 100,
          title: { display: true, text: 'Quiz Score (%)' }
        },
        y1: {
          type: 'linear',
          position: 'right',
          min: 0,
          suggestedMax: 3,
          grid: { drawOnChartArea: false },
          title: { display: true, text: 'Hours' }
        }
      }
    }
  });
}

function renderTopicMastery(topics) {
  const container = document.getElementById('topicMasteryList');
  container.innerHTML = '';

  if (!topics || topics.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fa-solid fa-layer-group"></i>
        <p>Upload study notes or complete a quiz to see your topic mastery overview.</p>
      </div>
    `;
    return;
  }

  topics.forEach((item) => {
    const isUntested = item.status === 'untested';
    const badgeText = isUntested ? 'Not quizzed yet' : `${item.mastery}% • ${item.status}`;
    const wrapper = document.createElement('div');
    wrapper.className = 'mastery-item';
    wrapper.innerHTML = `
      <div class="mastery-top">
        <div>
          <div class="mastery-topic">${escapeHtml(item.topic)}</div>
          <div class="mastery-subject">${escapeHtml(item.subject)}</div>
        </div>
        <span class="status-pill ${item.status}">${badgeText}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${item.status}" style="width: ${isUntested ? 6 : item.mastery}%"></div>
      </div>
    `;
    container.appendChild(wrapper);
  });
}

function renderInsights(insights) {
  const container = document.getElementById('aiInsightsList');
  container.innerHTML = '';

  insights.forEach((insight) => {
    const box = document.createElement('div');
    box.className = `insight-box ${insight.type}`;
    box.innerHTML = `
      <h4>${escapeHtml(insight.title)}</h4>
      <p>${escapeHtml(insight.message)}</p>
    `;
    container.appendChild(box);
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/* ==========================================
   Day 2: My Materials Logic
   ========================================== */
function setupMaterialsUI() {
  const fileInput = document.getElementById('materialFileInput');
  const dropzone = document.getElementById('dropzone');
  const uploadForm = document.getElementById('uploadMaterialForm');
  const noteForm = document.getElementById('typedNoteForm');
  const subjectFilter = document.getElementById('subjectFilter');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const modalBackdrop = document.getElementById('materialModal');

  if (!fileInput || !uploadForm) return;

  // Show selected filename inside dropzone
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    updateDropzoneLabel(file);
  });

  // Drag-and-drop support
  ['dragenter', 'dragover'].forEach((evtName) => {
    dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
    });
  });

  dropzone.addEventListener('drop', (e) => {
    const droppedFile = e.dataTransfer?.files?.[0];
    if (droppedFile) {
      const dt = new DataTransfer();
      dt.items.add(droppedFile);
      fileInput.files = dt.files;
      updateDropzoneLabel(droppedFile);
    }
  });

  // Upload file form submit
  uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = fileInput.files?.[0];
    if (!file) {
      showMaterialsFeedback('Please select a PDF, PPTX, TXT, MD, or image file first.', 'error');
      return;
    }

    const submitBtn = document.getElementById('uploadSubmitBtn');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('subject', document.getElementById('uploadSubject').value.trim());

    setButtonLoading(submitBtn, true, 'Extracting & Indexing...');
    showMaterialsFeedback(
      'Processing document (extracting text / OCR, analyzing topics, indexing in Gemini File Search)...',
      'info'
    );

    try {
      const res = await apiFetch('/api/materials/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Upload failed.');
      }

      uploadForm.reset();
      updateDropzoneLabel(null);
      showMaterialsFeedback(
        `Processed "${data.material.fileName}" under ${data.material.subject} (${data.material.statusMessage}).`,
        'success'
      );
      await Promise.all([loadMaterials(), loadDashboardData()]);
    } catch (err) {
      showMaterialsFeedback(err.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false, '<i class="fa-solid fa-wand-magic-sparkles"></i> Upload, Extract &amp; Index');
    }
  });

  // Typed notes form submit
  noteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('noteTitle').value.trim();
    const subject = document.getElementById('noteSubject').value.trim();
    const content = document.getElementById('noteContent').value.trim();
    const submitBtn = document.getElementById('noteSubmitBtn');

    setButtonLoading(submitBtn, true, 'Analyzing Notes...');
    showMaterialsFeedback('Analyzing typed notes and indexing for RAG...', 'info');

    try {
      const res = await apiFetch('/api/materials/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, subject, content })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not save notes.');
      }

      noteForm.reset();
      showMaterialsFeedback(
        `Saved notes "${data.material.fileName}" (${data.material.statusMessage}).`,
        'success'
      );
      await Promise.all([loadMaterials(), loadDashboardData()]);
    } catch (err) {
      showMaterialsFeedback(err.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false, '<i class="fa-solid fa-floppy-disk"></i> Save &amp; Analyze Notes');
    }
  });

  subjectFilter.addEventListener('change', () => {
    loadMaterials(subjectFilter.value);
  });

  closeModalBtn.addEventListener('click', closeMaterialModal);
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeMaterialModal();
  });
}

function updateDropzoneLabel(file) {
  const titleEl = document.getElementById('dropzoneTitle');
  const subEl = document.getElementById('dropzoneSub');
  if (file) {
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    titleEl.textContent = `Selected: ${file.name}`;
    subEl.textContent = `File size: ${sizeKb} KB — ready to upload`;
  } else {
    titleEl.textContent = 'Click to choose a file or drag & drop';
    subEl.textContent = 'Supports PDF, PPTX, TXT/MD, and handwritten note photos (max 15 MB)';
  }
}

function setButtonLoading(btn, isLoading, html) {
  btn.disabled = isLoading;
  btn.innerHTML = isLoading
    ? `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(html)}`
    : html;
}

function showMaterialsFeedback(message, type) {
  const banner = document.getElementById('materialsFeedback');
  banner.className = `feedback-banner ${type}`;
  const icon =
    type === 'success'
      ? 'fa-circle-check'
      : type === 'error'
      ? 'fa-triangle-exclamation'
      : 'fa-spinner fa-spin';
  banner.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${escapeHtml(message)}</span>`;
}

async function loadMaterials(selectedSubject = 'All') {
  const listEl = document.getElementById('materialsList');
  const filterEl = document.getElementById('subjectFilter');
  if (!listEl) return;

  try {
    const query =
      selectedSubject && selectedSubject !== 'All'
        ? `?subject=${encodeURIComponent(selectedSubject)}`
        : '';
    const res = await apiFetch(`/api/materials${query}`);
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load materials.');

    // Populate subject filter dropdown
    const currentSelection = selectedSubject;
    filterEl.innerHTML = '<option value="All">All Subjects</option>';
    data.subjects.forEach((subj) => {
      const opt = document.createElement('option');
      opt.value = subj;
      opt.textContent = subj;
      if (subj === currentSelection) opt.selected = true;
      filterEl.appendChild(opt);
    });

    if (data.materials.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <i class="fa-regular fa-folder-open"></i>
          <p>No study materials uploaded yet. Upload a PDF, PPTX, handwritten note photo, or paste typed notes above!</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = '';
    data.materials.forEach((mat) => {
      const item = document.createElement('div');
      item.className = 'material-item';
      const isIndexed = mat.uploadStatus === 'indexed';
      const topicHtml = (mat.topics || [])
        .map((t) => `<span class="topic-chip">${escapeHtml(t.topicName)}</span>`)
        .join('');

      item.innerHTML = `
        <div class="material-main">
          <div class="material-icon">
            <i class="fa-solid ${getMaterialIcon(mat.fileType)}"></i>
          </div>
          <div>
            <div class="material-title-row">
              <span class="material-title">${escapeHtml(mat.fileName)}</span>
              <span class="subject-tag">${escapeHtml(mat.subject)}</span>
              <span class="status-tag ${isIndexed ? 'indexed' : 'local'}">
                ${escapeHtml(mat.statusMessage || mat.uploadStatus)}
              </span>
            </div>
            <p class="material-summary">${escapeHtml(mat.summary || '')}</p>
            <div class="material-meta">
              ${escapeHtml(mat.fileCategory)} • ${escapeHtml(mat.extractionMethod)} • ${mat.characterCount} chars
            </div>
            <div class="topic-chips">${topicHtml}</div>
          </div>
        </div>
        <div class="material-actions">
          <button class="btn btn-secondary" data-view-material="${mat.id}">
            <i class="fa-regular fa-eye"></i> View Text
          </button>
          <button class="btn btn-danger-outline" data-delete-material="${mat.id}">
            <i class="fa-regular fa-trash-can"></i> Delete
          </button>
        </div>
      `;
      listEl.appendChild(item);
    });

    listEl.querySelectorAll('[data-view-material]').forEach((btn) => {
      btn.addEventListener('click', () => openMaterialModal(btn.dataset.viewMaterial));
    });

    listEl.querySelectorAll('[data-delete-material]').forEach((btn) => {
      btn.addEventListener('click', () => deleteMaterial(btn.dataset.deleteMaterial));
    });
  } catch (err) {
    listEl.innerHTML = `<div class="empty-state"><p>Error loading materials: ${escapeHtml(err.message)}</p></div>`;
  }
}

function getMaterialIcon(fileType) {
  if (fileType === 'pdf') return 'fa-file-pdf';
  if (fileType === 'pptx' || fileType === 'ppt') return 'fa-file-powerpoint';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(fileType)) return 'fa-image';
  return 'fa-file-lines';
}

async function openMaterialModal(id) {
  try {
    const res = await apiFetch(`/api/materials/${id}`);
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load material.');

    const mat = data.material;
    document.getElementById('modalTitle').textContent = mat.fileName;
    document.getElementById('modalMeta').textContent = `${mat.subject} • ${mat.extractionMethod} • ${mat.characterCount} characters`;
    document.getElementById('modalTopics').innerHTML = (mat.topics || [])
      .map((t) => `<span class="topic-chip">${escapeHtml(t.topicName)} (${escapeHtml(t.difficulty || 'intermediate')})</span>`)
      .join('');
    document.getElementById('modalExtractedText').textContent = mat.extractedText || '(No text extracted)';
    document.getElementById('materialModal').classList.remove('hidden');
  } catch (err) {
    showMaterialsFeedback(err.message, 'error');
  }
}

function closeMaterialModal() {
  document.getElementById('materialModal').classList.add('hidden');
}

async function deleteMaterial(id) {
  try {
    const res = await apiFetch(`/api/materials/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to delete material.');
    showMaterialsFeedback('Material deleted.', 'info');
    await Promise.all([loadMaterials(document.getElementById('subjectFilter').value), loadDashboardData()]);
  } catch (err) {
    showMaterialsFeedback(err.message, 'error');
  }
}

/* ==========================================
   Day 3: AI Tutor (RAG Chat) Logic
   ========================================== */
function setupTutorUI() {
  const form = document.getElementById('tutorForm');
  const input = document.getElementById('tutorInput');
  const clearBtn = document.getElementById('clearTutorBtn');

  if (!form || !input) return;

  // Send message on Enter (allow Shift+Enter for new lines)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question) return;

    await sendTutorQuestion(question);
  });

  clearBtn.addEventListener('click', async () => {
    try {
      await apiFetch('/api/tutor/history', { method: 'DELETE' });
      await loadTutorHistory();
    } catch (err) {
      showTutorError(err.message);
    }
  });
}

async function loadTutorHistory() {
  const container = document.getElementById('tutorMessages');
  const badge = document.getElementById('tutorRagBadge');
  const subjectSelect = document.getElementById('tutorSubjectSelect');
  if (!container) return;

  try {
    const res = await apiFetch('/api/tutor/history');
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load tutor chat.');

    // Update RAG status pill
    if (data.totalMaterials > 0) {
      badge.className = 'rag-pill';
      badge.innerHTML = `<i class="fa-solid fa-database"></i> RAG Ready • ${data.indexedCount} indexed (${data.totalMaterials} total)`;
    } else {
      badge.className = 'rag-pill empty';
      badge.innerHTML = `<i class="fa-solid fa-circle-info"></i> Upload study materials first for grounded RAG answers`;
    }

    // Populate subject filter
    const prevSubject = subjectSelect.value || 'All';
    subjectSelect.innerHTML = '<option value="All">All Materials</option>';
    (data.subjects || []).forEach((subj) => {
      const opt = document.createElement('option');
      opt.value = subj;
      opt.textContent = subj;
      if (subj === prevSubject) opt.selected = true;
      subjectSelect.appendChild(opt);
    });

    renderTutorMessages(data.history || []);
  } catch (err) {
    showTutorError(err.message);
  }
}

function renderTutorMessages(history) {
  const container = document.getElementById('tutorMessages');
  container.innerHTML = '';

  if (history.length === 0) {
    container.innerHTML = `
      <div class="tutor-welcome">
        <img src="/assets/kawaii-study-hero.svg" alt="MindStudy Tutor Buddy" class="tutor-kawaii-img" />
        <h3>Ask Your MindStudy AI Tutor</h3>
        <p>
          I prioritize your uploaded notes using Gemini File Search and clearly separate document-backed answers from general AI explanations.
        </p>
        <div class="starter-prompts">
          <button type="button" class="starter-chip" data-prompt="Summarize the key concepts from my uploaded study materials.">
            Summarize my uploaded notes
          </button>
          <button type="button" class="starter-chip" data-prompt="Explain the most important topic in simple beginner language.">
            Explain simply
          </button>
          <button type="button" class="starter-chip" data-prompt="Walk me through a step-by-step example based on my materials.">
            Step-by-step example
          </button>
        </div>
      </div>
    `;

    container.querySelectorAll('.starter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.getElementById('tutorInput').value = chip.dataset.prompt;
        document.getElementById('tutorForm').requestSubmit();
      });
    });
    return;
  }

  history.forEach((msg) => {
    container.appendChild(createMessageElement(msg));
  });
  container.scrollTop = container.scrollHeight;
}

function createMessageElement(msg) {
  const row = document.createElement('div');
  row.className = `chat-row ${msg.role}`;

  if (msg.role === 'user') {
    row.innerHTML = `
      <div class="chat-bubble">
        <div>${escapeHtml(msg.text)}</div>
      </div>
    `;
    return row;
  }

  const badgeHtml = msg.groundedInDocs
    ? `<span class="grounding-badge rag"><i class="fa-solid fa-book-open"></i> Grounded in Your Materials (RAG)</span>`
    : `<span class="grounding-badge general"><i class="fa-solid fa-sparkles"></i> General AI Explanation</span>`;

  const sourcesHtml =
    msg.sources && msg.sources.length > 0
      ? `
        <div class="sources-box">
          <div class="sources-title">Referenced Study Materials</div>
          ${msg.sources
            .map(
              (src) => `
              <div class="source-item">
                <strong><i class="fa-regular fa-file-lines"></i> ${escapeHtml(src.title)}</strong>
                ${src.snippet ? `<span>"${escapeHtml(src.snippet)}"</span>` : ''}
              </div>
            `
            )
            .join('')}
        </div>
      `
      : '';

  row.innerHTML = `
    <div class="chat-bubble">
      <div class="chat-meta">
        <span><i class="fa-solid fa-robot text-violet"></i> MindStudy Tutor</span>
        ${badgeHtml}
      </div>
      <div class="chat-body">${formatMarkdownLite(msg.text)}</div>
      ${sourcesHtml}
    </div>
  `;
  return row;
}

async function sendTutorQuestion(question) {
  const input = document.getElementById('tutorInput');
  const sendBtn = document.getElementById('tutorSendBtn');
  const subject = document.getElementById('tutorSubjectSelect').value;
  const mode = document.getElementById('tutorModeSelect').value;
  const container = document.getElementById('tutorMessages');

  hideTutorError();
  input.value = '';
  setButtonLoading(sendBtn, true, 'Thinking...');

  // Optimistically render user question + thinking indicator
  const welcomeEl = container.querySelector('.tutor-welcome');
  if (welcomeEl) welcomeEl.remove();

  container.appendChild(createMessageElement({ role: 'user', text: question }));

  const typingRow = document.createElement('div');
  typingRow.className = 'chat-row assistant';
  typingRow.id = 'tutorTypingIndicator';
  typingRow.innerHTML = `
    <div class="chat-bubble">
      <div class="chat-meta"><i class="fa-solid fa-spinner fa-spin text-violet"></i> Searching your materials &amp; thinking...</div>
    </div>
  `;
  container.appendChild(typingRow);
  container.scrollTop = container.scrollHeight;

  try {
    const res = await apiFetch('/api/tutor/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, subject, mode })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'AI Tutor failed to answer.');
    }

    typingRow.remove();
    container.appendChild(createMessageElement(data.assistantMessage));
    container.scrollTop = container.scrollHeight;

    // Update RAG badge in case local materials were auto-indexed
    const badge = document.getElementById('tutorRagBadge');
    if (data.totalMaterials > 0) {
      badge.className = 'rag-pill';
      badge.innerHTML = `<i class="fa-solid fa-database"></i> RAG Ready • ${data.indexedCount} indexed (${data.totalMaterials} total)`;
    }
  } catch (err) {
    typingRow.remove();
    showTutorError(err.message);
  } finally {
    setButtonLoading(sendBtn, false, '<i class="fa-solid fa-paper-plane"></i> Ask Tutor');
    input.focus();
  }
}

function showTutorError(message) {
  const banner = document.getElementById('tutorErrorBanner');
  banner.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <span>${escapeHtml(message)}</span>`;
  banner.classList.remove('hidden');
}

function hideTutorError() {
  document.getElementById('tutorErrorBanner').classList.add('hidden');
}

/**
 * Safely formats Gemini Markdown responses into clean HTML without allowing XSS.
 */
function formatMarkdownLite(rawText) {
  let html = escapeHtml(rawText || '');

  // Extract fenced code blocks first so line wrapping does not break <pre> formatting
  const codeBlocks = [];
  html = html.replace(/```(?:\w+)?\n([\s\S]*?)```/g, (_, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code>${code.trimEnd()}</code></pre>`);
    return `\n__CODE_BLOCK_${idx}__\n`;
  });

  // Inline code `...`, bold **...**, headings ### / ##
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/^###\s+(.+)$/gm, '<strong>$1</strong>');
  html = html.replace(/^##\s+(.+)$/gm, '<strong>$1</strong>');

  // Convert lines into simple paragraphs and bullet lists
  const lines = html.split('\n');
  const out = [];
  let inList = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const blockMatch = trimmed.match(/^__CODE_BLOCK_(\d+)__$/);
    if (blockMatch) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      out.push(codeBlocks[Number(blockMatch[1])]);
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (bulletMatch) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${bulletMatch[1]}</li>`);
    } else {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      if (trimmed) {
        out.push(`<p>${line}</p>`);
      }
    }
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

/* ==========================================
   Day 4: Quizzes Logic
   ========================================== */
function setupQuizzesUI() {
  const subjectSelect = document.getElementById('quizSubjectSelect');
  const generateForm = document.getElementById('quizGenerateForm');
  const attemptForm = document.getElementById('quizAttemptForm');
  const cancelBtn = document.getElementById('cancelQuizBtn');
  const newQuizBtn = document.getElementById('newQuizAfterResultBtn');

  if (!generateForm) return;

  subjectSelect.addEventListener('change', () => {
    populateQuizTopicDropdown(subjectSelect.value);
  });

  generateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = subjectSelect.value;
    const topic = document.getElementById('quizTopicSelect').value;
    const difficulty = document.getElementById('quizDifficultySelect').value;
    const count = Number(document.getElementById('quizCountSelect').value);
    const questionTypes = Array.from(
      document.querySelectorAll('input[name="quizType"]:checked')
    ).map((el) => el.value);

    if (questionTypes.length === 0) {
      showQuizFeedback('Please select at least one question type.', 'error');
      return;
    }

    const btn = document.getElementById('generateQuizBtn');
    setButtonLoading(btn, true, 'Generating Quiz...');
    showQuizFeedback('Agent 3 is generating questions from your uploaded materials...', 'info');

    try {
      const res = await apiFetch('/api/quizzes/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, topic, difficulty, count, questionTypes })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to generate quiz.');
      }

      hideQuizFeedback();
      activeQuiz = data.quiz;
      renderQuizAttempt(activeQuiz);
    } catch (err) {
      showQuizFeedback(err.message, 'error');
    } finally {
      setButtonLoading(btn, false, '<i class="fa-solid fa-bolt"></i> Generate Quiz');
    }
  });

  attemptForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeQuiz) return;

    const answers = {};
    activeQuiz.questions.forEach((q) => {
      if (q.type === 'mcq' || q.type === 'true_false') {
        const checked = attemptForm.querySelector(`input[name="ans_${q.id}"]:checked`);
        answers[q.id] = checked ? checked.value : '';
      } else {
        const textarea = attemptForm.querySelector(`[name="ans_${q.id}"]`);
        answers[q.id] = textarea ? textarea.value.trim() : '';
      }
    });

    const submitBtn = document.getElementById('submitQuizBtn');
    setButtonLoading(submitBtn, true, 'Grading Answers...');
    showQuizFeedback('Agent 4 is evaluating your answers and updating knowledge levels...', 'info');

    try {
      const res = await apiFetch(`/api/quizzes/${activeQuiz.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to evaluate quiz.');
      }

      hideQuizFeedback();
      renderQuizResults(data.result);
      await Promise.all([loadQuizOptions(), loadDashboardData(), loadAnalytics(), loadLearningPath()]);
    } catch (err) {
      showQuizFeedback(err.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false, '<i class="fa-solid fa-paper-plane"></i> Submit Answers');
    }
  });

  cancelBtn.addEventListener('click', () => {
    document.getElementById('quizAttemptCard').classList.add('hidden');
    document.getElementById('quizSetupCard').classList.remove('hidden');
  });

  newQuizBtn.addEventListener('click', () => {
    document.getElementById('quizResultsCard').classList.add('hidden');
    document.getElementById('quizSetupCard').classList.remove('hidden');
  });
}

async function loadQuizOptions() {
  const subjectSelect = document.getElementById('quizSubjectSelect');
  const historyList = document.getElementById('quizHistoryList');
  if (!subjectSelect) return;

  try {
    const res = await apiFetch('/api/quizzes/options');
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load quiz options.');

    quizTopicsBySubject = data.topicsBySubject || {};

    const prevSubj = subjectSelect.value || 'All';
    subjectSelect.innerHTML = '<option value="All">All Uploaded Subjects</option>';
    (data.subjects || []).forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      if (s === prevSubj) opt.selected = true;
      subjectSelect.appendChild(opt);
    });

    populateQuizTopicDropdown(subjectSelect.value);
    renderQuizHistory(data.recentResults || []);
  } catch (err) {
    if (historyList) {
      historyList.innerHTML = `<div class="empty-state"><p>${escapeHtml(err.message)}</p></div>`;
    }
  }
}

function populateQuizTopicDropdown(selectedSubject) {
  const topicSelect = document.getElementById('quizTopicSelect');
  const prevTopic = topicSelect.value || 'All';
  let topics = [];

  if (selectedSubject === 'All') {
    topics = [...new Set(Object.values(quizTopicsBySubject).flat())].sort();
  } else {
    topics = quizTopicsBySubject[selectedSubject] || [];
  }

  topicSelect.innerHTML = '<option value="All">All Topics</option>';
  topics.forEach((t) => {
    const opt = document.createElement('option');
    opt.value = t;
    opt.textContent = t;
    if (t === prevTopic) opt.selected = true;
    topicSelect.appendChild(opt);
  });
}

function renderQuizAttempt(quiz) {
  document.getElementById('quizSetupCard').classList.add('hidden');
  document.getElementById('quizResultsCard').classList.add('hidden');
  const attemptCard = document.getElementById('quizAttemptCard');
  attemptCard.classList.remove('hidden');

  document.getElementById('activeQuizTitle').textContent = quiz.quizTitle;
  document.getElementById('activeQuizMeta').textContent =
    `${quiz.subject} • ${quiz.difficulty} • ${quiz.questions.length} questions (${quiz.totalMarks} marks)`;

  const form = document.getElementById('quizAttemptForm');
  form.innerHTML = '';

  const typeLabelMap = {
    mcq: 'Multiple Choice',
    true_false: 'True / False',
    short_answer: 'Short Answer',
    concept: 'Concept-Based'
  };

  quiz.questions.forEach((q, idx) => {
    const card = document.createElement('div');
    card.className = 'question-card';

    let inputHtml = '';
    if (q.type === 'mcq' || q.type === 'true_false') {
      inputHtml = `
        <div class="options-stack">
          ${q.options
            .map(
              (opt) => `
              <label class="option-choice">
                <input type="radio" name="ans_${escapeHtml(q.id)}" value="${escapeHtml(opt)}" />
                <span>${escapeHtml(opt)}</span>
              </label>
            `
            )
            .join('')}
        </div>
      `;
    } else {
      inputHtml = `
        <textarea
          class="answer-textarea"
          name="ans_${escapeHtml(q.id)}"
          rows="${q.type === 'concept' ? 3 : 2}"
          placeholder="Type your answer here..."
        ></textarea>
      `;
    }

    card.innerHTML = `
      <div class="question-header">
        <span class="question-num">Question ${idx + 1} • ${typeLabelMap[q.type] || q.type} (${q.maxMarks}m)</span>
        <span class="topic-chip">${escapeHtml(q.topic)}</span>
      </div>
      <div class="question-text">${escapeHtml(q.question)}</div>
      ${inputHtml}
    `;
    form.appendChild(card);
  });

  const updateProgress = () => {
    let answered = 0;
    quiz.questions.forEach((q) => {
      if (q.type === 'mcq' || q.type === 'true_false') {
        if (form.querySelector(`input[name="ans_${q.id}"]:checked`)) answered += 1;
      } else {
        const el = form.querySelector(`[name="ans_${q.id}"]`);
        if (el && el.value.trim()) answered += 1;
      }
    });
    document.getElementById('activeQuizProgress').textContent = `${answered} / ${quiz.questions.length} answered`;
  };

  form.addEventListener('input', updateProgress);
  form.addEventListener('change', updateProgress);
  updateProgress();
}

function renderQuizResults(result) {
  document.getElementById('quizSetupCard').classList.add('hidden');
  document.getElementById('quizAttemptCard').classList.add('hidden');
  const resultsCard = document.getElementById('quizResultsCard');
  resultsCard.classList.remove('hidden');

  const statusLabel = result.percentage >= 80 ? 'strong' : result.percentage >= 55 ? 'average' : 'weak';
  document.getElementById('resultsHero').innerHTML = `
    <div>
      <h3>${escapeHtml(result.quizTitle || 'Quiz Results')}</h3>
      <p class="page-subtitle">${escapeHtml(result.subject)} • ${escapeHtml(result.difficulty)}</p>
    </div>
    <div>
      <div class="results-score-big">${result.percentage}% (${result.score}/${result.totalMarks})</div>
      <span class="status-pill ${statusLabel}">Performance: ${statusLabel}</span>
    </div>
  `;

  document.getElementById('resultsTopicBreakdown').innerHTML = (result.topicBreakdown || [])
    .map(
      (t) => `
      <div class="topic-breakdown-card">
        <div class="mastery-top">
          <strong>${escapeHtml(t.topic)}</strong>
          <span class="status-pill ${t.status}">${t.percentage}%</span>
        </div>
        <small class="status-sub">${t.correct}/${t.total} correct (${t.marksAwarded}/${t.maxMarks} marks)</small>
      </div>
    `
    )
    .join('');

  document.getElementById('resultsReviewList').innerHTML = (result.evaluatedAnswers || [])
    .map(
      (a, idx) => `
      <div class="review-card ${a.isCorrect ? 'correct' : 'incorrect'}">
        <div class="question-header">
          <span class="question-num">Q${idx + 1} • ${escapeHtml(a.topic)} (${a.marksAwarded}/${a.maxMarks} marks)</span>
          <span class="status-pill ${a.isCorrect ? 'strong' : 'weak'}">
            ${a.isCorrect ? 'Correct' : 'Needs Review'}
          </span>
        </div>
        <div class="question-text">${escapeHtml(a.question)}</div>
        <div class="review-answer-grid">
          <div class="review-box"><strong>Your Answer:</strong><br/>${escapeHtml(a.userAnswer)}</div>
          <div class="review-box"><strong>Expected Answer:</strong><br/>${escapeHtml(a.correctAnswer)}</div>
        </div>
        <p class="review-explanation"><strong>Feedback:</strong> ${escapeHtml(a.feedback)}</p>
        <p class="review-explanation"><strong>Explanation:</strong> ${escapeHtml(a.explanation)} <em>(${escapeHtml(a.sourceMaterial)})</em></p>
      </div>
    `
    )
    .join('');
}

function renderQuizHistory(results) {
  const list = document.getElementById('quizHistoryList');
  if (!list) return;

  if (results.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <i class="fa-regular fa-clipboard"></i>
        <p>No quizzes completed yet. Generate your first quiz above!</p>
      </div>
    `;
    return;
  }

  list.innerHTML = '';
  results.forEach((r) => {
    const status = r.percentage >= 80 ? 'strong' : r.percentage >= 55 ? 'average' : 'weak';
    const row = document.createElement('div');
    row.className = 'history-row';
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(r.quizTitle || 'Study Quiz')}</strong>
        <div class="material-meta">${escapeHtml(r.subject)} • ${escapeHtml(r.difficulty)} • ${new Date(r.createdAt).toLocaleString()}</div>
      </div>
      <div class="material-actions">
        <span class="status-pill ${status}">${r.percentage}% (${r.score}/${r.totalMarks})</span>
        <button class="btn btn-secondary" data-view-result="${r.id}">Review</button>
      </div>
    `;
    list.appendChild(row);
  });

  list.querySelectorAll('[data-view-result]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiFetch(`/api/quizzes/results/${btn.dataset.viewResult}`);
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load quiz result.');
        renderQuizResults(data.result);
      } catch (err) {
        showQuizFeedback(err.message, 'error');
      }
    });
  });
}

function showQuizFeedback(message, type) {
  const banner = document.getElementById('quizFeedback');
  banner.className = `feedback-banner ${type}`;
  const icon =
    type === 'success'
      ? 'fa-circle-check'
      : type === 'error'
      ? 'fa-triangle-exclamation'
      : 'fa-spinner fa-spin';
  banner.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${escapeHtml(message)}</span>`;
}

function hideQuizFeedback() {
  document.getElementById('quizFeedback').classList.add('hidden');
}

/* ==========================================
   Day 5: Analytics & Learning Path Logic
   ========================================== */
async function loadAnalytics() {
  const avgEl = document.getElementById('anaAvgScore');
  if (!avgEl) return;

  try {
    const res = await apiFetch('/api/analytics');
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load analytics.');

    document.getElementById('analyticsEmptyBanner').classList.toggle('hidden', data.hasData);
    avgEl.textContent = `${data.overview.averageScore}%`;
    document.getElementById('anaTotalQuizzes').textContent = data.overview.totalQuizzes;
    document.getElementById('anaStrongCount').textContent = data.overview.strongCount;
    document.getElementById('anaWeakCount').textContent = data.overview.weakCount;

    renderAnalyticsCharts(data.topicMastery, data.scoreTrend);
    renderTierList('anaStrongList', data.strongTopics, 'No strong topics yet (80%+).');
    renderTierList('anaAverageList', data.averageTopics, 'No average topics right now.');
    renderTierList('anaWeakList', data.weakTopics, 'No weak topics detected!');
    renderRecurringMistakes(data.recurringMistakes);
  } catch (err) {
    console.error('Analytics load error:', err);
  }
}

function renderAnalyticsCharts(topics, trend) {
  const topicCanvas = document.getElementById('analyticsTopicChart');
  const trendCanvas = document.getElementById('analyticsTrendChart');
  if (!topicCanvas || !trendCanvas || typeof Chart === 'undefined') return;

  if (analyticsTopicChart) analyticsTopicChart.destroy();
  if (analyticsTrendChart) analyticsTrendChart.destroy();

  const topicLabels = topics.length ? topics.map((t) => t.topic) : ['No quiz data yet'];
  const topicScores = topics.length ? topics.map((t) => t.masteryLevel) : [0];
  const topicColors = topics.length
    ? topics.map((t) =>
        t.knowledgeStatus === 'strong'
          ? '#10b981'
          : t.knowledgeStatus === 'average'
          ? '#f59e0b'
          : '#ef4444'
      )
    : ['#cbd5e1'];

  analyticsTopicChart = new Chart(topicCanvas, {
    type: 'bar',
    data: {
      labels: topicLabels,
      datasets: [
        {
          label: 'Mastery (%)',
          data: topicScores,
          backgroundColor: topicColors,
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { min: 0, max: 100 } },
      plugins: { legend: { display: false } }
    }
  });

  analyticsTrendChart = new Chart(trendCanvas, {
    type: 'line',
    data: {
      labels: trend.labels?.length ? trend.labels : ['No quizzes yet'],
      datasets: [
        {
          label: 'Score (%)',
          data: trend.scores?.length ? trend.scores : [0],
          borderColor: '#8b5cf6',
          backgroundColor: 'rgba(244, 114, 182, 0.18)',
          pointBackgroundColor: '#f472b6',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointRadius: 5,
          fill: true,
          tension: 0.4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { min: 0, max: 100 } }
    }
  });
}

function renderTierList(containerId, items, emptyText) {
  const el = document.getElementById(containerId);
  if (!items || items.length === 0) {
    el.innerHTML = `<p class="page-subtitle">${escapeHtml(emptyText)}</p>`;
    return;
  }

  el.innerHTML = items
    .map(
      (t) => `
      <div class="tier-item">
        <div class="mastery-top">
          <strong>${escapeHtml(t.topic)}</strong>
          <span class="status-pill ${t.knowledgeStatus}">${t.masteryLevel}%</span>
        </div>
        <small class="status-sub">${escapeHtml(t.subject)} • ${t.attempts} question(s)</small>
      </div>
    `
    )
    .join('');
}

function renderRecurringMistakes(mistakes) {
  const list = document.getElementById('anaMistakesList');
  if (!mistakes || mistakes.length === 0) {
    list.innerHTML = `<div class="empty-state"><p>No recurring mistakes detected yet.</p></div>`;
    return;
  }

  list.innerHTML = mistakes
    .map(
      (m) => `
      <div class="history-row">
        <div>
          <strong>${escapeHtml(m.topic)}</strong> <span class="subject-tag">${escapeHtml(m.subject)}</span>
          <div class="material-meta">
            Missed ${m.incorrectCount} of ${m.attempts} question(s) • Current mastery: ${m.masteryLevel}%
            ${m.sampleMissedQuestion ? `• Sample missed: "${escapeHtml(m.sampleMissedQuestion)}"` : ''}
          </div>
        </div>
        <span class="status-pill ${m.knowledgeStatus}">${m.recurringMistake ? 'Recurring Gap' : 'Needs Review'}</span>
      </div>
    `
    )
    .join('');
}

function setupLearningPathUI() {
  const regenBtn = document.getElementById('regeneratePathBtn');
  if (!regenBtn) return;

  regenBtn.addEventListener('click', async () => {
    setButtonLoading(regenBtn, true, 'Analyzing Gaps...');
    showLpFeedback('Agent 5 is analyzing your quiz performance and prerequisites...', 'info');
    try {
      const res = await apiFetch('/api/learning-path/generate', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to regenerate learning path.');
      hideLpFeedback();
      renderLearningPath(data);
    } catch (err) {
      showLpFeedback(err.message, 'error');
    } finally {
      setButtonLoading(regenBtn, false, '<i class="fa-solid fa-wand-magic-sparkles"></i> Refresh Learning Path');
    }
  });
}

async function loadLearningPath() {
  const stepsEl = document.getElementById('lpStepsList');
  if (!stepsEl) return;

  try {
    const res = await apiFetch('/api/learning-path');
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load learning path.');
    renderLearningPath(data);
  } catch (err) {
    showLpFeedback(err.message, 'error');
  }
}

function renderLearningPath(data) {
  const summary = data.knowledgeGapSummary || {};
  document.getElementById('lpHeadline').textContent =
    summary.headline || 'Your Adaptive Study Roadmap';
  document.getElementById('lpRevisionAdvice').textContent = summary.revisionAdvice || '';

  const prog = data.progress || { completedCount: 0, totalCount: 0, progressPercent: 0 };
  document.getElementById('lpProgressText').textContent =
    `${prog.completedCount} / ${prog.totalCount} completed (${prog.progressPercent}%)`;
  document.getElementById('lpProgressFill').style.width = `${prog.progressPercent}%`;

  const prereqBox = document.getElementById('lpPrerequisitesBox');
  const prereqs = summary.missingPrerequisites || [];
  if (prereqs.length > 0) {
    prereqBox.classList.remove('hidden');
    prereqBox.innerHTML = prereqs
      .map(
        (p) => `
        <div class="prereq-alert-item">
          <strong>Missing Prerequisite Detected:</strong>
          Weakness in <em>${escapeHtml(p.weakTopic)}</em> may stem from <strong>${escapeHtml(p.missingPrerequisite)}</strong> — ${escapeHtml(p.reason)}
        </div>
      `
      )
      .join('');
  } else {
    prereqBox.classList.add('hidden');
    prereqBox.innerHTML = '';
  }

  const list = document.getElementById('lpStepsList');
  const steps = data.learningPaths || [];
  if (steps.length === 0) {
    list.innerHTML = `<div class="card empty-state"><p>No learning steps generated yet. Click Refresh Learning Path above.</p></div>`;
    return;
  }

  list.innerHTML = '';
  steps.forEach((step) => {
    const isDone = step.completionStatus === 'completed';
    const card = document.createElement('div');
    card.className = `lp-step-card ${isDone ? 'completed' : ''}`;

    const actionButtonHtml =
      step.actionType === 'tutor'
        ? `<button class="btn btn-secondary" data-lp-tutor="${escapeHtml(step.tutorPrompt || `Explain ${step.topic} simply.`)}">
             <i class="fa-solid fa-robot"></i> Ask AI Tutor
           </button>`
        : step.actionType === 'materials'
        ? `<button class="btn btn-secondary" data-lp-jump="materials">
             <i class="fa-solid fa-folder-open"></i> Open Material
           </button>`
        : `<button class="btn btn-secondary" data-lp-quiz="${escapeHtml(step.subject)}">
             <i class="fa-solid fa-bolt"></i> Practice Quiz
           </button>`;

    card.innerHTML = `
      <div class="lp-step-left">
        <div class="lp-step-num">${isDone ? '<i class="fa-solid fa-check"></i>' : step.stepOrder}</div>
        <div>
          <div class="lp-badges">
            <span class="priority-badge ${step.priority}">${step.priority} priority</span>
            <span class="step-type-badge">${escapeHtml(step.stepType)}</span>
            <span class="subject-tag">${escapeHtml(step.subject)}</span>
          </div>
          <h4>${escapeHtml(step.title)}</h4>
          <p class="material-summary">${escapeHtml(step.recommendation)}</p>
          <div class="material-meta">
            <i class="fa-regular fa-file-lines"></i> Recommended material: <strong>${escapeHtml(step.recommendedMaterial)}</strong>
          </div>
        </div>
      </div>
      <div class="lp-step-actions">
        ${actionButtonHtml}
        <button class="btn ${isDone ? 'btn-secondary' : 'btn-primary'}" data-toggle-step="${step.id}">
          <i class="fa-regular ${isDone ? 'fa-square-check' : 'fa-square'}"></i>
          ${isDone ? 'Completed' : 'Mark Done'}
        </button>
      </div>
    `;
    list.appendChild(card);
  });

  list.querySelectorAll('[data-toggle-step]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiFetch(`/api/learning-path/${btn.dataset.toggleStep}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        const updated = await res.json();
        if (!res.ok || !updated.ok) throw new Error(updated.error || 'Update failed.');
        renderLearningPath(updated);
      } catch (err) {
        showLpFeedback(err.message, 'error');
      }
    });
  });

  list.querySelectorAll('[data-lp-tutor]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView('tutor');
      const tutorInput = document.getElementById('tutorInput');
      if (tutorInput) {
        tutorInput.value = btn.dataset.lpTutor;
        tutorInput.focus();
      }
    });
  });

  list.querySelectorAll('[data-lp-quiz]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView('quizzes');
      const subjEl = document.getElementById('quizSubjectSelect');
      if (subjEl && [...subjEl.options].some((o) => o.value === btn.dataset.lpQuiz)) {
        subjEl.value = btn.dataset.lpQuiz;
        populateQuizTopicDropdown(btn.dataset.lpQuiz);
      }
    });
  });

  list.querySelectorAll('[data-lp-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.lpJump));
  });
}

function showLpFeedback(message, type) {
  const banner = document.getElementById('lpFeedback');
  banner.className = `feedback-banner ${type}`;
  const icon =
    type === 'success'
      ? 'fa-circle-check'
      : type === 'error'
      ? 'fa-triangle-exclamation'
      : 'fa-spinner fa-spin';
  banner.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${escapeHtml(message)}</span>`;
}

function hideLpFeedback() {
  document.getElementById('lpFeedback').classList.add('hidden');
}

/* ==========================================
   Day 6: Supabase Auth UI Logic
   ========================================== */
function setupAuthUI() {
  const tabs = document.querySelectorAll('[data-auth-tab]');
  const authForm = document.getElementById('authForm');
  const logoutBtn = document.getElementById('logoutBtn');

  if (!authForm) return;

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      authMode = tab.dataset.authTab;
      tabs.forEach((t) => t.classList.toggle('active', t === tab));
      document.getElementById('authNameGroup').classList.toggle('hidden', authMode !== 'signup');
      document.getElementById('authSubmitBtn').innerHTML =
        authMode === 'signup'
          ? '<i class="fa-solid fa-user-plus"></i> Create Account'
          : '<i class="fa-solid fa-right-to-bracket"></i> Sign In';
      document.getElementById('authFeedback').classList.add('hidden');
    });
  });

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('authName').value.trim();
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const submitBtn = document.getElementById('authSubmitBtn');
    const endpoint = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';

    setButtonLoading(submitBtn, true, authMode === 'signup' ? 'Creating Account...' : 'Signing In...');

    try {
      const res = await window.fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }

      if (data.requiresEmailConfirmation) {
        showAuthFeedback(data.message, 'info');
        return;
      }

      setAuthToken(data.accessToken);
      updateUserBadge(data.user, true);
      closeAuthModal();
      await loadAllAppData();
    } catch (err) {
      showAuthFeedback(err.message, 'error');
    } finally {
      setButtonLoading(
        submitBtn,
        false,
        authMode === 'signup'
          ? '<i class="fa-solid fa-user-plus"></i> Create Account'
          : '<i class="fa-solid fa-right-to-bracket"></i> Sign In'
      );
    }
  });

  logoutBtn.addEventListener('click', () => {
    setAuthToken('');
    updateUserBadge({ name: 'Student' }, false);
    openAuthModal();
  });
}

async function checkAuthSession() {
  try {
    const res = await apiFetch('/api/auth/session');
    const data = await res.json();
    supabaseEnabled = Boolean(data.supabaseEnabled);

    if (!supabaseEnabled) {
      updateUserBadge({ name: 'Student' }, false);
      closeAuthModal();
      return true;
    }

    if (data.authenticated && data.user) {
      updateUserBadge(data.user, true);
      closeAuthModal();
      return true;
    }

    openAuthModal();
    return false;
  } catch {
    return true;
  }
}

function updateUserBadge(user, showLogout) {
  const name = user?.name || 'Student';
  document.getElementById('userDisplayName').textContent = name;
  document.getElementById('userAvatar').textContent = name.charAt(0).toUpperCase();
  document.getElementById('logoutBtn').classList.toggle('hidden', !showLogout);
}

function openAuthModal() {
  document.getElementById('authModal').classList.remove('hidden');
}

function closeAuthModal() {
  document.getElementById('authModal').classList.add('hidden');
}

function showAuthFeedback(message, type) {
  const banner = document.getElementById('authFeedback');
  banner.className = `feedback-banner ${type}`;
  banner.innerHTML = `<i class="fa-solid fa-circle-info"></i> <span>${escapeHtml(message)}</span>`;
}
