const LANG_LABELS = {
  auto: '자동',
  ko: '한국어',
  en: '영어',
  ja: '일본어',
  'zh-CN': '중국어(간체)',
  'zh-TW': '중국어(번체)',
  es: '스페인어',
  fr: '프랑스어',
  de: '독일어',
  vi: '베트남어',
  th: '태국어',
  ru: '러시아어',
};

const PAPAGO_LANG = {
  ko: 'ko',
  en: 'en',
  ja: 'ja',
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  es: 'es',
  fr: 'fr',
  de: 'de',
  vi: 'vi',
  th: 'th',
  ru: 'ru',
};

const DEEPL_LANG = {
  ko: 'ko',
  en: 'en',
  ja: 'ja',
  'zh-CN': 'zh',
  'zh-TW': 'zh',
  es: 'es',
  fr: 'fr',
  de: 'de',
  ru: 'ru',
};

const GOOGLE_LANG = {
  ko: 'ko',
  en: 'en',
  ja: 'ja',
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  es: 'es',
  fr: 'fr',
  de: 'de',
  vi: 'vi',
  th: 'th',
  ru: 'ru',
};

const MYMEMORY_LANG = {
  ko: 'ko',
  en: 'en',
  ja: 'ja',
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  es: 'es',
  fr: 'fr',
  de: 'de',
  vi: 'vi',
  th: 'th',
  ru: 'ru',
};

const API_BASE = window.location.protocol === 'file:'
  ? 'http://127.0.0.1:8765'
  : '';

const $ = (id) => document.getElementById(id);

const sourceLang = $('sourceLang');
const targetLang = $('targetLang');
const sourceText = $('sourceText');
const resultArea = $('resultArea');
const charCount = $('charCount');
const translateBtn = $('translateBtn');
const copyBtn = $('copyBtn');
const apiNote = $('apiNote');
const toast = $('toast');
const summarizeBtn = $('summarizeBtn');
const stopTtsBtn = $('stopTtsBtn');
const summaryBox = $('summaryBox');
const summaryNote = $('summaryNote');

let currentResult = '';
let currentSummary = '';
let currentUtterance = null;
let loadedFileName = '';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'xml', 'html', 'htm', 'log', 'srt', 'rtf',
]);

const CHUNK_SIZE = 3000;
const CHUNK_DELAY_MS = 500;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

function updateCharCount() {
  const len = sourceText.value.length;
  charCount.textContent = `${len.toLocaleString()}자`;
}

function swapLanguages() {
  if (sourceLang.value === 'auto') {
    showToast('자동 감지 모드에서는 언어를 바꿀 수 없습니다.');
    return;
  }
  const from = sourceLang.value;
  const to = targetLang.value;
  sourceLang.value = to;
  targetLang.value = from;

  if (currentResult) {
    sourceText.value = currentResult;
    currentResult = '';
    resultArea.innerHTML = '<p class="placeholder">번역 결과가 여기에 표시됩니다.</p>';
    copyBtn.disabled = true;
  }
  updateCharCount();
}

function buildGoogleUrl(text, from, to) {
  const sl = from === 'auto' ? 'auto' : (GOOGLE_LANG[from] || from);
  const tl = GOOGLE_LANG[to] || to;
  const params = new URLSearchParams({ sl, tl, op: 'translate', text });
  return `https://translate.google.co.kr/?${params}`;
}

function buildPapagoUrl(text, from, to) {
  const sk = from === 'auto' ? 'ko' : (PAPAGO_LANG[from] || from);
  const tk = PAPAGO_LANG[to] || to;
  const params = new URLSearchParams({ sk, tk, st: text });
  return `https://papago.naver.com/?${params}`;
}

function buildDeepLUrl(text, from, to) {
  const src = from === 'auto' ? 'en' : (DEEPL_LANG[from] || from);
  const tgt = DEEPL_LANG[to] || to;
  const encoded = encodeURIComponent(text);
  return `https://www.deepl.com/ko/translator#${src}/${tgt}/${encoded}`;
}

