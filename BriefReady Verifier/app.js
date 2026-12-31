/* ============================================================
   BriefReady Verifier â€” Application Logic
   Modules: State Â· Masker Â· Analyzer Â· Verifier Â· Renderer Â· Storage
   ============================================================ */

(() => {
  'use strict';

  // ============================================================
  // 1. STATE
  // ============================================================
  const state = {
    rawText: '',
    maskedText: '',
    maskedItems: [], // { placeholder, original, type }
    analysis: null,  // { confirmed, unclear, missing, brief, checklist, questions }
    currentTab: 'brief',
    currentTone: 'friendly',
  };

  // ============================================================
  // 2. SAMPLE DATA
  // ============================================================
  const SAMPLE_MESSAGE = `Hi, I need a modern website ASAP. Something simple but professional.
Budget is around 5 juta. Contact me at rina@client.com or 0812-3456-7890.
Deadline next week maybe. Need about 5 pages including home and contact.
Please make it look clean. Thanks!`;

  // ============================================================
  // 3. DICTIONARIES
  // ============================================================
  const VAGUE_WORDS = [
    'modern', 'simple', 'professional', 'clean', 'elegant', 'sleek',
    'asap', 'soon', 'quickly', 'fast', 'urgent', 'immediately',
    'nice', 'good', 'great', 'cool', 'awesome', 'beautiful',
    'maybe', 'probably', 'around', 'approximately', 'roughly',
    'some', 'few', 'many', 'various', 'etc',
  ];

  const REQUIRED_FIELDS = [
    { key: 'deadline',   label: 'Exact deadline',   patterns: [/deadline/i, /due date/i, /by\s+\w+/i] },
    { key: 'pages',      label: 'Number of pages',  patterns: [/\d+\s*pages?/i, /page count/i] },
    { key: 'features',   label: 'Required features',patterns: [/features?/i, /functionality/i, /should do/i] },
    { key: 'content',    label: 'Who provides text & images', patterns: [/provide/i, /supply/i, /content/i, /images?/i] },
    { key: 'revision',   label: 'Revision limit',   patterns: [/revision/i, /revisi/i] },
    { key: 'style_ref',  label: 'Style references', patterns: [/reference/i, /inspiration/i, /example/i, /like\s+\w+/i] },
  ];

  // ============================================================
  // 4. MASKER MODULE â€” Privacy protection (client-side)
  // ============================================================
  const Masker = {
    patterns: [
      { type: 'email', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, prefix: 'EMAIL' },
      { type: 'phone', regex: /(\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}/g, prefix: 'PHONE' },
      { type: 'link',  regex: /https?:\/\/[^\s]+|www\.[^\s]+/g, prefix: 'LINK' },
    ],

    mask(text) {
      const items = [];
      let result = text;
      const counters = { EMAIL: 0, PHONE: 0, LINK: 0 };

      this.patterns.forEach(({ type, regex, prefix }) => {
        const matches = [...text.matchAll(regex)];
        matches.forEach(match => {
          const original = match[0];
          // Skip very short phone-like matches that are actually numbers in context
          if (type === 'phone' && original.replace(/\D/g, '').length < 7) return;
          counters[prefix]++;
          const placeholder = `[${prefix}_${counters[prefix]}]`;
          items.push({ placeholder, original, type });
          result = result.replace(original, placeholder);
        });
      });

      return { maskedText: result, items };
    },

    restore(text, items) {
      let result = text;
      items.forEach(({ placeholder, original }) => {
        result = result.replaceAll(placeholder, original);
      });
      return result;
    }
  };

  // ============================================================
  // 5. ANALYZER MODULE â€” Rule-based extraction
  // ============================================================
  const Analyzer = {
    analyze(text, maskedItems) {
      const lower = text.toLowerCase();
      const confirmed = [];
      const unclear = [];
      const missing = [];

      // --- Detect vague words ---
      VAGUE_WORDS.forEach(word => {
        const regex = new RegExp(`\\b${word}\\b`, 'gi');
        let match;
        while ((match = regex.exec(text)) !== null) {
          unclear.push({
            word: match[0],
            position: match.index,
            length: match[0].length,
            reason: this._getVagueReason(word),
          });
        }
      });

      // --- Detect confirmed facts ---
      // Budget
      const budgetMatch = text.match(/(?:budget|harga|biaya|rate)[^\d]*(\d[\d.,]*)\s*(juta|ribu|jt|rb|million|k|USD|\$|IDR|Rp)?/i);
      if (budgetMatch) {
        confirmed.push({
          label: 'Budget',
          value: budgetMatch[0].trim(),
          quote: budgetMatch[0],
          position: text.indexOf(budgetMatch[0]),
        });
      }

      // Page count
      const pagesMatch = text.match(/(\d+)\s*(pages?|halaman)/i);
      if (pagesMatch) {
        confirmed.push({
          label: 'Number of pages',
          value: pagesMatch[0],
          quote: pagesMatch[0],
          position: text.indexOf(pagesMatch[0]),
        });
      }

      // Specific page names
      const pageNamesMatch = text.match(/including\s+([^.]+)/i);
      if (pageNamesMatch) {
        confirmed.push({
          label: 'Specific pages mentioned',
          value: pageNamesMatch[1].trim(),
          quote: pageNamesMatch[0],
          position: text.indexOf(pageNamesMatch[0]),
        });
      }

      // --- Detect missing fields ---
      REQUIRED_FIELDS.forEach(field => {
        const found = field.patterns.some(p => p.test(text));
        if (!found) {
          missing.push({ label: field.label, key: field.key });
        }
      });

      // --- Build brief ---
      const brief = this._buildBrief(confirmed, missing);

      // --- Build checklist ---
      const checklist = this._buildChecklist(confirmed, unclear, missing);

      // --- Build questions ---
      const questions = this._buildQuestions(unclear, missing);

      return { confirmed, unclear, missing, brief, checklist, questions };
    },

    _getVagueReason(word) {
      const reasons = {
        'modern': 'No specific style reference provided',
        'simple': 'Could mean few features, minimal design, or easy to use',
        'professional': 'Subjective â€” needs visual reference',
        'clean': 'Aesthetic term â€” show examples to align',
        'asap': 'No specific date mentioned',
        'soon': 'No specific date mentioned',
        'quickly': 'No specific timeline',
        'maybe': 'Indicates uncertainty â€” needs confirmation',
        'around': 'Approximate â€” needs exact number',
        'approximately': 'Approximate â€” needs exact number',
      };
      return reasons[word.toLowerCase()] || 'Ambiguous â€” needs clarification';
    },

    _buildBrief(confirmed, missing) {
      const lines = [];
      lines.push({ label: 'Project Type', value: 'Website development', status: 'confirmed' });

      confirmed.forEach(c => {
        lines.push({ label: c.label, value: c.value, quote: c.quote, status: 'confirmed' });
      });

      missing.forEach(m => {
        lines.push({ label: m.label, value: 'To be confirmed', status: 'missing' });
      });

      return lines;
    },

    _buildChecklist(confirmed, unclear, missing) {
      const items = [];

      confirmed.forEach(c => {
        items.push({
          text: `${c.label}: ${c.value}`,
          quote: c.quote,
          status: 'confirmed',
          checked: false,
        });
      });

      missing.forEach(m => {
        items.push({
          text: m.label,
          quote: null,
          status: 'missing',
          checked: false,
        });
      });

      // Add unclear items as separate entries
      const uniqueUnclear = [...new Map(unclear.map(u => [u.word.toLowerCase(), u])).values()];
      uniqueUnclear.slice(0, 3).forEach(u => {
        items.push({
          text: `Clarify meaning of "${u.word}"`,
          quote: u.word,
          status: 'unclear',
          checked: false,
        });
      });

      return items;
    },

    _buildQuestions(unclear, missing) {
      const questions = [];

      // High priority: missing critical items
      missing.forEach(m => {
        if (['deadline', 'features', 'pages'].includes(m.key)) {
          questions.push({
            text: this._draftQuestion(m.label, 'high'),
            priority: 'high',
            topic: m.label,
          });
        }
      });

      // Medium priority: unclear terms
      const uniqueUnclear = [...new Map(unclear.map(u => [u.word.toLowerCase(), u])).values()];
      uniqueUnclear.slice(0, 2).forEach(u => {
        questions.push({
          text: this._draftQuestion(`"${u.word}" â€” ${u.reason}`, 'medium'),
          priority: 'medium',
          topic: u.word,
        });
      });

      // Low priority: other missing
      missing.forEach(m => {
        if (!['deadline', 'features', 'pages'].includes(m.key)) {
          questions.push({
            text: this._draftQuestion(m.label, 'low'),
            priority: 'low',
            topic: m.label,
          });
        }
      });

      return questions;
    },

    _draftQuestion(topic, priority) {
      const tones = {
        friendly: {
          high:   `Hey! Could you help me understand more about ${topic}? Want to make sure I get this right for you ðŸ˜Š`,
          medium: `Quick question â€” when you mention ${topic}, could you share a bit more detail?`,
          low:    `Also, whenever you have a moment, it'd help to know about ${topic}.`,
        },
        professional: {
          high:   `Could you please confirm the details regarding ${topic}? This is essential for accurate planning.`,
          medium: `To ensure alignment, could you clarify what you mean by ${topic}?`,
          low:    `Additionally, it would be helpful to have more information on ${topic}.`,
        },
        firm: {
          high:   `I need confirmation on ${topic} before proceeding. This is a blocker.`,
          medium: `Please clarify ${topic} â€” the current wording is ambiguous.`,
          low:    `Still need input on ${topic} to move forward.`,
        },
      };
      return tones[state.currentTone]?.[priority] || tones.professional[priority];
    }
  };

  // ============================================================
  // 6. VERIFIER MODULE â€” Quote validation
  // ============================================================
  const Verifier = {
    verify(quote, originalText) {
      if (!quote) return { valid: false, reason: 'no-quote' };
      // Normalize for matching: lowercase, collapse whitespace
      const normalize = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
      const normQuote = normalize(quote);
      const normText = normalize(originalText);
      const found = normText.includes(normQuote);
      return { valid: found, reason: found ? 'verified' : 'not-found' };
    }
  };

  // ============================================================
  // 7. RENDERER MODULE
  // ============================================================
  const Renderer = {
    renderOriginalText(text, analysis, maskedItems) {
      const container = document.getElementById('original-text');

      // Build segments with positions
      const segments = [];

      // Add masked items as segments
      maskedItems.forEach(item => {
        const idx = text.indexOf(item.placeholder);
        if (idx !== -1) {
          segments.push({ start: idx, end: idx + item.placeholder.length, type: 'masked', data: item });
        }
      });

      // Add confirmed highlights
      analysis.confirmed.forEach(c => {
        if (c.position !== undefined) {
          segments.push({ start: c.position, end: c.position + c.quote.length, type: 'confirmed', data: c });
        }
      });

      // Add unclear highlights
      analysis.unclear.forEach(u => {
        segments.push({ start: u.position, end: u.position + u.length, type: 'unclear', data: u });
      });

      // Sort by position
      segments.sort((a, b) => a.start - b.start);

      // Build HTML
      let html = '';
      let cursor = 0;

      segments.forEach(seg => {
        if (seg.start > cursor) {
          html += this._escapeHtml(text.slice(cursor, seg.start));
        }
        const content = seg.type === 'masked'
          ? this._escapeHtml(seg.data.placeholder)
          : this._escapeHtml(text.slice(seg.start, seg.end));

        const tooltip = seg.type === 'unclear'
          ? `title="${this._escapeHtml(seg.data.reason)}"`
          : seg.type === 'masked'
          ? `title="Masked: ${this._escapeHtml(seg.data.original)}"`
          : '';

        html += `<span class="hl-${seg.type}" ${tooltip}>${content}</span>`;
        cursor = seg.end;
      });

      if (cursor < text.length) {
        html += this._escapeHtml(text.slice(cursor));
      }

      container.innerHTML = html;
    },

    renderBrief(briefLines) {
      const container = document.getElementById('brief-editor');
      const html = briefLines.map(line => {
        const statusClass = line.status === 'missing' ? 'to-confirm' : '';
        const valueHtml = line.status === 'missing'
          ? `<span class="to-confirm">âš  To be confirmed</span>`
          : `<span class="brief-value">${this._escapeHtml(line.value)}</span>`;
        const quoteTip = line.quote ? ` â€” "${this._escapeHtml(line.quote)}"` : '';
        return `<div class="brief-line"><span class="brief-label">${this._escapeHtml(line.label)}:</span> ${valueHtml}${quoteTip ? `<span style="color:var(--neutral-400);font-size:11px;font-style:italic">${quoteTip}</span>` : ''}</div>`;
      }).join('');
      container.innerHTML = html;
    },

    renderChecklist(items) {
      const container = document.getElementById('checklist');
      const html = items.map((item, idx) => {
        const chipClass = `chip-${item.status}`;
        const statusLabel = item.status.charAt(0).toUpperCase() + item.status.slice(1);
        const verifyIcon = item.quote
          ? (Verifier.verify(item.quote, state.rawText).valid
              ? `<span class="verify-icon verify-ok" title="Quote verified">âœ“</span>`
              : `<span class="verify-icon verify-warn" title="Quote not found in original">âš </span>`)
          : '';
        const quoteHtml = item.quote
          ? `<p class="checklist-quote">"${this._escapeHtml(item.quote)}" ${verifyIcon}</p>`
          : '';
        return `
          <li class="checklist-item" data-idx="${idx}">
            <input type="checkbox" id="chk-${idx}" ${item.checked ? 'checked' : ''} />
            <div class="checklist-content">
              <p class="checklist-text">${this._escapeHtml(item.text)} <span class="chip ${chipClass}">${statusLabel}</span></p>
              ${quoteHtml}
            </div>
          </li>
        `;
      }).join('');
      container.innerHTML = html;

      // Attach checkbox listeners
      container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', e => {
          const idx = parseInt(e.target.closest('.checklist-item').dataset.idx);
          state.analysis.checklist[idx].checked = e.target.checked;
          e.target.closest('.checklist-item').classList.toggle('checked', e.target.checked);
        });
      });
    },

    renderQuestions(questions) {
      const container = document.getElementById('questions-list');
      const html = questions.map(q => {
        const priorityLabel = q.priority.charAt(0).toUpperCase() + q.priority.slice(1);
        return `
          <li class="question-item">
            <p class="question-text">${this._escapeHtml(q.text)}</p>
            <span class="question-priority ${q.priority}">${priorityLabel}</span>
          </li>
        `;
      }).join('');
      container.innerHTML = html || '<p style="color:var(--neutral-500);font-size:13px">No questions needed â€” brief looks complete!</p>';
    },

    renderPrivacyBadge(items) {
      const badge = document.getElementById('privacy-badge');
      const text = document.getElementById('privacy-badge-text');
      if (items.length === 0) {
        badge.hidden = true;
      } else {
        badge.hidden = false;
        text.textContent = `${items.length} private item${items.length > 1 ? 's' : ''} masked`;
      }
    },

    renderMaskedModal(items) {
      const body = document.getElementById('modal-body');
      if (items.length === 0) {
        body.innerHTML = '<p style="color:var(--neutral-500)">No private items detected.</p>';
        return;
      }
      const html = `<ul class="masked-list">${items.map(item => `
        <li>
          <span class="masked-placeholder">${this._escapeHtml(item.placeholder)}</span>
          <span class="masked-original">${this._escapeHtml(item.original)}</span>
        </li>
      `).join('')}</ul>`;
      body.innerHTML = html;
    },

    _escapeHtml(str) {
      const div = document.createElement('div');
      div.textContent = str;
      return div.innerHTML;
    }
  };

  // ============================================================
  // 8. STORAGE MODULE
  // ============================================================
  const Storage = {
    KEY: 'briefready_draft_v1',
    save() {
      try {
        localStorage.setItem(this.KEY, JSON.stringify({
          rawText: state.rawText,
          timestamp: Date.now(),
        }));
      } catch (e) { console.warn('Storage save failed', e); }
    },
    load() {
      try {
        const data = JSON.parse(localStorage.getItem(this.KEY));
        return data?.rawText || '';
      } catch (e) { return ''; }
    },
    clear() {
      localStorage.removeItem(this.KEY);
    }
  };

  // ============================================================
  // 9. MAIN CONTROLLER
  // ============================================================
  const App = {
    init() {
      this._bindEvents();
      this._loadDraft();
    },

    _bindEvents() {
      const input = document.getElementById('client-input');
      const btnAnalyze = document.getElementById('btn-analyze');
      const btnSample = document.getElementById('btn-sample');
      const btnEmptySample = document.getElementById('btn-empty-sample');
      const btnClear = document.getElementById('btn-clear');
      const btnCopyAll = document.getElementById('btn-copy-all');
      const btnCopyBrief = document.getElementById('btn-copy-brief');
      const btnCopyChecklist = document.getElementById('btn-copy-checklist');
      const btnCopyQuestions = document.getElementById('btn-copy-questions');
      const btnPreviewMasked = document.getElementById('btn-preview-masked');
      const btnModalClose = document.getElementById('btn-modal-close');
      const btnModalDone = document.getElementById('btn-modal-done');

      // Auto-save on input
      let saveTimer;
      input.addEventListener('input', () => {
        state.rawText = input.value;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => Storage.save(), 500);
      });

      btnAnalyze.addEventListener('click', () => this._runAnalysis());
      btnSample.addEventListener('click', () => this._loadSample());
      btnEmptySample.addEventListener('click', () => this._loadSample());
      btnClear.addEventListener('click', () => this._clearAll());
      btnCopyAll.addEventListener('click', () => this._copyAll());
      btnCopyBrief.addEventListener('click', () => this._copyBrief());
      btnCopyChecklist.addEventListener('click', () => this._copyChecklist());
      btnCopyQuestions.addEventListener('click', () => this._copyQuestions());
      btnPreviewMasked.addEventListener('click', () => this._showMaskedModal());
      btnModalClose.addEventListener('click', () => this._hideMaskedModal());
      btnModalDone.addEventListener('click', () => this._hideMaskedModal());

      // Tabs
      document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => this._switchTab(tab.dataset.tab));
      });

      // Tone selector
      document.querySelectorAll('.tone-btn').forEach(btn => {
        btn.addEventListener('click', () => this._switchTone(btn.dataset.tone));
      });

      // Modal backdrop click
      document.getElementById('modal-backdrop').addEventListener('click', e => {
        if (e.target.id === 'modal-backdrop') this._hideMaskedModal();
      });

      // ESC to close modal
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') this._hideMaskedModal();
      });
    },

    _loadDraft() {
      const saved = Storage.load();
      if (saved) {
        document.getElementById('client-input').value = saved;
        state.rawText = saved;
      }
    },

    _loadSample() {
      const input = document.getElementById('client-input');
      input.value = SAMPLE_MESSAGE;
      state.rawText = SAMPLE_MESSAGE;
      Storage.save();
      this._runAnalysis();
    },

    _clearAll() {
      if (!confirm('Clear draft and start over?')) return;
      document.getElementById('client-input').value = '';
      state.rawText = '';
      state.analysis = null;
      state.maskedItems = [];
      Storage.clear();
      document.getElementById('main-grid').hidden = true;
      document.getElementById('empty-state').hidden = false;
      document.getElementById('privacy-badge').hidden = true;
      document.getElementById('btn-copy-all').disabled = true;
    },

    _runAnalysis() {
      const rawText = document.getElementById('client-input').value.trim();
      if (!rawText) {
        this._toast('Please paste a client message first');
        return;
      }

      state.rawText = rawText;

      // Step 1: Mask private data
      const { maskedText, items } = Masker.mask(rawText);
      state.maskedText = maskedText;
      state.maskedItems = items;

      // Step 2: Analyze (using original text for better quote matching, but masked for privacy awareness)
      state.analysis = Analyzer.analyze(rawText, items);

      // Step 3: Render
      Renderer.renderOriginalText(rawText, state.analysis, items);
      Renderer.renderBrief(state.analysis.brief);
      Renderer.renderChecklist(state.analysis.checklist);
      Renderer.renderQuestions(state.analysis.questions);
      Renderer.renderPrivacyBadge(items);

      // Step 4: Show main grid
      document.getElementById('main-grid').hidden = false;
      document.getElementById('empty-state').hidden = true;
      document.getElementById('btn-copy-all').disabled = false;

      this._toast('Analysis complete');
    },

    _switchTab(tabName) {
      state.currentTab = tabName;
      document.querySelectorAll('.tab').forEach(t => {
        const isActive = t.dataset.tab === tabName;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-selected', isActive);
      });
      document.querySelectorAll('.tab-panel').forEach(p => {
        const isActive = p.id === `tab-${tabName}`;
        p.classList.toggle('active', isActive);
        p.hidden = !isActive;
      });
    },

    _switchTone(tone) {
      state.currentTone = tone;
      document.querySelectorAll('.tone-btn').forEach(b => {
        const isActive = b.dataset.tone === tone;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-checked', isActive);
      });
      // Re-render questions with new tone
      if (state.analysis) {
        // Regenerate questions with new tone
        const questions = Analyzer.analyze(state.rawText, state.maskedItems).questions;
        state.analysis.questions = questions;
        Renderer.renderQuestions(questions);
      }
    },

    _showMaskedModal() {
      Renderer.renderMaskedModal(state.maskedItems);
      document.getElementById('modal-backdrop').hidden = false;
    },

    _hideMaskedModal() {
      document.getElementById('modal-backdrop').hidden = true;
    },

    async _copyToClipboard(text, successMsg = 'Copied!') {
      try {
        await navigator.clipboard.writeText(text);
        this._toast(successMsg);
      } catch (e) {
        // Fallback
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          this._toast(successMsg);
        } catch (err) {
          this._toast('Copy failed â€” please copy manually');
        }
        document.body.removeChild(ta);
      }
    },

    _copyBrief() {
      if (!state.analysis) return;
      const text = state.analysis.brief.map(l => `${l.label}: ${l.value}`).join('\n');
      this._copyToClipboard(text, 'Brief copied!');
    },

    _copyChecklist() {
      if (!state.analysis) return;
      const text = state.analysis.checklist.map(item => {
        const mark = item.checked ? 'âœ“' : 'â—‹';
        const status = `[${item.status.toUpperCase()}]`;
        return `${mark} ${status} ${item.text}`;
      }).join('\n');
      this._copyToClipboard(text, 'Checklist copied!');
    },

    _copyQuestions() {
      if (!state.analysis) return;
      const text = state.analysis.questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n\n');
      this._copyToClipboard(text, 'Questions copied!');
    },

    _copyAll() {
      if (!state.analysis) return;
      const brief = '=== BRIEF ===\n' + state.analysis.brief.map(l => `${l.label}: ${l.value}`).join('\n');
      const checklist = '\n\n=== CHECKLIST ===\n' + state.analysis.checklist.map(item => {
        const mark = item.checked ? 'âœ“' : 'â—‹';
        return `${mark} [${item.status.toUpperCase()}] ${item.text}`;
      }).join('\n');
      const questions = '\n\n=== QUESTIONS ===\n' + state.analysis.questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n\n');
      this._copyToClipboard(brief + checklist + questions, 'All copied!');
    },

    _toast(message) {
      const toast = document.getElementById('toast');
      document.getElementById('toast-message').textContent = message;
      toast.hidden = false;
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { toast.hidden = true; }, 2500);
    }
  };

  // ============================================================
  // 10. BOOT
  // ============================================================
  document.addEventListener('DOMContentLoaded', () => App.init());
})();