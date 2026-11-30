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
  let activeFormatPairs = [];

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
    cm.on('beforeChange', adjustStyledEdit);

    cm.on('changes', () => {
      try {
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

  function clearAllMarkers() {
    for (let i = 0; i < activeMarkers.length; i++) {
      try {
        activeMarkers[i].clear();
      } catch (e) {}
    }
    activeMarkers = [];
    activeFormatPairs = [];
  }

  function adjustStyledEdit(cm, change) {
    const isUserEdit = ['+delete', 'cut', '+input', 'paste'].includes(change.origin);
    if (cm !== hookedCm || !cleanModeEnabled || !activeFormatPairs.length ||
        !isUserEdit || !change.update) return;

    const doc = cm.getDoc();
    const originalFrom = doc.indexFromPos(change.from);
    const originalTo = doc.indexFromPos(change.to);
    const isDeletion = change.text.length === 1 && change.text[0] === '';
    let from = originalFrom;
    let to = originalTo;
    if (from === to) return;

    const pairs = [];
    for (const pair of activeFormatPairs) {
      const opening = pair.opening.find();
      const closing = pair.closing.find();
      if (!opening || !closing) continue;
      pairs.push({
        opening: { from: doc.indexFromPos(opening.from), to: doc.indexFromPos(opening.to) },
        closing: { from: doc.indexFromPos(closing.from), to: doc.indexFromPos(closing.to) },
      });
    }
    const tags = pairs.flatMap(pair => [pair.opening, pair.closing]);

    // At an atomic tag boundary CodeMirror can delete only the hidden tag.
    // Continue in the same direction to delete one visible character instead.
    if (isDeletion && change.origin === '+delete' && doc.listSelections().length === 1 && !doc.somethingSelected()) {
      const byStart = new Map(tags.map(tag => [tag.from, tag.to]));
      const byEnd = new Map(tags.map(tag => [tag.to, tag.from]));
      let hiddenEnd = from;
      while (hiddenEnd < to && byStart.has(hiddenEnd)) hiddenEnd = byStart.get(hiddenEnd);
      const cursor = doc.indexFromPos(doc.getCursor());
      if (hiddenEnd === to && (cursor === from || cursor === to)) {
        const backward = cursor === to;
        const adjacent = backward ? byEnd : byStart;
        let edge = backward ? from : to;
        while (adjacent.has(edge)) edge = adjacent.get(edge);
        const next = cm.findPosH(doc.posFromIndex(edge), backward ? -1 : 1, backward ? 'codepoint' : 'char', false);
        const index = doc.indexFromPos(next);
        if (index === edge) {
          change.cancel();
          return;
        }
        from = Math.min(from, index);
        to = Math.max(to, index);
      }
    }

    const overlaps = tag => from < tag.to && to > tag.from;
    // Include the full delimiter if an input event touched only part of it.
    for (const tag of tags) {
      if (!overlaps(tag)) continue;
      from = Math.min(from, tag.from);
      to = Math.max(to, tag.to);
    }

    // Pairs are visited inside out, so deleting the last styled text also
    // removes any enclosing layers that would otherwise be left empty.
    let closingTags = '';
    let openingTags = '';
    for (const { opening, closing } of pairs) {
      if (isDeletion && from <= opening.to && to >= closing.from) {
        from = Math.min(from, opening.from);
        to = Math.max(to, closing.to);
      } else if (overlaps(opening) && !overlaps(closing)) {
        // Pairs are ordered from the innermost closing tag out.
        openingTags = doc.getRange(doc.posFromIndex(opening.from), doc.posFromIndex(opening.to)) + openingTags;
      } else if (overlaps(closing) && !overlaps(opening)) {
        closingTags += doc.getRange(doc.posFromIndex(closing.from), doc.posFromIndex(closing.to));
      }
    }
    if (from === originalFrom && to === originalTo && !openingTags && !closingTags) return;
    const text = change.text.slice();
    text[0] = closingTags + text[0];
    text[text.length - 1] += openingTags;
    change.update(doc.posFromIndex(from), doc.posFromIndex(to), text);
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
    const firstLine = doc.firstLine();
    const lastLine = doc.lastLine();
    let blockStart = firstLine;
    let fence = '';
    let fenceStart = firstLine;

    function addTag(tag) {
      const line = tag.from.line;
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(tag);
    }

    function excludeBlock(start, end, paragraphBreak = false) {
      const from = start === firstLine
        ? { line: start, ch: 0 } : { line: start - 1, ch: doc.getLine(start - 1).length };
      const to = end === lastLine
        ? { line: end, ch: doc.getLine(end).length } : { line: end + 1, ch: 0 };
      addTag({ from, to, literal: true, paragraphBreak });
    }

    function scanBlock(endLine) {
      if (endLine < blockStart) return;
      const start = { line: blockStart, ch: 0 };
      const text = doc.getRange(start, { line: endLine, ch: doc.getLine(endLine).length });
      const separatorLength = doc.lineSeparator().length;
      let line = blockStart;
      let lineOffset = 0;
      let lineEnd = doc.getLine(line).length;

      function positionAt(index) {
        while (index > lineEnd) {
          lineOffset = lineEnd + separatorLength;
          lineEnd = lineOffset + doc.getLine(++line).length;
        }
        return { line, ch: index - lineOffset };
      }

      const tokenPattern = /\\[\\<`]|(`+)|<!--[\s\S]*?(?:-->|$)|<\/?([a-z][\w:-]*)(?=[\s/>])(?:[ \t](?:"[^"\r\n]*"|'[^'\r\n]*'|[^"'<>\r\n])*)?\/?>/gi;
      let match;
      while ((match = tokenPattern.exec(text)) !== null) {
        const [token, ticks, rawName] = match;
        const from = positionAt(match.index);
        if (ticks) {
          const closer = new RegExp(`(?<!\`)${ticks}(?!\`)`, 'g');
          closer.lastIndex = tokenPattern.lastIndex;
          if (closer.test(text)) {
            tokenPattern.lastIndex = closer.lastIndex;
            addTag({ from, to: positionAt(closer.lastIndex), literal: true });
          }
          continue;
        }

        const to = positionAt(tokenPattern.lastIndex);
        const name = rawName?.toLowerCase();
        const isBreak = /^<br\s*\/?>$/i.test(token);
        if (!isBreak && (!['span', 'u', 'mark'].includes(name) || token.endsWith('/>'))) {
          addTag({ from, to, literal: true });
          continue;
        }
        const closing = token.startsWith('</');
        const tag = { from, to, name, closing, css: null, pair: null };
        addTag(tag);
        if (isBreak) continue;

        if (closing) {
          const open = openTags[openTags.length - 1];
          if (open && open.name === name) {
            openTags.pop();
            open.pair = tag;
            tag.pair = open;
            // Keep empty tags visible so the author can type between them.
            if (open.css !== null && !doc.getRange(open.to, tag.from).trim()) {
              open.css = null;
            }
            tag.css = open.css;
          }
          continue;
        }

        if (name === 'span') tag.css = styledSpanPattern.exec(token)?.[1] ?? null;
        if (/^<u>$/i.test(token)) tag.css = 'border-width: 0 0 2px 0; border-style: solid';
        if (/^<mark>$/i.test(token)) tag.css = 'background-color: #fff3bf; color: #212529';
        openTags.push(tag);
      }
    }

    for (let line = firstLine; line <= lastLine; line++) {
      const text = doc.getLine(line);
      const delimiter = /^\s*(`{3,}|~{3,})(.*)$/.exec(text);
      const startsFence = delimiter && (delimiter[1][0] === '~' || !delimiter[2].includes('`'));
      if (fence || startsFence) {
        if (!fence) {
          scanBlock(line - 1);
          openTags.length = 0;
          fence = delimiter[1];
          fenceStart = line;
        } else if (delimiter && delimiter[1].startsWith(fence) && !delimiter[2].trim()) {
          excludeBlock(fenceStart, line);
          fence = '';
        }
        blockStart = line + 1;
      } else if (!text.trim()) {
        scanBlock(line - 1);
        excludeBlock(line, line, true);
        blockStart = line + 1;
      }
    }
    if (fence) excludeBlock(fenceStart, lastLine);
    else scanBlock(lastLine);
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
      const openingMarkers = new Map();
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
            if (tag.closing) {
              styles.pop();
              activeFormatPairs.push({ opening: openingMarkers.get(tag.pair), closing: marker });
            } else {
              styles.push(tag.css);
              openingMarkers.set(tag, marker);
            }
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

  function readColorStyle(css) {
    const style = document.createElement('span').style;
    style.cssText = css;
    const { backgroundColor, color } = style;
    const properties = Array.from(style);
    let kind = '';
    if (backgroundColor && properties.every(name => name === 'background-color' || name === 'color')) {
      kind = 'bg';
    } else if (color && properties.length === 1) {
      kind = 'color';
    }
    return { kind, backgroundColor, color };
  }

  function getStyledSpans(doc, tags, start, end) {
    const spans = [];
    for (const tag of tags) {
      if (tag.name !== 'span' || tag.closing || !tag.pair || tag.css === null) continue;
      const from = doc.indexFromPos(tag.from);
      const to = doc.indexFromPos(tag.pair.to);
      if (from >= end || to <= start) continue;
      spans.push({
        from, to, css: tag.css,
        innerFrom: doc.indexFromPos(tag.to),
        innerTo: doc.indexFromPos(tag.pair.from),
        ...readColorStyle(tag.css),
      });
    }
    return spans;
  }

  function splitSelectionAtTags(doc, tags, spans, start, end) {
    const ranges = [];
    let cursor = start;
    for (const tag of tags) {
      if (!tag.literal && !tag.pair && tag.name !== 'br') continue;
      const from = doc.indexFromPos(tag.from);
      if (from >= end) break;
      const to = doc.indexFromPos(tag.to);
      // Existing style spans can already contain a paragraph break.
      if (tag.paragraphBreak && spans.some(span => span.innerFrom <= from && to <= span.innerTo)) continue;
      if (to <= cursor) continue;
      if (from > cursor) ranges.push({ start: cursor, end: from });
      cursor = to;
    }
    if (cursor < end) ranges.push({ start: cursor, end });
    return ranges;
  }

  function describeColorRange(doc, spans, { start, end }, kind, incoming) {
    // Hidden tags can put the selection edge on either side of the tag.
    const layers = spans.filter(span =>
      span.from <= start && start <= span.innerFrom && span.innerTo <= end && end <= span.to
    );
    // Include adjacent layers only if they cover exactly the same visible text.
    let outer = layers[0];
    while (outer) {
      const enclosing = spans.find(span => span.innerFrom === outer.from && span.innerTo === outer.to);
      if (!enclosing) break;
      layers.unshift(enclosing);
      outer = enclosing;
    }
    let inner = layers[layers.length - 1];
    while (inner) {
      const nested = spans.find(span => span.from === inner.innerFrom && span.to === inner.innerTo);
      if (!nested) break;
      layers.push(nested);
      inner = nested;
    }

    const replaceFrom = outer?.from ?? start;
    const replaceTo = outer?.to ?? end;
    const contentFrom = inner?.innerFrom ?? start;
    const contentTo = inner?.innerTo ?? end;
    const text = doc.getRange(doc.posFromIndex(contentFrom), doc.posFromIndex(contentTo));

    const current = layers.findLastIndex(layer => layer.kind === kind);
    const previous = layers[current];
    const sameColor = kind === 'color'
      ? previous?.color === incoming.color
      : previous?.backgroundColor === incoming.backgroundColor;
    const styles = layers.filter((_, index) => index !== current).map(layer => layer.css);
    const enclosingColor = spans.some(span =>
      span.innerFrom <= replaceFrom && span.innerTo >= replaceTo && span.color && !span.backgroundColor
    );
    return { from: replaceFrom, to: replaceTo, text, styles, sameColor, enclosingColor };
  }

  function applyColorSelection(doc, from, to, prefix, kind) {
    const css = styledSpanPattern.exec(prefix)?.[1];
    if (!css) return false;

    const start = doc.indexFromPos(from);
    const end = doc.indexFromPos(to);
    const tags = Array.from(scanInlineTags(doc).values()).flat();
    const spans = getStyledSpans(doc, tags, start, end);
    const incoming = readColorStyle(css);
    // A single wrapper crossing an existing tag can move that tag's effect.
    // Keep each replacement within a run of text with the same enclosing tags.
    const ranges = splitSelectionAtTags(doc, tags, spans, start, end)
      .map(range => describeColorRange(doc, spans, range, kind, incoming))
      .filter(range => range.text.trim());
    if (!ranges.length) return true;

    // A mixed selection applies the requested style everywhere. A second
    // application can remove it when every selected run has that style.
    const removeStyle = ranges.every(range => range.sameColor);
    let selectionStart;
    let selectionEnd;
    let offset = 0;
    const changes = ranges.map(range => {
      const { styles, text, enclosingColor } = range;
      if (!removeStyle) {
        if (kind === 'color') {
          // Explicit foreground overrides the highlight's fallback color.
          styles.push(css);
        } else {
          styles.unshift(enclosingColor ? `background-color: ${incoming.backgroundColor};` : css);
        }
      }

      const opening = styles.map(style => `<span style="${style}">`).join('');
      const closing = '</span>'.repeat(styles.length);
      const replacement = opening + text + closing;
      const textStart = range.from + offset + opening.length;
      selectionStart ??= textStart;
      selectionEnd = textStart + text.length;
      offset += replacement.length - (range.to - range.from);
      return { from: range.from, to: range.to, replacement };
    });
    for (const change of changes.reverse()) {
      doc.replaceRange(change.replacement, doc.posFromIndex(change.from), doc.posFromIndex(change.to));
    }
    doc.setSelection(doc.posFromIndex(selectionStart), doc.posFromIndex(selectionEnd));
    return true;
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
      if (selected && (styleKind === 'color' || styleKind === 'bg') && applyColorSelection(doc, selStart, selEnd, prefix, styleKind)) {
        return;
      }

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

      // Change an underline preset without nesting another underline span.
      if (styleKind === 'underline' && selStart.line === selEnd.line && selected.length > 0) {
        const lineText = doc.getLine(selStart.line) || '';
        const textBefore = lineText.slice(0, selStart.ch);
        const textAfter = lineText.slice(selEnd.ch);
        const openMatch = /<span\s+style="([^"]+)">$/i.exec(textBefore);
        const closeMatch = /^<\/span>/i.exec(textAfter);

        if (openMatch && closeMatch) {
          const existingStyle = openMatch[1];
          const openTagLen = openMatch[0].length;
          const closeTagLen = closeMatch[0].length;
          if (/border-width\s*:/i.test(existingStyle)) {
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

      // In raw view the selection can include the underline tags themselves.
      if (styleKind === 'underline' && selected.length > 0) {
        const spanMatch = /^<span\s+style="([^"]+)">([\s\S]*?)<\/span>$/i.exec(
          selected
        );
        if (spanMatch) {
          const existingStyle = spanMatch[1];
          const innerText = spanMatch[2];
          if (/border-width\s*:/i.test(existingStyle)) {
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