function openService(service) {
  const text = sourceText.value.trim();
  if (!text) {
    showToast('먼저 번역할 텍스트를 입력하세요.');
    sourceText.focus();
    return;
  }
  const from = sourceLang.value;
  const to = targetLang.value;
  const urls = {
    google: buildGoogleUrl(text, from, to),
    papago: buildPapagoUrl(text, from, to),
    deepl: buildDeepLUrl(text, from, to),
  };
  window.open(urls[service], '_blank', 'noopener');
}

function openAllServices() {
  const text = sourceText.value.trim();
  if (!text) {
    showToast('먼저 번역할 텍스트를 입력하세요.');
    sourceText.focus();
    return;
  }
  ['google', 'papago', 'deepl'].forEach((s) => openService(s));
}

function myMemoryLangPair(from, to) {
  const src = from === 'auto' ? 'en' : (MYMEMORY_LANG[from] || from);
  const tgt = MYMEMORY_LANG[to] || to;
  return `${src}|${tgt}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function splitIntoChunks(text, maxSize) {
  if (text.length <= maxSize) return [text];

  const chunks = [];
  const paragraphs = text.split(/\n{2,}/);
  let current = '';

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const paragraph of paragraphs) {
    if (paragraph.length > maxSize) {
      flush();
      const sentences = paragraph.split(/(?<=[.!?。！？\n])\s*/);
      for (const sentence of sentences) {
        if ((current + sentence).length > maxSize) {
          flush();
          if (sentence.length > maxSize) {
            for (let i = 0; i < sentence.length; i += maxSize) {
              chunks.push(sentence.slice(i, i + maxSize));
            }
          } else {
            current = sentence;
          }
        } else {
          current += (current ? ' ' : '') + sentence;
        }
      }
    } else if ((current + '\n\n' + paragraph).length > maxSize) {
      flush();
      current = paragraph;
    } else {
      current += (current ? '\n\n' : '') + paragraph;
    }
  }
  flush();
  return chunks.length ? chunks : [text];
}

async function checkServer() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

async function translateWithGemini(text, from, to) {
  const res = await fetch(`${API_BASE}/api/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, from, to }),
  });

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(
      res.status === 501
        ? '잘못된 서버가 실행 중입니다. run_web.bat으로 다시 실행해 주세요.'
        : '번역 서버 응답을 해석하지 못했습니다.',
    );
  }

  if (!res.ok) throw new Error(data.error || '번역에 실패했습니다.');
  return { text: data.text, model: data.model };
}

async function translateText(text, from, to, onProgress) {
  const chunks = splitIntoChunks(text, CHUNK_SIZE);
  const translated = [];
  let model = 'gemini-2.5-flash';

  for (let i = 0; i < chunks.length; i++) {
    onProgress?.(i + 1, chunks.length);
    const result = await translateWithGemini(chunks[i], from, to);
    translated.push(result.text);
    model = result.model || model;
    if (i < chunks.length - 1) await sleep(CHUNK_DELAY_MS);
  }

  const note = chunks.length > 1
    ? `${model} · ${chunks.length}개 구간으로 번역`
    : `${model} · Gemini 번역`;

  return { text: translated.join('\n\n'), note };
}

function getFileExtension(name) {
  const parts = name.split('.');
  return parts.length > 1 ? parts.pop().toLowerCase() : '';
}

function stripHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\s+\n/g, '\n').trim();
}

async function readTextFile(file) {
  const ext = getFileExtension(file.name);
  const raw = await file.text();
  if (ext === 'html' || ext === 'htm') return stripHtml(raw);
  if (ext === 'json') {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
  return raw;
}

async function readPdfFile(file) {
  if (!window.pdfjsLib) throw new Error('PDF 라이브러리를 불러오지 못했습니다.');
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pages = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((item) => item.str).join(' ');
    pages.push(text.trim());
  }

  return pages.filter(Boolean).join('\n\n');
}

