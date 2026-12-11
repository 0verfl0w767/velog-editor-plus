/**
 * Velog Editor Plus (벨로그 에디터 플러스) - Content Script
 * Pure SVG icons, vertically aligned to velog-client's 3rem x 3rem ToolbarItem.
 */
(function () {
  if (window.__VEB_CONTENT_INITIALIZED__) return;
  window.__VEB_CONTENT_INITIALIZED__ = true;

  // Pure SVG Icon Library (Material Design 24x24)
  const SVG_ICONS = {
    eye: '<svg viewBox="0 0 24 24"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/></svg>',
    codeTag: '<svg viewBox="0 0 24 24"><path d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/></svg>',
    image: '<svg viewBox="0 0 24 24"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 16H5V5h14v14ZM8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM6 17h12l-4-5-2.5 3-1.5-2-4 4Z"/></svg>',
    table: '<svg viewBox="0 0 24 24"><path d="M20 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h15c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 2v3H5V5h15zm-5 14h-5v-9h5v9zM5 10h3v9H5v-9zm12 9v-9h3v9h-3z"/></svg>',
    addBox: '<svg viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z"/></svg>',
    enter: '<svg viewBox="0 0 24 24"><path d="M19 7v4H5.83l3.58-3.59L8 6l-6 6 6 6 1.41-1.41L5.83 13H21V7h-2z"/></svg>',
    checkBox: '<svg viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>',
    keyboard: '<svg viewBox="0 0 24 24"><path d="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z"/></svg>',
    divider: '<svg viewBox="0 0 24 24"><path d="M4 11h16v2H4z"/></svg>',
    bold: '<svg viewBox="0 0 24 24"><path d="M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z"/></svg>',
    italic: '<svg viewBox="0 0 24 24"><path d="M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z"/></svg>',
    underline: '<svg viewBox="0 0 24 24"><path d="M12 17c3.31 0 6-2.69 6-6V3h-2.5v8c0 1.93-1.57 3.5-3.5 3.5S8.5 12.93 8.5 11V3H6v8c0 3.31 2.69 6 6 6zm-7 2v2h14v-2H5z"/></svg>',
    strike: '<svg viewBox="0 0 24 24"><path d="M10 19h4v-3h-4v3zM5 4v3h5v3h4V7h5V4H5zM3 14h18v-2H3v2z"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>',
  };

  // Default User Settings
  const settings = {
    cleanMode: true,
    floatingToolbar: true,
    statusBar: true,
    lastTextColor: '#fa5252',
    lastBgColor: '#fff3bf',
    lastBgFgColor: '#212529',
    lastUnderlineStyle: 'solid-current',
    lastUnderlineColor: '#12b886',
  };

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(
      [
        'cleanMode',
        'floatingToolbar',
        'statusBar',
        'lastTextColor',
        'lastBgColor',
        'lastBgFgColor',
        'lastUnderlineStyle',
        'lastUnderlineColor',
      ],
      (res) => {
        if (typeof res.cleanMode === 'boolean') settings.cleanMode = res.cleanMode;
        if (typeof res.floatingToolbar === 'boolean') settings.floatingToolbar = res.floatingToolbar;
        if (typeof res.statusBar === 'boolean') settings.statusBar = res.statusBar;
        if (res.lastTextColor) settings.lastTextColor = sanitizeColorValue(res.lastTextColor, '#fa5252');
        if (res.lastBgColor) settings.lastBgColor = sanitizeColorValue(res.lastBgColor, '#fff3bf');
        if (typeof res.lastBgFgColor === 'string') settings.lastBgFgColor = res.lastBgFgColor;
        if (res.lastUnderlineStyle) settings.lastUnderlineStyle = res.lastUnderlineStyle;
        if (res.lastUnderlineColor) {
          settings.lastUnderlineColor = sanitizeColorValue(res.lastUnderlineColor, '#12b886');
        }
        updateStatusBarVisibility();
        sendBridgeCommand('setCleanMode', { enabled: settings.cleanMode });
        updateCleanModeButtonUI();
        syncToolbarColorBars();
      }
    );

    chrome.storage.onChanged.addListener((changes) => {
      if (changes.cleanMode) {
        settings.cleanMode = changes.cleanMode.newValue;
        sendBridgeCommand('setCleanMode', { enabled: settings.cleanMode });
        updateCleanModeButtonUI();
      }
      if (changes.floatingToolbar) {
        settings.floatingToolbar = changes.floatingToolbar.newValue;
        if (!settings.floatingToolbar) hideFloatingBar();
      }
      if (changes.statusBar) {
        settings.statusBar = changes.statusBar.newValue;
        updateStatusBarVisibility();
      }
    });
  }

  function saveSetting(key, value) {
    settings[key] = value;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [key]: value });
    }
  }

  /**
   * Validate and normalize user-entered CSS color values (`#hex`, bare hex, `rgb(...)`, named colors)
   * Prevents broken HTML attributes or invalid CSS injection.
   */
  function sanitizeColorValue(raw, fallback) {
    if (!raw || typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    if (/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(trimmed)) {
      return '#' + trimmed.toLowerCase();
    }
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
    if (/^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(trimmed)) {
      return trimmed;
    }
    if (/^[a-zA-Z]{3,20}$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
    return fallback;
  }

  function toPickerHex(colorStr, fallbackHex) {
    if (/^#[0-9a-fA-F]{6}$/.test(colorStr)) return colorStr;
    if (/^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.test(colorStr)) {
      const m = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(colorStr);
      return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase();
    }
    return fallbackHex;
  }

  // Curated Palettes (Single row of 6 presets each)
  const TEXT_COLORS = [
    { name: '레드', hex: '#fa5252' },
    { name: '오렌지', hex: '#fd7e14' },
    { name: '벨로그 민트', hex: '#12b886' },
    { name: '블루', hex: '#228be6' },
    { name: '퍼플', hex: '#7950f2' },
    { name: '그레이', hex: '#868e96' },
  ];

  const HIGHLIGHT_COLORS = [
    { name: '노란 형광펜', bg: '#fff3bf', fg: '#212529' },
    { name: '민트 형광펜', bg: '#c3fae8', fg: '#087f5b' },
    { name: '핑크 형광펜', bg: '#ffdeeb', fg: '#a61e4d' },
    { name: '블루 형광펜', bg: '#d0ebff', fg: '#1864ab' },
    { name: '퍼플 형광펜', bg: '#e5dbff', fg: '#5f3dc4' },
    { name: '그레이 블록', bg: '#f1f3f5', fg: '#495057' },
  ];

  const UNDERLINE_PRESETS = {
    'solid-current': {
      label: '기본 실선',
      color: 'currentColor',
      prefix: '<span style="border-width: 0 0 2px 0; border-style: solid;">',
      suffix: '</span>',
      swatchStyle: 'border-bottom: 2.5px solid currentColor;',
    },
    'solid-mint': {
      label: '민트 실선',
      color: '#12b886',
      prefix: '<span style="border-width: 0 0 2.5px 0; border-style: solid; border-color: #12b886;">',
      suffix: '</span>',
      swatchStyle: 'border-bottom: 2.5px solid #12b886;',
    },
    'solid-red': {
      label: '레드 실선',
      color: '#fa5252',
      prefix: '<span style="border-width: 0 0 2.5px 0; border-style: solid; border-color: #fa5252;">',
      suffix: '</span>',
      swatchStyle: 'border-bottom: 2.5px solid #fa5252;',
    },
    'thick-yellow': {
      label: '노란 형광 밑줄',
      color: '#ffd43b',
      prefix: '<span style="border-width: 0 0 5px 0; border-style: solid; border-color: #ffd43b;">',
      suffix: '</span>',
      swatchStyle: 'border-bottom: 5px solid #ffd43b;',
    },
    'dashed-blue': {
      label: '블루 점선',
      color: '#228be6',
      prefix: '<span style="border-width: 0 0 2px 0; border-style: dashed; border-color: #228be6;">',
      suffix: '</span>',
      swatchStyle: 'border-bottom: 2.5px dashed #228be6;',
    },
    'double-line': {
      label: '이중선',
      color: 'currentColor',
      prefix: '<span style="border-width: 0 0 4px 0; border-style: double;">',
      suffix: '</span>',
      swatchStyle: 'border-bottom: 4px double currentColor;',
    },
  };

  let latestEditorState = {
    ready: false,
    hasSelection: false,
    selection: '',
    stats: {
      charCount: 0,
      charNoSpace: 0,
    },
  };

  let activePopover = null;
  let floatingBarEl = null;
  let statusBarEl = null;

  function injectPageBridge() {
    if (document.getElementById('veb-page-bridge-script')) return;
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
      const script = document.createElement('script');
      script.id = 'veb-page-bridge-script';
      script.src = chrome.runtime.getURL('src/page-bridge.js');
      script.addEventListener('load', () => {
        sendBridgeCommand('setCleanMode', { enabled: settings.cleanMode });
        sendBridgeCommand('getState', { includeStats: true });
      });
      (document.head || document.documentElement).appendChild(script);
    }
  }

  function sendBridgeCommand(action, params = {}) {
    document.documentElement.dataset.vebResult = '';
    window.dispatchEvent(
      new CustomEvent('veb:command', {
        detail: JSON.stringify({ action, params }),
      })
    );
    const raw = document.documentElement.dataset.vebResult;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ready) {
          latestEditorState = {
            ...latestEditorState,
            ...parsed,
            stats: parsed.stats || latestEditorState.stats,
          };
          refreshStatusUI();
        }
        return parsed;
      } catch (e) {}
    }
    return { ok: false };
  }

  let toastTimer = null;
  function showToast(message) {
    let existing = document.getElementById('veb-toast');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'veb-toast';
      existing.className = 'veb-toast';
      document.body.appendChild(existing);
    }
    existing.innerHTML = SVG_ICONS.checkCircle;
    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    existing.appendChild(textSpan);
    existing.style.display = 'flex';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (existing) existing.style.display = 'none';
    }, 2400);
  }

  function closePopover() {
    if (activePopover && activePopover.parentNode) {
      activePopover.dispatchEvent(new Event('veb:close'));
      activePopover.parentNode.removeChild(activePopover);
    }
    activePopover = null;
    document
      .querySelectorAll('.veb-tool-btn.veb-active')
      .forEach((btn) => btn.classList.remove('veb-active'));
  }

  function openPopover(anchorEl, buildContentFn) {
    const wasActive = anchorEl.classList.contains('veb-active');
    closePopover();
    if (wasActive) return;

    anchorEl.classList.add('veb-active');
    const pop = document.createElement('div');
    pop.className = 'veb-popover';
    buildContentFn(pop);
    document.body.appendChild(pop);
    positionPopover(anchorEl, pop);
    activePopover = pop;
  }

  function positionPopover(anchorEl, pop) {
    const rect = anchorEl.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 6;

    if (left + popRect.width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popRect.width - 12);
    }
    if (top + popRect.height > window.innerHeight - 12) {
      const above = rect.top - popRect.height - 6;
      top = above >= 12 || !pop.classList.contains('veb-image-popover')
        ? Math.max(12, above)
        : Math.max(12, window.innerHeight - popRect.height - 12);
    }

    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function getActiveUnderlineBarColor() {
    if (settings.lastUnderlineStyle === 'custom') {
      return settings.lastUnderlineColor || '#12b886';
    }
    const preset = UNDERLINE_PRESETS[settings.lastUnderlineStyle];
    return preset && preset.color ? preset.color : 'currentColor';
  }

  function syncToolbarColorBars() {
    const ulBar = document.getElementById('veb-ulcolor-bar');
    if (ulBar) ulBar.setAttribute('fill', getActiveUnderlineBarColor());
    const fgBar = document.getElementById('veb-textcolor-bar');
    if (fgBar) fgBar.setAttribute('fill', settings.lastTextColor);
    const bgBar = document.getElementById('veb-bgcolor-bar');
    if (bgBar) bgBar.setAttribute('fill', settings.lastBgColor);
  }

  function applyUnderline(presetKey) {
    const key = presetKey || settings.lastUnderlineStyle || 'solid-current';
    if (key === 'custom') {
      applyCustomUnderlineColor(settings.lastUnderlineColor || '#12b886');
      return;
    }
    const preset = UNDERLINE_PRESETS[key] || UNDERLINE_PRESETS['solid-current'];
    saveSetting('lastUnderlineStyle', key);
    if (preset.color && preset.color !== 'currentColor') {
      saveSetting('lastUnderlineColor', preset.color);
    }
    syncToolbarColorBars();
    sendBridgeCommand('wrapInline', {
      prefix: preset.prefix,
      suffix: preset.suffix,
      placeholder: '밑줄 텍스트',
      styleKind: 'underline',
    });
  }

  function applyCustomUnderlineColor(rawHex) {
    const color = sanitizeColorValue(rawHex, settings.lastUnderlineColor || '#12b886');
    saveSetting('lastUnderlineStyle', 'custom');
    saveSetting('lastUnderlineColor', color);
    syncToolbarColorBars();
    sendBridgeCommand('wrapInline', {
      prefix: `<span style="border-width: 0 0 2.5px 0; border-style: solid; border-color: ${color};">`,
      suffix: '</span>',
      placeholder: '밑줄 텍스트',
      styleKind: 'underline',
    });
  }

  function applyTextColor(rawHex) {
    const color = sanitizeColorValue(rawHex, settings.lastTextColor || '#fa5252');
    saveSetting('lastTextColor', color);
    syncToolbarColorBars();
    sendBridgeCommand('wrapInline', {
      prefix: `<span style="color: ${color};">`,
      suffix: '</span>',
      placeholder: '색상 텍스트',
      styleKind: 'color',
    });
  }

  function applyHighlight(rawBg, fg) {
    const bgColor = sanitizeColorValue(rawBg, settings.lastBgColor || '#fff3bf');
    const fgColor = typeof fg === 'string' ? fg : '';
    saveSetting('lastBgColor', bgColor);
    saveSetting('lastBgFgColor', fgColor);
    syncToolbarColorBars();
    const styleStr = fgColor
      ? `background-color: ${bgColor}; color: ${fgColor};`
      : `background-color: ${bgColor};`;
    sendBridgeCommand('wrapInline', {
      prefix: `<span style="${styleStr}">`,
      suffix: '</span>',
      placeholder: '형광펜 텍스트',
      styleKind: 'bg',
    });
  }

  function bindColorPickerRow(picker, hexInput, applyBtn, onApply) {
    picker.addEventListener('input', () => {
      hexInput.value = picker.value;
    });
    hexInput.addEventListener('input', () => {
      const normalized = sanitizeColorValue(hexInput.value, '');
      if (/^#[0-9a-f]{6}$/i.test(normalized)) {
        picker.value = normalized;
      }
    });
    hexInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyBtn.click();
      }
    });
    applyBtn.addEventListener('click', () => {
      const val = hexInput.value.trim();
      if (val) {
        onApply(val);
        closePopover();
      }
    });
  }

  // =========================================================================
  // Popover Builders (Pure SVG Icons)
  // =========================================================================

  function buildUnderlinePopover(pop) {
    const pickerVal = toPickerHex(settings.lastUnderlineColor, '#12b886');

    pop.innerHTML = `
      <div class="veb-popover-header">
        <span>밑줄</span>
        <span style="font-size:0.7rem;color:var(--veb-primary);font-weight:600;">Ctrl + U</span>
      </div>
      <div class="veb-color-grid" id="veb-ul-grid"></div>
      <div class="veb-custom-color-row">
        <input type="color" class="veb-color-picker-input" id="veb-ul-picker" value="${pickerVal}" />
        <input type="text" class="veb-text-input" id="veb-ul-hex" value="${pickerVal}" placeholder="#12b886" />
        <button type="button" class="veb-btn veb-btn-primary" id="veb-ul-apply">적용</button>
      </div>
    `;

    const gridEl = pop.querySelector('#veb-ul-grid');
    Object.entries(UNDERLINE_PRESETS).forEach(([key, preset]) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className =
        'veb-color-swatch veb-ul-swatch' +
        (settings.lastUnderlineStyle === key ? ' veb-ul-active' : '');
      sw.title = preset.label;
      sw.innerHTML = `<span class="veb-ul-letter" style="${preset.swatchStyle}">U</span>`;
      sw.addEventListener('click', () => {
        applyUnderline(key);
        closePopover();
      });
      gridEl.appendChild(sw);
    });

    bindColorPickerRow(
      pop.querySelector('#veb-ul-picker'),
      pop.querySelector('#veb-ul-hex'),
      pop.querySelector('#veb-ul-apply'),
      (val) => applyCustomUnderlineColor(val)
    );
  }

  function buildTextColorPopover(pop) {
    const pickerVal = toPickerHex(settings.lastTextColor, '#fa5252');

    pop.innerHTML = `
      <div class="veb-popover-header">
        <span>글자색</span>
        <span style="font-size:0.7rem;color:var(--veb-primary);font-weight:600;">Alt + C</span>
      </div>
      <div class="veb-color-grid" id="veb-fg-grid"></div>
      <div class="veb-custom-color-row">
        <input type="color" class="veb-color-picker-input" id="veb-fg-picker" value="${pickerVal}" />
        <input type="text" class="veb-text-input" id="veb-fg-hex" value="${pickerVal}" placeholder="#fa5252" />
        <button type="button" class="veb-btn veb-btn-primary" id="veb-fg-apply">적용</button>
      </div>
    `;

    const grid = pop.querySelector('#veb-fg-grid');
    TEXT_COLORS.forEach((c) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'veb-color-swatch';
      sw.style.background = c.hex;
      sw.style.color = '#ffffff';
      sw.title = `${c.name} (${c.hex})`;
      sw.textContent = 'A';
      sw.addEventListener('click', () => {
        applyTextColor(c.hex);
        closePopover();
      });
      grid.appendChild(sw);
    });

    bindColorPickerRow(
      pop.querySelector('#veb-fg-picker'),
      pop.querySelector('#veb-fg-hex'),
      pop.querySelector('#veb-fg-apply'),
      (val) => applyTextColor(val)
    );
  }

  function buildHighlightPopover(pop) {
    const pickerVal = toPickerHex(settings.lastBgColor, '#fff3bf');

    pop.innerHTML = `
      <div class="veb-popover-header">
        <span>형광펜</span>
        <span style="font-size:0.7rem;color:var(--veb-primary);font-weight:600;">Alt + H</span>
      </div>
      <div class="veb-color-grid" id="veb-bg-grid"></div>
      <div class="veb-custom-color-row">
        <input type="color" class="veb-color-picker-input" id="veb-bg-picker" value="${pickerVal}" />
        <input type="text" class="veb-text-input" id="veb-bg-hex" value="${pickerVal}" placeholder="#fff3bf" />
        <button type="button" class="veb-btn veb-btn-primary" id="veb-bg-apply">적용</button>
      </div>
    `;

    const grid = pop.querySelector('#veb-bg-grid');
    HIGHLIGHT_COLORS.forEach((c) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'veb-color-swatch';
      sw.style.background = c.bg;
      sw.style.color = c.fg;
      sw.title = c.name;
      sw.textContent = 'H';
      sw.addEventListener('click', () => {
        applyHighlight(c.bg, c.fg);
        closePopover();
      });
      grid.appendChild(sw);
    });

    bindColorPickerRow(
      pop.querySelector('#veb-bg-picker'),
      pop.querySelector('#veb-bg-hex'),
      pop.querySelector('#veb-bg-apply'),
      (val) => applyHighlight(val, '')
    );
  }

  function buildImagePopover(pop) {
    const image = sendBridgeCommand('getImageEdit').imageEdit;
    pop.classList.add('veb-image-popover');
    const header = document.createElement('div');
    header.className = 'veb-popover-header';
    header.textContent = '이미지 편집';
    pop.appendChild(header);

    if (!image) {
      const help = document.createElement('p');
      help.className = 'veb-image-help';
      help.textContent = '사진 한 장이 있는 줄에 커서를 두고 이미지 편집을 열어주세요.';
      pop.appendChild(help);
      return;
    }

    const form = document.createElement('form');
    form.className = 'veb-image-form';
    function addField(text, input) {
      const label = document.createElement('label');
      label.append(text, input);
      form.appendChild(label);
      return label;
    }
    function makeInput(type, value = '') {
      const input = document.createElement('input');
      input.type = type;
      input.value = value;
      if (type === 'text' || type === 'number') input.className = 'veb-text-input';
      return input;
    }
    function makeSelect(options) {
      const input = document.createElement('select');
      input.className = 'veb-text-input';
      options.forEach(([label, value]) => input.add(new Option(label, value)));
      return input;
    }

    const width = makeInput('number', image.width === '100%' ? '' : image.width);
    width.min = '1';
    width.max = '4096';
    width.placeholder = '자동';
    const fullWidth = makeInput('checkbox');
    fullWidth.checked = image.width === '100%';
    const ratio = makeSelect([
      ['원본 비율', 'original'], ['1:1 정사각형', '1:1'], ['4:3', '4:3'], ['16:9', '16:9'],
      ['1:2 세로', '1:2'], ['2:3 세로', '2:3'], ['9:16 세로', '9:16'], ['직접 입력', 'custom'],
    ]);
    const currentRatio = image.ratio || 'original';
    ratio.value = [...ratio.options].some(option => option.value === currentRatio) ? currentRatio : 'custom';
    const customRatio = makeInput('text', image.ratio || '');
    customRatio.placeholder = '예: 1:2';
    customRatio.pattern = '[1-9][0-9]{0,2}:[1-9][0-9]{0,2}';
    customRatio.required = true;
    const fit = makeSelect([['영역 가득 채우기', 'cover'], ['사진 전체 보이기', 'contain']]);
    fit.value = image.fit || 'cover';
    const alt = makeInput('text', image.alt);
    const caption = makeInput('text', image.caption);
    const file = makeInput('file');
    file.accept = 'image/*';

    addField('너비 (px)', width);
    addField('너비 채우기', fullWidth);
    addField('사진 비율', ratio);
    const customField = addField('가로:세로', customRatio);
    const fitField = addField('맞춤 방식', fit);
    addField('대체 텍스트', alt);
    addField('사진 아래 설명', caption);
    const fileField = addField('원본 파일', file);
    fileField.hidden = true;

    const preview = document.createElement('img');
    preview.className = 'veb-image-preview';
    preview.alt = '사진 편집 미리보기';
    let fileUrl = '';
    file.addEventListener('change', () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
      fileUrl = file.files.length ? URL.createObjectURL(file.files[0]) : '';
      updateForm();
    });
    pop.addEventListener('veb:close', () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    }, { once: true });

    const status = document.createElement('p');
    status.className = 'veb-image-help';
    status.setAttribute('role', 'status');
    status.hidden = true;
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'veb-btn veb-btn-primary';
    let settingsRevision = 0;
    form.append(preview, status, submit);
    pop.appendChild(form);

    function enteredRatio() {
      return ratio.value === 'custom' ? customRatio.value : ratio.value;
    }

    function needsResize() {
      const selected = enteredRatio();
      return selected !== 'original' && (selected !== image.ratio || fit.value !== image.fit || Boolean(file.files.length));
    }

    function updateForm() {
      settingsRevision++;
      width.disabled = fullWidth.checked;
      customField.hidden = customRatio.disabled = ratio.value !== 'custom';
      fitField.hidden = ratio.value === 'original';
      if (ratio.value === 'original') fileField.hidden = true;
      const fixed = enteredRatio();
      const [x, y] = fixed.split(':').map(Number);
      const aspect = fixed === 'original' ? null : x / y;
      preview.src = fileUrl || image.originalSrc || image.src;
      preview.style.width = aspect >= 0.1 && aspect <= 10 ? Math.min(288, Math.round(120 * aspect)) + 'px' : '';
      preview.style.aspectRatio = aspect >= 0.1 && aspect <= 10 ? fixed.replace(':', ' / ') : '';
      preview.style.objectFit = ratio.value !== 'original' && fit.value === 'cover' ? 'cover' : 'contain';
      submit.textContent = needsResize() ? '비율 적용 및 업로드' : '적용';
      const anchor = document.querySelector('#veb-toolbar-group [aria-label="이미지 편집"].veb-active');
      if (pop.isConnected && anchor) positionPopover(anchor, pop);
    }
    form.addEventListener('input', updateForm);
    updateForm();

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const params = {
        width: fullWidth.checked ? '100%' : (width.value ? String(width.valueAsNumber) : ''),
        alt: alt.value,
        caption: caption.value,
        original: ratio.value === 'original',
      };
      const failure = text => {
        status.textContent = text;
        status.hidden = false;
      };
      if (!needsResize()) {
        if (sendBridgeCommand('applyImageEdit', params).ok) closePopover();
        else failure('사진을 다시 선택한 뒤 시도해 주세요.');
        return;
      }

      const resize = { ...params, ratio: enteredRatio(), fit: fit.value };
      const revision = settingsRevision;
      submit.disabled = true;
      failure('사진을 준비하고 있습니다.');
      try {
        const blob = await globalThis.vebResizeImage({
          src: image.originalSrc || image.src, file: file.files[0], ratio: resize.ratio, fit: resize.fit,
        });
        if (!pop.isConnected) return;
        if (settingsRevision !== revision) {
          status.hidden = true;
          return;
        }
        if (!uploadEditedImage(blob, resize)) {
          failure('업로드 중인 사진이 있는지 확인하고 다시 시도해 주세요.');
          return;
        }
        closePopover();
        showToast('비율을 조정한 사진을 벨로그에 올리고 있습니다.');
      } catch (error) {
        fileField.hidden = !error.message.includes('원본 파일');
        failure(error.message);
        updateForm();
      } finally {
        submit.disabled = false;
      }
    });
  }

  function uploadEditedImage(blob, params) {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([blob], 'velog-image.png', { type: 'image/png' }));
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
    if (!sendBridgeCommand('prepareImageUpload', params).ok) return false;
    window.dispatchEvent(event);
    if (event.defaultPrevented) return true;
    sendBridgeCommand('cancelImageUpload');
    return false;
  }

  window.addEventListener('veb:image-upload', event => {
    const messages = {
      saved: '비율을 조정한 사진으로 바꿨습니다.',
      failed: '사진이 올라가지 않았습니다. 원본은 그대로 두었습니다.',
      changed: '업로드 중 글이 바뀌었습니다. 기존 사진과 새 사진 위치를 확인해 주세요.',
    };
    if (Object.hasOwn(messages, event.detail)) showToast(messages[event.detail]);
  });

  function buildTablePopover(pop) {
    let selRows = 3;
    let selCols = 3;
    let colAlign = 'left';

    pop.innerHTML = `
      <div class="veb-popover-header">
        <span>표 생성기</span>
        <span id="veb-tbl-label" style="color:var(--veb-primary);font-weight:700;">3 x 3</span>
      </div>
      <div class="veb-chip-group" id="veb-tbl-align">
        <button type="button" class="veb-chip veb-selected" data-align="left">왼쪽 정렬</button>
        <button type="button" class="veb-chip" data-align="center">가운데 정렬</button>
        <button type="button" class="veb-chip" data-align="right">오른쪽 정렬</button>
      </div>
      <div class="veb-table-grid" id="veb-tbl-grid"></div>
      <div class="veb-popover-sub" style="margin-bottom:0;text-align:center;">
        마우스로 칸 수를 선택해 클릭하면 표가 즉시 삽입됩니다.
      </div>
    `;

    const alignGroup = pop.querySelector('#veb-tbl-align');
    alignGroup.querySelectorAll('.veb-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        colAlign = btn.dataset.align;
        alignGroup
          .querySelectorAll('.veb-chip')
          .forEach((c) => c.classList.remove('veb-selected'));
        btn.classList.add('veb-selected');
      });
    });

    const grid = pop.querySelector('#veb-tbl-grid');
    const label = pop.querySelector('#veb-tbl-label');
    const maxR = 6;
    const maxC = 7;
    const cells = [];

    function highlightGrid(rCount, cCount) {
      label.textContent = `${cCount}열 x ${rCount}행`;
      cells.forEach((cell) => {
        const r = Number(cell.dataset.r);
        const c = Number(cell.dataset.c);
        cell.classList.toggle('veb-cell-active', r <= rCount && c <= cCount);
      });
    }

    for (let r = 1; r <= maxR; r++) {
      for (let c = 1; c <= maxC; c++) {
        const cell = document.createElement('div');
        cell.className = 'veb-table-cell';
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.addEventListener('mouseenter', () => {
          selRows = r;
          selCols = c;
          highlightGrid(r, c);
        });
        cell.addEventListener('click', () => {
          const alignRule =
            colAlign === 'center' ? ':---:' : colAlign === 'right' ? '---:' : ':---';
          const headers = Array.from({ length: c }, (_, i) => `제목 ${i + 1}`);
          const sep = Array.from({ length: c }, () => alignRule);
          const lines = [
            `| ${headers.join(' | ')} |`,
            `| ${sep.join(' | ')} |`,
          ];
          for (let rowIdx = 1; rowIdx <= r; rowIdx++) {
            const rowCells = Array.from({ length: c }, (_, i) => `내용 ${rowIdx}-${i + 1}`);
            lines.push(`| ${rowCells.join(' | ')} |`);
          }
          sendBridgeCommand('insertBlock', { text: lines.join('\n') });
          showToast(`${c}열 x ${r}행 표가 삽입되었습니다.`);
          closePopover();
        });
        cells.push(cell);
        grid.appendChild(cell);
      }
    }

    highlightGrid(selRows, selCols);
  }

  function buildSnippetsPopover(pop) {
    pop.style.minWidth = '290px';
    pop.innerHTML = `
      <div class="veb-popover-header">
        <span>보조 스니펫 & 수식</span>
      </div>

      <label class="veb-section-label">자주 쓰는 편집 보조</label>
      <div class="veb-chip-group">
        <button type="button" class="veb-chip" data-snip="br">${SVG_ICONS.enter}<span>빈 줄 여백 (&lt;br/&gt;)</span></button>
        <button type="button" class="veb-chip" data-snip="todo">${SVG_ICONS.checkBox}<span>체크리스트</span></button>
        <button type="button" class="veb-chip" data-snip="kbd">${SVG_ICONS.keyboard}<span>단축키 박스</span></button>
        <button type="button" class="veb-chip" data-snip="hr">${SVG_ICONS.divider}<span>구분선 (---)</span></button>
      </div>

      <label class="veb-section-label">코드 블록 빠른 삽입 (언어 자동 지정)</label>
      <div class="veb-chip-group" id="veb-code-langs"></div>

      <label class="veb-section-label">기술 스택 뱃지 (Shields.io)</label>
      <div class="veb-chip-group" id="veb-tech-badges"></div>

      <label class="veb-section-label">KaTeX 수학 수식 (벨로그 공식 지원)</label>
      <div class="veb-chip-group">
        <button type="button" class="veb-chip" data-snip="math-block">$$ 수식 블록 $$</button>
        <button type="button" class="veb-chip" data-snip="math-frac">분수 \\frac{a}{b}</button>
        <button type="button" class="veb-chip" data-snip="math-sum">시그마 \\sum</button>
      </div>
    `;

    pop.querySelectorAll('[data-snip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.snip;
        if (type === 'br') {
          sendBridgeCommand('insertBlock', { text: '<br/>', ensureNewLine: false });
        } else if (type === 'todo') {
          sendBridgeCommand('insertBlock', {
            text: '- [ ] 할 일 항목 1\n- [x] 완료된 항목 2',
          });
        } else if (type === 'kbd') {
          sendBridgeCommand('wrapInline', {
            prefix:
              '<span style="background-color: #f1f3f5; color: #212529; border-width: 1px 1px 2px 1px; border-style: solid; border-color: #adb5bd;"> `',
            suffix: '` </span>',
            placeholder: 'Ctrl + C',
          });
        } else if (type === 'hr') {
          sendBridgeCommand('insertBlock', { text: '---' });
        } else if (type === 'math-block') {
          sendBridgeCommand('insertBlock', {
            text: '$$\nf(x) = \\int_{-\\infty}^{\\infty} \\hat{f}(\\xi)\\,e^{2 \\pi i \\xi x} \\,d\\xi\n$$',
          });
        } else if (type === 'math-frac') {
          sendBridgeCommand('wrapInline', {
            prefix: '$\\frac{',
            suffix: '}{분모}$',
            placeholder: '분자',
          });
        } else if (type === 'math-sum') {
          sendBridgeCommand('wrapInline', {
            prefix: '$\\sum_{i=1}^{n} ',
            suffix: '$',
            placeholder: 'x_i',
          });
        }
        closePopover();
      });
    });

    const langs = ['javascript', 'typescript', 'tsx', 'python', 'java', 'bash', 'sql', 'json', 'css'];
    const langGroup = pop.querySelector('#veb-code-langs');
    langs.forEach((lang) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'veb-chip';
      chip.textContent = lang;
      chip.addEventListener('click', () => {
        sendBridgeCommand('insertBlock', {
          text: '```' + lang + '\n// 코드를 입력하세요\n```',
          cursorOffsetLine: 1,
          cursorOffsetCh: 0,
        });
        closePopover();
      });
      langGroup.appendChild(chip);
    });

    const badges = [
      { name: 'React', md: '![React](https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=React&logoColor=black)' },
      { name: 'TypeScript', md: '![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=TypeScript&logoColor=white)' },
      { name: 'Next.js', md: '![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)' },
      { name: 'JavaScript', md: '![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=JavaScript&logoColor=black)' },
      { name: 'Python', md: '![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=Python&logoColor=white)' },
      { name: 'Spring', md: '![Spring Boot](https://img.shields.io/badge/Spring_Boot-6DB33F?style=flat-square&logo=springboot&logoColor=white)' },
      { name: 'Docker', md: '![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=Docker&logoColor=white)' },
    ];
    const badgeGroup = pop.querySelector('#veb-tech-badges');
    badges.forEach((b) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'veb-chip';
      chip.textContent = b.name;
      chip.addEventListener('click', () => {
        sendBridgeCommand('insertBlock', { text: b.md, ensureNewLine: false });
        closePopover();
      });
      badgeGroup.appendChild(chip);
    });
  }

  // =========================================================================
  // Inject Toolbar Buttons & Status Bar into Velog's #toolbar
  // =========================================================================

  function createToolbarButtons(toolbarEl) {
    if (document.getElementById('veb-toolbar-group')) return;

    const sep = document.createElement('div');
    sep.className = 'veb-separator';

    const group = document.createElement('div');
    group.id = 'veb-toolbar-group';
    group.className = 'veb-toolbar-group';

    // 1. Underline Button
    const btnUnderline = document.createElement('button');
    btnUnderline.type = 'button';
    btnUnderline.className = 'veb-tool-btn';
    btnUnderline.dataset.vebTooltip = '밑줄 (Ctrl+U)';
    btnUnderline.innerHTML = `
      <svg viewBox="0 0 24 24">
        <path d="M12 17c3.31 0 6-2.69 6-6V3h-2.5v8c0 1.93-1.57 3.5-3.5 3.5S8.5 12.93 8.5 11V3H6v8c0 3.31 2.69 6 6 6z"/>
        <rect id="veb-ulcolor-bar" x="3" y="19.5" width="18" height="3" rx="1.5" fill="${getActiveUnderlineBarColor()}"/>
      </svg>
      <span class="veb-btn-caret"></span>
    `;
    btnUnderline.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnUnderline, buildUnderlinePopover);
    });
    btnUnderline.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnUnderline, buildUnderlinePopover);
    });

    // 2. Text Color Button
    const btnTextColor = document.createElement('button');
    btnTextColor.type = 'button';
    btnTextColor.className = 'veb-tool-btn';
    btnTextColor.dataset.vebTooltip = '글자색 (Alt+C)';
    btnTextColor.innerHTML = `
      <svg viewBox="0 0 24 24">
        <path d="M11 3L5.5 17h2.25l1.12-3h6.25l1.12 3h2.25L13 3h-2zm-1.38 9L12 5.67 14.38 12H9.62z"/>
        <rect id="veb-textcolor-bar" x="3" y="19.5" width="18" height="3" rx="1.5" fill="${settings.lastTextColor}"/>
      </svg>
      <span class="veb-btn-caret"></span>
    `;
    btnTextColor.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnTextColor, buildTextColorPopover);
    });
    btnTextColor.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnTextColor, buildTextColorPopover);
    });

    // 3. Highlight / Color Fill Button
    const btnHighlight = document.createElement('button');
    btnHighlight.type = 'button';
    btnHighlight.className = 'veb-tool-btn';
    btnHighlight.dataset.vebTooltip = '형광펜 & 배경색 (Alt+H)';
    btnHighlight.innerHTML = `
      <svg viewBox="0 0 24 24">
        <g transform="translate(0, 2)">
          <path d="M16.56 8.94L7.62 0 6.21 1.41l2.38 2.38-5.15 5.15c-.59.59-.59 1.54 0 2.12l5.5 5.5c.29.29.68.44 1.06.44s.77-.15 1.06-.44l5.5-5.5c.59-.58.59-1.53 0-2.12zM5.21 10L10 5.21 14.79 10H5.21zM19 11.5s-2 2.17-2 3.5c0 1.1.9 2 2 2s2-.9 2-2c0-1.33-2-3.5-2-3.5z"/>
        </g>
        <rect id="veb-bgcolor-bar" x="3" y="19.5" width="18" height="3" rx="1.5" fill="${settings.lastBgColor}"/>
      </svg>
      <span class="veb-btn-caret"></span>
    `;
    btnHighlight.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnHighlight, buildHighlightPopover);
    });
    btnHighlight.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnHighlight, buildHighlightPopover);
    });

    const btnImage = document.createElement('button');
    btnImage.type = 'button';
    btnImage.className = 'veb-tool-btn';
    btnImage.dataset.vebTooltip = '이미지 편집';
    btnImage.setAttribute('aria-label', '이미지 편집');
    btnImage.innerHTML = SVG_ICONS.image;
    btnImage.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFloatingBar();
      openPopover(btnImage, buildImagePopover);
    });

    // 4. Table Generator Button
    const btnTable = document.createElement('button');
    btnTable.type = 'button';
    btnTable.className = 'veb-tool-btn';
    btnTable.dataset.vebTooltip = '표(Table) 생성기';
    btnTable.innerHTML = SVG_ICONS.table;
    btnTable.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnTable, buildTablePopover);
    });

    // 5. Snippets / Badges / Math / Linebreak Button
    const btnSnippets = document.createElement('button');
    btnSnippets.type = 'button';
    btnSnippets.className = 'veb-tool-btn';
    btnSnippets.dataset.vebTooltip = '빈 줄(<br/>)·체크리스트·뱃지·수식';
    btnSnippets.innerHTML = SVG_ICONS.addBox;
    btnSnippets.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPopover(btnSnippets, buildSnippetsPopover);
    });

    // 6. HTML Tag Show/Hide Toggle Button
    const sepToggle = document.createElement('div');
    sepToggle.className = 'veb-separator';

    const btnTagToggle = document.createElement('button');
    btnTagToggle.type = 'button';
    btnTagToggle.id = 'veb-btn-tag-toggle';
    btnTagToggle.className = 'veb-tool-btn veb-toggle-icon-btn';
    btnTagToggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleCleanMode();
    });

    group.appendChild(btnUnderline);
    group.appendChild(btnTextColor);
    group.appendChild(btnHighlight);
    group.appendChild(btnImage);
    group.appendChild(btnTable);
    group.appendChild(btnSnippets);
    group.appendChild(sepToggle);
    group.appendChild(btnTagToggle);

    // Status bar inside #toolbar at the bottom (width: 100%)
    statusBarEl = document.createElement('div');
    statusBarEl.id = 'veb-status-bar';
    statusBarEl.className = 'veb-status-bar';
    statusBarEl.innerHTML = `
      <div class="veb-status-left">
        <span class="veb-stat-item">글자 <strong id="veb-stat-chars">0</strong>자</span>
        <span class="veb-stat-sep">·</span>
        <span class="veb-stat-item">공백 제외 <strong id="veb-stat-nospace">0</strong>자</span>
      </div>
      <div class="veb-status-right">
        <button type="button" class="veb-pill-btn" id="veb-pill-br" title="벨로그 줄바꿈 여백(<br/>) 삽입">
          ${SVG_ICONS.enter}<span>빈 줄(&lt;br/&gt;)</span>
        </button>
      </div>
    `;

    statusBarEl.querySelector('#veb-pill-br').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sendBridgeCommand('insertBlock', { text: '<br/>', ensureNewLine: false });
    });

    toolbarEl.appendChild(sep);
    toolbarEl.appendChild(group);
    toolbarEl.appendChild(statusBarEl);
    updateStatusBarVisibility();
    updateCleanModeButtonUI();

    setTimeout(() => {
      sendBridgeCommand('setCleanMode', { enabled: settings.cleanMode });
      sendBridgeCommand('getState', { includeStats: true });
      updateCleanModeButtonUI();
    }, 150);
  }

  function toggleCleanMode() {
    const next = !settings.cleanMode;
    saveSetting('cleanMode', next);
    sendBridgeCommand('setCleanMode', { enabled: next });
    updateCleanModeButtonUI();
    showToast(
      next
        ? 'HTML 태그 숨김: 에디터에서 태그를 가리고 실제 스타일만 보여줍니다.'
        : 'HTML 태그 보임: 에디터에 원본 태그를 표시합니다.'
    );
  }

  function updateCleanModeButtonUI() {
    const btn = document.getElementById('veb-btn-tag-toggle');
    if (!btn) return;
    if (settings.cleanMode) {
      btn.classList.add('veb-clean-on');
      btn.innerHTML = SVG_ICONS.eyeOff;
      btn.dataset.vebTooltip = 'HTML 태그 숨김 중 (클릭 시 태그 보이기 · Alt+V)';
    } else {
      btn.classList.remove('veb-clean-on');
      btn.innerHTML = SVG_ICONS.eye;
      btn.dataset.vebTooltip = 'HTML 태그 표시 중 (클릭 시 태그 숨기기 · Alt+V)';
    }
  }

  function updateStatusBarVisibility() {
    if (statusBarEl) {
      statusBarEl.style.display = settings.statusBar ? 'flex' : 'none';
    }
  }

  function refreshStatusUI() {
    if (!statusBarEl) return;
    const stats = latestEditorState.stats || {
      charCount: 0,
      charNoSpace: 0,
    };

    const charsEl = document.getElementById('veb-stat-chars');
    const noSpaceEl = document.getElementById('veb-stat-nospace');

    if (charsEl) charsEl.textContent = stats.charCount.toLocaleString();
    if (noSpaceEl) noSpaceEl.textContent = stats.charNoSpace.toLocaleString();
  }

  // =========================================================================
  // Notion-Style Floating Selection Toolbar (Pure SVG Icons)
  // =========================================================================

  function ensureFloatingBar() {
    if (floatingBarEl) return floatingBarEl;

    const bar = document.createElement('div');
    bar.id = 'veb-floating-bar';
    bar.className = 'veb-floating-bar';

    bar.innerHTML = `
      <button type="button" class="veb-float-btn" data-fcmd="bold" title="굵게 (**)">${SVG_ICONS.bold}</button>
      <button type="button" class="veb-float-btn" data-fcmd="italic" title="기울임 (_)">${SVG_ICONS.italic}</button>
      <button type="button" class="veb-float-btn" data-fcmd="underline" title="출간유지 밑줄 (Ctrl+U)">${SVG_ICONS.underline}</button>
      <button type="button" class="veb-float-btn" data-fcmd="strike" title="취소선 (~~)">${SVG_ICONS.strike}</button>
      <button type="button" class="veb-float-btn" data-fcmd="code" title="인라인 코드 (\`)">${SVG_ICONS.codeTag}</button>
      <div class="veb-float-divider"></div>
      <button type="button" class="veb-float-dot" data-fcolor="#fa5252" style="background:#fa5252;" title="빨간 글자"></button>
      <button type="button" class="veb-float-dot" data-fcolor="#fd7e14" style="background:#fd7e14;" title="주황 글자"></button>
      <button type="button" class="veb-float-dot" data-fcolor="#12b886" style="background:#12b886;" title="벨로그 민트 글자"></button>
      <button type="button" class="veb-float-dot" data-fcolor="#228be6" style="background:#228be6;" title="파란 글자"></button>
      <button type="button" class="veb-float-dot" data-fcolor="#7950f2" style="background:#7950f2;" title="보라 글자"></button>
      <div class="veb-float-divider"></div>
      <button type="button" class="veb-float-dot" data-fbg="#fff3bf" data-ffg="#212529" style="background:#fff3bf;border-radius:4px;" title="노란 형광펜"></button>
      <button type="button" class="veb-float-dot" data-fbg="#c3fae8" data-ffg="#087f5b" style="background:#c3fae8;border-radius:4px;" title="민트 형광펜"></button>
      <button type="button" class="veb-float-dot" data-fbg="#ffdeeb" data-ffg="#a61e4d" style="background:#ffdeeb;border-radius:4px;" title="핑크 형광펜"></button>
    `;

    bar.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    bar.querySelectorAll('[data-fcmd]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cmd = btn.dataset.fcmd;
        if (cmd === 'bold') {
          sendBridgeCommand('wrapInline', { prefix: '**', suffix: '**' });
        } else if (cmd === 'italic') {
          sendBridgeCommand('wrapInline', { prefix: '_', suffix: '_' });
        } else if (cmd === 'underline') {
          applyUnderline(settings.lastUnderlineStyle);
        } else if (cmd === 'strike') {
          sendBridgeCommand('wrapInline', { prefix: '~~', suffix: '~~' });
        } else if (cmd === 'code') {
          sendBridgeCommand('wrapInline', { prefix: '`', suffix: '`' });
        }
        hideFloatingBar();
      });
    });

    bar.querySelectorAll('[data-fcolor]').forEach((dot) => {
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        applyTextColor(dot.dataset.fcolor);
        hideFloatingBar();
      });
    });

    bar.querySelectorAll('[data-fbg]').forEach((dot) => {
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        applyHighlight(dot.dataset.fbg, dot.dataset.ffg);
        hideFloatingBar();
      });
    });

    document.body.appendChild(bar);
    floatingBarEl = bar;
    return bar;
  }

  function showFloatingBar(coords) {
    if (!settings.floatingToolbar || !coords || activePopover) {
      hideFloatingBar();
      return;
    }
    const bar = ensureFloatingBar();
    bar.classList.add('veb-visible');

    const barRect = bar.getBoundingClientRect();
    let left = (coords.left + coords.right) / 2 - barRect.width / 2;
    let top = coords.top - barRect.height - 10;

    if (left < 12) left = 12;
    if (left + barRect.width > window.innerWidth - 12) {
      left = window.innerWidth - barRect.width - 12;
    }
    if (top < 12) {
      top = coords.bottom + 10;
    }

    bar.style.left = `${Math.round(left)}px`;
    bar.style.top = `${Math.round(top)}px`;
  }

  function hideFloatingBar() {
    if (floatingBarEl) {
      floatingBarEl.classList.remove('veb-visible');
    }
  }

  window.addEventListener('veb:cm-activity', (e) => {
    try {
      const state = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail;
      if (!state || !state.ready) return;
      latestEditorState = { ...latestEditorState, ...state };
      refreshStatusUI();

      if (state.hasSelection && state.selection.trim().length > 0 && state.coords) {
        showFloatingBar(state.coords);
      } else {
        hideFloatingBar();
      }
    } catch (err) {}
  });

  window.addEventListener('veb:cm-change', (e) => {
    try {
      const state = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail;
      if (!state || !state.ready) return;
      latestEditorState = { ...latestEditorState, ...state };
      refreshStatusUI();
    } catch (err) {}
  });

  // =========================================================================
  // Keyboard Shortcuts
  // =========================================================================
  window.addEventListener(
    'keydown',
    (e) => {
      if (!document.getElementById('veb-toolbar-group')) return;

      if (e.key === 'Escape' && activePopover) {
        closePopover();
        return;
      }

      const isMod = e.ctrlKey || e.metaKey;

      // Alt + V -> Toggle HTML Tag Show/Hide (works anywhere on write page)
      if (e.altKey && !isMod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        e.stopPropagation();
        toggleCleanMode();
        return;
      }

      // Do not hijack shortcuts if user is typing in Title, Tags, or Popover inputs outside CodeMirror
      const target = e.target;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') &&
        !target.closest('.CodeMirror')
      ) {
        return;
      }

      // Ctrl/Cmd + U -> Underline
      if (isMod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        e.stopPropagation();
        applyUnderline(settings.lastUnderlineStyle);
        return;
      }

      // Alt + C -> Text Color
      if (e.altKey && !isMod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        e.stopPropagation();
        applyTextColor(settings.lastTextColor);
        return;
      }

      // Alt + H -> Highlight
      if (e.altKey && !isMod && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        e.stopPropagation();
        applyHighlight(settings.lastBgColor, settings.lastBgFgColor);
        return;
      }

      // Alt + Enter -> <br/>
      if (e.altKey && !isMod && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        sendBridgeCommand('insertBlock', { text: '<br/>', ensureNewLine: false });
      }
    },
    true
  );

  document.addEventListener('mousedown', (e) => {
    if (
      activePopover &&
      !activePopover.contains(e.target) &&
      !e.target.closest('.veb-tool-btn')
    ) {
      closePopover();
    }
  });

  function checkAndMount() {
    const toolbar = document.getElementById('toolbar');
    const cm = document.querySelector('.CodeMirror');
    if (toolbar && cm) {
      injectPageBridge();
      if (!document.getElementById('veb-toolbar-group')) {
        createToolbarButtons(toolbar);
      }
    } else if (!cm) {
      // Clean up floating elements when navigating away from /write in SPA
      if (activePopover) closePopover();
      hideFloatingBar();
    }
  }

  checkAndMount();

  const observer = new MutationObserver(() => {
    checkAndMount();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
