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

  /**
   * HTML Tag Hiding Engine (Clean View)
   */
  function refreshCleanViewMarkers(cm) {
    if (!cm) return;
    const doc = cm.getDoc();
    if (typeof doc.markText !== 'function') return;

    cm.operation(() => {
      clearAllMarkers();
      if (!cleanModeEnabled) return;

      const lineCount = doc.lineCount();
      let inCodeBlock = false;

      for (let lineNo = 0; lineNo < lineCount; lineNo++) {
        const lineText = doc.getLine(lineNo) || '';

        if (/^```/.test(lineText.trim())) {
          inCodeBlock = !inCodeBlock;
          continue;
        }
        if (inCodeBlock) continue;

        // 1. Stack-based scanner for `<span style="...">...</span>`, `<u>...</u>`, `<mark>...</mark>`
        const tagTokenRegex =
          /(<span\s+style="([^"]*)"\s*>)|(<\/span>)|(<u>)|(<\/u>)|(<mark>)|(<\/mark>)/gi;
        let match;
        const styleStack = [];
        let lastContentStart = 0;
        const tokens = [];

        while ((match = tagTokenRegex.exec(lineText)) !== null) {
          tokens.push({
            index: match.index,
            length: match[0].length,
            end: match.index + match[0].length,
            isSpanOpen: !!match[1],
            spanStyle: match[2] || '',
            isSpanClose: !!match[3],
            isUOpen: !!match[4],
            isUClose: !!match[5],
            isMarkOpen: !!match[6],
            isMarkClose: !!match[7],
          });
        }

        if (tokens.length > 0) {
          for (let t = 0; t < tokens.length; t++) {
            const tok = tokens[t];

            if (styleStack.length > 0 && tok.index > lastContentStart) {
              const combinedCss =
                styleStack.join('; ') +
                '; border-radius: 2px; padding: 0 1px;';
              const textMarker = doc.markText(
                { line: lineNo, ch: lastContentStart },
                { line: lineNo, ch: tok.index },
                {
                  css: combinedCss,
                  className: 'veb-cm-styled-inline',
                }
              );
              activeMarkers.push(textMarker);
            }

            const tagMarker = doc.markText(
              { line: lineNo, ch: tok.index },
              { line: lineNo, ch: tok.end },
              {
                collapsed: true,
                atomic: true,
                inclusiveLeft: false,
                inclusiveRight: false,
              }
            );
            activeMarkers.push(tagMarker);

            if (tok.isSpanOpen) {
              styleStack.push(tok.spanStyle);
            } else if (tok.isUOpen) {
              styleStack.push('border-width: 0 0 2px 0; border-style: solid');
            } else if (tok.isMarkOpen) {
              styleStack.push('background-color: #fff3bf; color: #212529');
            } else if (tok.isSpanClose || tok.isUClose || tok.isMarkClose) {
              styleStack.pop();
            }

            lastContentStart = tok.end;
          }
        }

        // 2. Collapse `<br/>` or `<br>` into a compact visual pill
        if (/<br\s*\/?>/i.test(lineText)) {
          const brRegex = /<br\s*\/?>/gi;
          let brMatch;
          while ((brMatch = brRegex.exec(lineText)) !== null) {
            const matchEnd = brMatch.index + brMatch[0].length;
            const brMarker = doc.markText(
              { line: lineNo, ch: brMatch.index },
              { line: lineNo, ch: matchEnd },
              {
                replacedWith: createBrChipWidget(lineNo, matchEnd, cm),
                atomic: true,
                inclusiveLeft: false,
                inclusiveRight: false,
              }
            );
            activeMarkers.push(brMarker);
          }
        }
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