async function readDocxFile(file) {
  if (!window.mammoth) throw new Error('DOCX 라이브러리를 불러오지 못했습니다.');
  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value.trim();
}

async function extractTextFromFile(file) {
  const ext = getFileExtension(file.name);

  if (TEXT_EXTENSIONS.has(ext)) return readTextFile(file);
  if (ext === 'pdf') return readPdfFile(file);
  if (ext === 'docx') return readDocxFile(file);

  throw new Error(`지원하지 않는 파일 형식입니다: .${ext || '알 수 없음'}`);
}

function setLoadedFile(name) {
  loadedFileName = name;
  const dropZone = $('dropZone');
  const fileBadge = $('fileBadge');
  const fileName = $('fileName');

  if (name) {
    dropZone.classList.add('has-file');
    fileBadge.hidden = false;
    fileName.textContent = name;
  } else {
    dropZone.classList.remove('has-file');
    fileBadge.hidden = true;
    fileName.textContent = '';
  }
}

function setDragState(active) {
  $('dropZone').classList.toggle('drag-over', active);
  $('inputPanel').classList.toggle('drag-over', active);
}

async function handleFiles(files) {
  const file = files?.[0];
  if (!file) return;

  setDragState(false);
  translateBtn.disabled = true;
  resultArea.className = 'result-area loading';
  resultArea.textContent = `"${file.name}" 읽는 중...`;
  apiNote.textContent = '';
  copyBtn.disabled = true;
  currentResult = '';

  try {
    const text = await extractTextFromFile(file);
    if (!text.trim()) throw new Error('파일에서 텍스트를 찾을 수 없습니다.');

    sourceText.value = text;
    setLoadedFile(file.name);
    updateCharCount();
    showToast(`"${file.name}" 불러옴 — 번역을 시작합니다.`);
    await doTranslate({ fromFile: true });
  } catch (err) {
    setLoadedFile('');
    resultArea.className = 'result-area error';
    resultArea.textContent = err.message || '파일을 읽지 못했습니다.';
    showToast(err.message || '파일을 읽지 못했습니다.');
    translateBtn.disabled = false;
  }
}

function initDragAndDrop() {
  const dropZone = $('dropZone');
  const inputPanel = $('inputPanel');
  const fileInput = $('fileInput');
  const targets = [dropZone, inputPanel];

  const preventDefaults = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  targets.forEach((el) => {
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((event) => {
      el.addEventListener(event, preventDefaults);
    });

    el.addEventListener('dragenter', () => setDragState(true));
    el.addEventListener('dragover', () => setDragState(true));
    el.addEventListener('dragleave', (e) => {
      if (!el.contains(e.relatedTarget)) setDragState(false);
    });
    el.addEventListener('drop', (e) => {
      setDragState(false);
      handleFiles(e.dataTransfer.files);
    });
  });

  $('browseBtn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    handleFiles(fileInput.files);
    fileInput.value = '';
  });

  $('clearFileBtn').addEventListener('click', () => {
    setLoadedFile('');
    showToast('첨부된 파일 정보를 제거했습니다.');
  });
}

