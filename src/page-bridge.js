/**
 * Velog Editor Plus - MAIN World CodeMirror 5 Bridge
 * Runs in the page context to directly access `.CodeMirror.CodeMirror`.
 * Includes HTML Tag Hiding (Clean View) using CodeMirror 5's `doc.markText`.
 */
(function () {
  if (window.__VEB_BRIDGE_INITIALIZED__) return;
  window.__VEB_BRIDGE_INITIALIZED__ = true;

  let hookedCm = null;
  let cleanModeEnabled = true;
  let activeMarkers = [];
  let isInternalCleanup = false;

  const styledSpanPattern = /^<span\s+style="([^"]*)"\s*>$/i;

  function getCM() {
    const cmEl = document.querySelector('.CodeMirror');
    if (cmEl && cmEl.CodeMirror) {
      ensureHooked(cmEl.CodeMirror);
      return cmEl.CodeMirror;
    }
    return null;
  }

  function ensureHooked(cm) {
    if (hookedCm === cm) return;
    hookedCm = cm;

    const emitActivity = () => {
      try {
        const state = buildState(cm, false);
        window.dispatchEvent(
          new CustomEvent('veb:cm-activity', {
            detail: JSON.stringify(state),
          })
        );
      } catch (err) {}
    };

    cm.on('cursorActivity', emitActivity);

    cm.on('changes', () => {
      if (isInternalCleanup) return;
      try {
        cleanupEmptySpans(cm);
        refreshCleanViewMarkers(cm);
        const state = buildState(cm, true);
        window.dispatchEvent(
          new CustomEvent('veb:cm-change', {
            detail: JSON.stringify(state),
          })
        );
      } catch (err) {}
    });

    cm.on('scroll', emitActivity);

    refreshCleanViewMarkers(cm);
    try {
      const state = buildState(cm, true);
      window.dispatchEvent(
        new CustomEvent('veb:cm-change', {
          detail: JSON.stringify(state),
        })
      );
    } catch (e) {}
  }

  /**
   * Automatically remove empty `<span style="..."></span>` left behind
   * when a user deletes all text inside a styled span.
   */
  function cleanupEmptySpans(cm) {
    if (!cm || !cm.getDoc) return;
    const doc = cm.getDoc();
    const lineCount = doc.lineCount();
    const emptySpanRegex = /<span\s+style="[^"]*"><\/span>/i;

    for (let i = 0; i < lineCount; i++) {
      const lineText = doc.getLine(i);
      if (lineText && emptySpanRegex.test(lineText)) {
        isInternalCleanup = true;
        try {
          const cursor = doc.getCursor();
          const cleaned = lineText.replace(/<span\s+style="[^"]*"><\/span>/gi, '');
          doc.replaceRange(
            cleaned,
            { line: i, ch: 0 },
            { line: i, ch: lineText.length }
          );
          if (cursor.line === i) {
            doc.setCursor({
              line: i,
              ch: Math.min(cursor.ch, cleaned.length),
            });
          }
        } finally {
          isInternalCleanup = false;
        }
      }
    }
  }

  function clearAllMarkers() {
    for (let i = 0; i < activeMarkers.length; i++) {
      try {
        activeMarkers[i].clear();
      } catch (e) {}
    }
    activeMarkers = [];
  }

  function createBrChipWidget(lineIndex, endCh, cm) {
    const chip = document.createElement('span');
    chip.className = 'veb-cm-br-chip';
    chip.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M19 7v4H5.83l3.58-3.59L8 6l-6 6 6 6 1.41-1.41L5.83 13H21V7h-2z"/></svg><span>빈 줄</span>';
    chip.title = '<br/> 줄바꿈 태그';
    chip.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const doc = cm.getDoc();
      doc.setCursor({ line: lineIndex, ch: endCh });
      cm.focus();
    });
    return chip;
  }

  function scanInlineTags(doc) {
    const lines = new Map();
    const openTags = [];
    let fence = '';

    for (let line = doc.firstLine(); line <= doc.lastLine(); line++) {
      const text = doc.getLine(line);
      const delimiter = /^\s*(`{3,}|~{3,})(.*)$/.exec(text);
      if (fence) {
        if (delimiter && delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = '';
        continue;
      }
      if (delimiter) {
        fence = delimiter[1];
        openTags.length = 0;
        continue;
      }

      const tags = [];
      const tokenPattern = /<\/?(span|u|mark)(?:\s(?:"[^"]*"|'[^']*'|[^"'<>])*)?>|<(br)\s*\/?>/gi;
      for (const match of text.matchAll(tokenPattern)) {
        const name = (match[1] || match[2]).toLowerCase();
        const closing = match[0].startsWith('</');
        const tag = { from: { line, ch: match.index }, to: { line, ch: match.index + match[0].length }, name, closing, css: null, pair: null };
        tags.push(tag);
        if (name === 'br') continue;

        if (closing) {
          const open = openTags[openTags.length - 1];
          if (open && open.name === name) {
            openTags.pop();
            open.pair = tag;
            tag.pair = open;
            tag.css = open.css;
          }
          continue;
        }

        if (name === 'span') tag.css = styledSpanPattern.exec(match[0])?.[1] ?? null;
        if (/^<u>$/i.test(match[0])) tag.css = 'border-width: 0 0 2px 0; border-style: solid';
        if (/^<mark>$/i.test(match[0])) tag.css = 'background-color: #fff3bf; color: #212529';
        openTags.push(tag);
      }
      if (tags.length) lines.set(line, tags);
    }
    return lines;
  }

  function markStyledText(doc, line, from, to, styles) {
    if (from >= to || !styles.length) return;
    activeMarkers.push(doc.markText({ line, ch: from }, { line, ch: to }, {
      css: `${styles.join('; ')}; border-radius: 2px; padding: 0 1px;`,
      className: 'veb-cm-styled-inline',
    }));
  }

  function refreshCleanViewMarkers(cm) {
    if (!cm) return;
    const doc = cm.getDoc();
    if (typeof doc.markText !== 'function') return;

    cm.operation(() => {
      clearAllMarkers();
      if (!cleanModeEnabled) return;

      const tagsByLine = scanInlineTags(doc);
      const styles = [];
      for (let line = doc.firstLine(); line <= doc.lastLine(); line++) {
        let start = 0;
        for (const tag of tagsByLine.get(line) || []) {
          const isBreak = tag.name === 'br';
          if (!isBreak && (!tag.pair || tag.css === null)) continue;

          markStyledText(doc, line, start, tag.from.ch, styles);
          const options = isBreak
            ? { replacedWith: createBrChipWidget(line, tag.to.ch, cm) }
            : { collapsed: true };
          const marker = doc.markText(tag.from, tag.to, {
            ...options, atomic: true, inclusiveLeft: false, inclusiveRight: false,
          });
          activeMarkers.push(marker);
          if (!isBreak) {
            if (tag.closing) styles.pop();
            else styles.push(tag.css);
          }
          start = tag.to.ch;
        }
        markStyledText(doc, line, start, doc.getLine(line).length, styles);
      }
    });
  }

  function computeDocStats(text) {
    const raw = text || '';
    const withoutCode = raw.replace(/```[\s\S]*?```/g, '');
    const withoutTags = withoutCode
      .replace(/<[^>]+>/g, '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#>*_`~-]/g, '');

    const charCount = withoutTags.replace(/\r?\n/g, '').length;
    const charNoSpace = withoutTags.replace(/\s+/g, '').length;

    return {
      charCount,
      charNoSpace,
    };
  }

  function buildState(cm, includeStats) {
    if (!cm) return { ready: false };
    const doc = cm.getDoc();
    const selection = doc.getSelection();
    const cursor = doc.getCursor();
    const selStart = doc.getCursor('start');
    const selEnd = doc.getCursor('end');
    const currentLine = doc.getLine(cursor.line) || '';

    let coords = null;
    if (selection && selection.length > 0) {
      const startCoord = cm.cursorCoords(selStart, 'window');
      const endCoord = cm.cursorCoords(selEnd, 'window');
      coords = {
        left: Math.min(startCoord.left, endCoord.left),
        right: Math.max(startCoord.left, endCoord.left),
        top: Math.min(startCoord.top, endCoord.top),
        bottom: Math.max(startCoord.bottom, endCoord.bottom),
      };
    } else {
      const curCoord = cm.cursorCoords(cursor, 'window');
      coords = {
        left: curCoord.left,
        right: curCoord.left,
        top: curCoord.top,
        bottom: curCoord.bottom,
      };
    }

    const result = {
      ready: true,
      cleanMode: cleanModeEnabled,
      selection,
      hasSelection: selection.length > 0,
      cursor,
      selStart,
      selEnd,
      currentLine,
      lineCount: doc.lineCount(),
      coords,
    };

    if (includeStats) {
      result.stats = computeDocStats(cm.getValue());
    }

    return result;
  }

  function handleWrapInline(cm, params) {
    const doc = cm.getDoc();
    const prefix = params.prefix || '';
    const suffix = params.suffix || '';
    const placeholder = params.placeholder || '텍스트';
    const styleKind = params.styleKind || '';

    const selStart = doc.getCursor('start');
    const selEnd = doc.getCursor('end');
    const selected = doc.getSelection();

    cm.operation(() => {
      // Case 1: Selected text itself starts with prefix and ends with suffix -> unwrap
      if (
        selected.length >= prefix.length + suffix.length &&
        selected.startsWith(prefix) &&
        selected.endsWith(suffix)
      ) {
        const inner = selected.slice(prefix.length, selected.length - suffix.length);
        doc.replaceSelection(inner);
        doc.setSelection(selStart, {
          line: selEnd.line,
          ch:
            selStart.line === selEnd.line
              ? selStart.ch + inner.length
              : selEnd.ch - prefix.length - suffix.length,
        });
        return;
      }

      // Case 2: Surrounding text on the same line already has exact prefix & suffix -> unwrap
      if (selStart.line === selEnd.line && selStart.ch >= prefix.length) {
        const beforeRange = doc.getRange(
          { line: selStart.line, ch: selStart.ch - prefix.length },
          selStart
        );
        const afterRange = doc.getRange(selEnd, {
          line: selEnd.line,
          ch: selEnd.ch + suffix.length,
        });
        if (beforeRange === prefix && afterRange === suffix) {
          doc.replaceRange(
            selected,
            { line: selStart.line, ch: selStart.ch - prefix.length },
            { line: selEnd.line, ch: selEnd.ch + suffix.length }
          );
          doc.setSelection(
            { line: selStart.line, ch: selStart.ch - prefix.length },
            {
              line: selEnd.line,
              ch: selStart.ch - prefix.length + selected.length,
            }
          );
          return;
        }
      }

      // Case 2b: In Clean View, surrounding hidden span is of the same styleKind -> replace it
      if (styleKind && selStart.line === selEnd.line && selected.length > 0) {
        const lineText = doc.getLine(selStart.line) || '';
        const textBefore = lineText.slice(0, selStart.ch);
        const textAfter = lineText.slice(selEnd.ch);
        const openMatch = /<span\s+style="([^"]+)">$/i.exec(textBefore);
        const closeMatch = /^<\/span>/i.exec(textAfter);

        if (openMatch && closeMatch) {
          const existingStyle = openMatch[1];
          const openTagLen = openMatch[0].length;
          const closeTagLen = closeMatch[0].length;
          const isSameKind =
            (styleKind === 'color' && /(?:^|;\s*)color\s*:/i.test(existingStyle)) ||
            (styleKind === 'bg' && /background-color\s*:/i.test(existingStyle)) ||
            (styleKind === 'underline' && /border-width\s*:/i.test(existingStyle));

          if (isSameKind) {
            const replaceFrom = { line: selStart.line, ch: selStart.ch - openTagLen };
            const replaceTo = { line: selEnd.line, ch: selEnd.ch + closeTagLen };
            const wrapped = `${prefix}${selected}${suffix}`;
            doc.replaceRange(wrapped, replaceFrom, replaceTo);
            doc.setSelection(
              { line: selStart.line, ch: replaceFrom.ch + prefix.length },
              {
                line: selStart.line,
                ch: replaceFrom.ch + prefix.length + selected.length,
              }
            );
            return;
          }
        }
      }

      // Case 3: Selection itself is `<span style="...">...</span>` of the same styleKind
      if (styleKind && selected.length > 0) {
        const spanMatch = /^<span\s+style="([^"]+)">([\s\S]*?)<\/span>$/i.exec(
          selected
        );
        if (spanMatch) {
          const existingStyle = spanMatch[1];
          const innerText = spanMatch[2];
          const isSameKind =
            (styleKind === 'color' && /(?:^|;\s*)color\s*:/i.test(existingStyle)) ||
            (styleKind === 'bg' && /background-color\s*:/i.test(existingStyle)) ||
            (styleKind === 'underline' && /border-width\s*:/i.test(existingStyle));

          if (isSameKind) {
            const wrapped = `${prefix}${innerText}${suffix}`;
            doc.replaceSelection(wrapped);
            doc.setSelection(
              { line: selStart.line, ch: selStart.ch + prefix.length },
              {
                line: selStart.line,
                ch: selStart.ch + prefix.length + innerText.length,
              }
            );
            return;
          }
        }
      }

      // Case 4: Has selection -> wrap it and select the inner text
      if (selected.length > 0) {
        const wrapped = `${prefix}${selected}${suffix}`;
        doc.replaceSelection(wrapped);
        if (selStart.line === selEnd.line) {
          doc.setSelection(
            { line: selStart.line, ch: selStart.ch + prefix.length },
            {
              line: selStart.line,
              ch: selStart.ch + prefix.length + selected.length,
            }
          );
        }
        return;
      }

      // Case 5: No selection -> insert placeholder and select it
      const cursor = doc.getCursor();
      const toInsert = `${prefix}${placeholder}${suffix}`;
      doc.replaceSelection(toInsert);
      doc.setSelection(
        { line: cursor.line, ch: cursor.ch + prefix.length },
        {
          line: cursor.line,
          ch: cursor.ch + prefix.length + placeholder.length,
        }
      );
    });

    refreshCleanViewMarkers(cm);
    cm.focus();
  }

  function handleInsertBlock(cm, params) {
    const doc = cm.getDoc();
    const text = params.text || '';
    const ensureNewLine = params.ensureNewLine !== false;
    const cursorOffsetLine = params.cursorOffsetLine;
    const cursorOffsetCh = params.cursorOffsetCh;

    cm.operation(() => {
      const cursor = doc.getCursor('start');
      const currentLine = doc.getLine(cursor.line) || '';
      const needLeadingNewline =
        ensureNewLine && currentLine.trim().length > 0 && cursor.ch > 0;
      const prefix = needLeadingNewline ? '\n\n' : '';
      const fullInsert = `${prefix}${text}\n`;

      doc.replaceSelection(fullInsert);

      if (typeof cursorOffsetLine === 'number') {
        const targetLine =
          cursor.line + (needLeadingNewline ? 2 : 0) + cursorOffsetLine;
        const lineStr = doc.getLine(targetLine) || '';
        doc.setCursor({
          line: targetLine,
          ch:
            typeof cursorOffsetCh === 'number'
              ? Math.min(cursorOffsetCh, lineStr.length)
              : lineStr.length,
        });
      }
    });

    refreshCleanViewMarkers(cm);
    cm.focus();
  }

  window.addEventListener('veb:command', (e) => {
    let payload = {};
    try {
      payload = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail || {};
    } catch (err) {
      return;
    }

    const { action, params = {} } = payload;
    const cm = getCM();
    let response = { ok: false, ready: !!cm };

    if (!cm) {
      document.documentElement.dataset.vebResult = JSON.stringify(response);
      return;
    }

    try {
      switch (action) {
        case 'getState':
          response = {
            ok: true,
            ...buildState(cm, !!params.includeStats),
          };
          break;

        case 'setCleanMode':
          cleanModeEnabled = !!params.enabled;
          refreshCleanViewMarkers(cm);
          response = {
            ok: true,
            cleanMode: cleanModeEnabled,
            ...buildState(cm, true),
          };
          break;

        case 'wrapInline':
          handleWrapInline(cm, params);
          response = { ok: true, ...buildState(cm, true) };
          break;

        case 'insertBlock':
          handleInsertBlock(cm, params);
          response = { ok: true, ...buildState(cm, true) };
          break;

        default:
          response = { ok: false, error: 'Unknown action: ' + action };
      }
    } catch (err) {
      response = { ok: false, error: String(err && err.message ? err.message : err) };
    }

    document.documentElement.dataset.vebResult = JSON.stringify(response);
  });
})();