async function doTranslate(options = {}) {
  const text = sourceText.value.trim();
  if (!text) {
    showToast('번역할 텍스트를 입력하세요.');
    sourceText.focus();
    return;
  }

  translateBtn.disabled = true;
  resultArea.className = 'result-area loading';
  resultArea.textContent = '번역 중...';
  apiNote.textContent = '';
  copyBtn.disabled = true;
  currentResult = '';

  const from = sourceLang.value;
  const to = targetLang.value;

  try {
    const result = await translateText(text, from, to, (current, total) => {
      resultArea.textContent = total > 1
        ? `번역 중... (${current}/${total})`
        : '번역 중...';
    });

    currentResult = result.text;
    resultArea.className = 'result-area';
    resultArea.textContent = currentResult;
    apiNote.textContent = result.note;
    copyBtn.disabled = false;
    saveHistory(text, currentResult);

    if (options.fromFile && loadedFileName) {
      showToast(`"${loadedFileName}" 번역 완료`);
    }
  } catch (err) {
    resultArea.className = 'result-area error';
    resultArea.textContent = err.message || '번역 중 오류가 발생했습니다.';
    const isNetwork = err instanceof TypeError;
    showToast(
      isNetwork
        ? 'run_web.bat으로 서버를 실행한 뒤 http://127.0.0.1:8765 로 접속해 주세요.'
        : '번역 실패 — 아래 Google/Papago/DeepL 버튼을 이용해 보세요.',
    );
  } finally {
    translateBtn.disabled = false;
  }
}

function copyResult() {
  if (!currentResult) return;
  navigator.clipboard.writeText(currentResult).then(() => {
    showToast('번역 결과가 복사되었습니다.');
  }).catch(() => {
    showToast('복사에 실패했습니다.');
  });
}

const HISTORY_KEY = 'transla_history';
const MAX_HISTORY = 10;

function saveHistory(source, result) {
  const entry = {
    source,
    result,
    from: sourceLang.value,
    to: targetLang.value,
    time: Date.now(),
  };

  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch { list = []; }

  list.unshift(entry);
  list = list.slice(0, MAX_HISTORY);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  renderHistory();
}

function renderHistory() {
  const section = $('historySection');
  const listEl = $('historyList');
  let list = [];

  try {
    list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch { list = []; }

  if (!list.length) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  listEl.innerHTML = list.map((item, i) => `
    <li class="history-item" data-index="${i}">
      <div class="history-source">${escapeHtml(item.source)}</div>
      <div class="history-meta">${LANG_LABELS[item.from] || item.from} → ${LANG_LABELS[item.to] || item.to}</div>
    </li>
  `).join('');

  listEl.querySelectorAll('.history-item').forEach((el) => {
    el.addEventListener('click', () => {
      const item = list[Number(el.dataset.index)];
      sourceLang.value = item.from;
      targetLang.value = item.to;
      sourceText.value = item.source;
      currentResult = item.result;
      resultArea.className = 'result-area';
      resultArea.textContent = item.result;
      copyBtn.disabled = false;
      updateCharCount();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory();
  showToast('기록이 삭제되었습니다.');
}

function getTextForSummary() {
  const translated = currentResult.trim();
  if (translated) return translated;
  return sourceText.value.trim();
}

function pickKoreanVoice() {
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => /ko|korean/i.test(`${v.lang} ${v.name}`)) || voices[0] || null;
}

function stopTts() {
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
  }
  currentUtterance = null;
  summaryBox.classList.remove('speaking');
  stopTtsBtn.hidden = true;
}

function speakSummary(text) {
  if (!('speechSynthesis' in window)) {
    showToast('이 브라우저는 TTS를 지원하지 않습니다.');
    return;
  }

  stopTts();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ko-KR';
  utterance.rate = 1;
  const voice = pickKoreanVoice();
  if (voice) utterance.voice = voice;

  utterance.onstart = () => {
    summaryBox.classList.add('speaking');
    stopTtsBtn.hidden = false;
    summaryNote.textContent = '음성으로 읽는 중...';
  };

  utterance.onend = () => {
    summaryBox.classList.remove('speaking');
    stopTtsBtn.hidden = true;
    summaryNote.textContent = 'gemini-2.5-flash 요약 완료';
    currentUtterance = null;
  };

  utterance.onerror = () => {
    summaryBox.classList.remove('speaking');
    stopTtsBtn.hidden = true;
    showToast('TTS 재생에 실패했습니다.');
  };

  currentUtterance = utterance;
  speechSynthesis.speak(utterance);
}

function setSummaryBox(text, state = 'normal') {
  summaryBox.className = 'summary-box';
  if (state === 'loading') {
    summaryBox.classList.add('loading');
    summaryBox.textContent = text;
    return;
  }
  if (state === 'error') {
    summaryBox.classList.add('error');
    summaryBox.textContent = text;
    return;
  }
  if (!text) {
    summaryBox.innerHTML = '<p class="placeholder">요약 결과가 여기에 표시됩니다.</p>';
    return;
  }
  summaryBox.textContent = text;
}

async function summarizeAndSpeak() {
  const text = getTextForSummary();
  if (!text) {
    showToast('요약할 텍스트가 없습니다. 원문을 입력하거나 번역해 주세요.');
    return;
  }

  summarizeBtn.disabled = true;
  stopTts();
  setSummaryBox('Gemini로 3줄 요약 중...', 'loading');
  summaryNote.textContent = 'gemini-2.5-flash 요청 중...';
  currentSummary = '';

  try {
    const res = await fetch(`${API_BASE}/api/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        lang: targetLang.value,
      }),
    });

    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(
        res.status === 501
          ? '잘못된 서버가 실행 중입니다. run_web.bat으로 다시 실행해 주세요.'
          : '서버 응답을 해석하지 못했습니다.',
      );
    }
    if (!res.ok) throw new Error(data.error || '요약에 실패했습니다.');

    currentSummary = data.summary;
    setSummaryBox(currentSummary);
    summaryNote.textContent = `${data.model} · 3줄 요약 완료 — TTS 재생 중`;
    showToast('3줄 요약 완료 — 읽어드립니다.');
    speakSummary(currentSummary);
  } catch (err) {
    const isNetwork = err instanceof TypeError;
    setSummaryBox(
      isNetwork
        ? '서버에 연결할 수 없습니다. run_web.bat으로 서버를 실행해 주세요.'
        : (err.message || '요약에 실패했습니다.'),
      'error',
    );
    summaryNote.textContent = isNetwork
      ? 'http://127.0.0.1:8765 로 접속해야 합니다.'
      : '요약 실패';
    showToast(isNetwork ? '서버를 먼저 실행해 주세요.' : (err.message || '요약 실패'));
  } finally {
    summarizeBtn.disabled = false;
  }
}

if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = () => pickKoreanVoice();
}

// Events
$('swapBtn').addEventListener('click', swapLanguages);
$('clearBtn').addEventListener('click', () => {
  sourceText.value = '';
  currentResult = '';
  setLoadedFile('');
  resultArea.className = 'result-area';
  resultArea.innerHTML = '<p class="placeholder">번역 결과가 여기에 표시됩니다.</p>';
  copyBtn.disabled = true;
  apiNote.textContent = '';
  updateCharCount();
});
$('translateBtn').addEventListener('click', doTranslate);
$('copyBtn').addEventListener('click', copyResult);
$('openAllBtn').addEventListener('click', openAllServices);
$('clearHistoryBtn').addEventListener('click', clearHistory);
summarizeBtn.addEventListener('click', summarizeAndSpeak);
stopTtsBtn.addEventListener('click', stopTts);

document.querySelectorAll('.service-card').forEach((card) => {
  card.addEventListener('click', () => openService(card.dataset.service));
});

sourceText.addEventListener('input', updateCharCount);
sourceText.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === 'Enter') doTranslate();
});

async function initServerStatus() {
  const banner = $('serverBanner');
  if (!banner) return;

  const ok = await checkServer();
  if (!ok) {
    banner.hidden = false;
    if (window.location.protocol !== 'file:') {
      banner.innerHTML = '<strong>번역 서버에 연결할 수 없습니다.</strong><p><code>run_web.bat</code>을 실행한 뒤 이 페이지를 새로고침하세요.</p>';
    }
  } else {
    banner.hidden = true;
  }
}

initDragAndDrop();
initServerStatus();
updateCharCount();
renderHistory();
