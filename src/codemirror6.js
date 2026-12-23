/**
 * Connect the shared editing code to Velog's existing CodeMirror 6 instance.
 * State, effects and decorations must come from the same CodeMirror runtime.
 */
(function () {
  const adapters = new WeakMap();

  function findView(element) {
    const content = element?.querySelector('.cm-content');
    const view = content?.cmTile?.root?.view ?? content?.cmView?.view ?? content?.cmView?.rootView?.view;
    return view?.dom === element && typeof view.dispatch === 'function' ? view : null;
  }

  function findDecorationTypes(view) {
    // Velog keeps its native placeholder widget even when there is text.
    // Its decoration exposes the constructors without loading another editor runtime.
    for (const plugin of view.plugins ?? []) {
      const sample = plugin.value?.placeholder?.iter?.()?.value;
      if (!sample?.widget) continue;
      const Decoration = Object.getPrototypeOf(sample.constructor);
      const WidgetType = Object.getPrototypeOf(sample.widget.constructor);
      if (typeof Decoration.replace === 'function') return { Decoration, WidgetType };
    }
    return null;
  }

  function findStateField(state) {
    const extensions = [state.config?.base];
    const seen = new Set();
    while (extensions.length) {
      const extension = extensions.pop();
      if (!extension || seen.has(extension)) continue;
      seen.add(extension);
      if (Array.isArray(extension)) {
        extensions.push(...extension);
      } else if (typeof extension.updateF === 'function' && typeof extension.constructor?.define === 'function') {
        return extension.constructor;
      } else {
        const nested = extension.compartment?.get?.(state) ?? extension.extension;
        if (nested && nested !== extension) extensions.push(nested);
      }
    }
    return null;
  }

  class CodeMirror6Adapter {
    constructor(view) {
      this.view = view;
      this.listeners = new Map();
      this.markers = new Set();
      this.markerRefresh = false;
      this.pending = null;
      this.updateChange = false;
      this.updateQueued = false;

      const EditorView = view.constructor;
      const EditorState = view.state.constructor;
      const StateEffect = EditorView.scrollIntoView(0).constructor;
      const extensions = [
        EditorState.allowMultipleSelections.of(true),
        EditorState.transactionFilter.of(transaction => this.filterEdit(transaction)),
        EditorView.updateListener.of(update => this.handleUpdate(update)),
      ];
      const decorationTypes = findDecorationTypes(view);
      const StateField = findStateField(view.state);
      if (decorationTypes && StateField) {
        const { Decoration, WidgetType } = decorationTypes;
        this.Decoration = Decoration;
        this.Widget = class extends WidgetType {
          constructor(node) {
            super();
            this.node = node;
          }
          toDOM() { return this.node; }
          eq(other) { return other.node === this.node; }
        };
        const setMarkers = StateEffect.define();
        this.setMarkers = setMarkers;
        const field = StateField.define({
          create: () => ({ visible: Decoration.none, atomic: Decoration.none }),
          update(value, transaction) {
            for (const effect of transaction.effects) {
              if (effect.is(setMarkers)) return effect.value;
            }
            return transaction.docChanged
              ? { visible: value.visible.map(transaction.changes), atomic: value.atomic.map(transaction.changes) }
              : value;
          },
          provide: markers => [
            EditorView.decorations.from(markers, value => value.visible),
            EditorView.atomicRanges.of(editor => editor.state.field(markers).atomic),
          ],
        });
        extensions.push(field);
      }
      view.dispatch({ effects: StateEffect.appendConfig.of(extensions) });
      view.scrollDOM.addEventListener('scroll', () => this.emit('scroll'), { passive: true });
    }

    get state() { return this.pending?.state ?? this.view.state; }
    getDoc() { return this; }
    getValue() { return this.state.doc.toString(); }
    focus() { this.view.focus(); }
    firstLine() { return 0; }
    lastLine() { return this.state.doc.lines - 1; }
    lineCount() { return this.state.doc.lines; }
    lineSeparator() { return '\n'; }
    getLine(line) {
      return line >= 0 && line <= this.lastLine() ? this.state.doc.line(line + 1).text : undefined;
    }

    indexFromPos({ line, ch }) {
      const row = this.state.doc.line(Math.max(0, Math.min(line, this.lastLine())) + 1);
      return row.from + Math.max(0, Math.min(ch ?? 0, row.length));
    }

    posFromIndex(index) {
      const position = Math.max(0, Math.min(index, this.state.doc.length));
      const row = this.state.doc.lineAt(position);
      return { line: row.number - 1, ch: position - row.from };
    }

    getCursor(side) {
      const { head, from, to } = this.state.selection.main;
      return this.posFromIndex(side === 'start' ? from : side === 'end' ? to : head);
    }

    getRange(from, to) {
      return this.state.sliceDoc(this.indexFromPos(from), this.indexFromPos(to));
    }

    getSelection() {
      return this.state.selection.ranges.map(range => this.state.sliceDoc(range.from, range.to)).join('\n');
    }

    somethingSelected() { return this.state.selection.ranges.some(range => !range.empty); }
    listSelections() { return this.state.selection.ranges; }
    cursorCoords(position) { return this.view.coordsAtPos(this.indexFromPos(position)); }

    findPosH(position, direction) {
      const index = this.indexFromPos(position);
      const selection = this.state.selection.constructor.cursor(index);
      return this.posFromIndex(this.view.moveByChar(selection, direction > 0).head);
    }

    setCursor(position) { this.setSelection(position, position); }

    setSelection(anchor, head) { this.setSelections([{ anchor, head }]); }

    setSelections(ranges) {
      const EditorSelection = this.state.selection.constructor;
      const selection = EditorSelection.create(ranges.map(({ anchor, head }) =>
        EditorSelection.range(this.indexFromPos(anchor), this.indexFromPos(head))));
      this.apply({ selection });
    }

    replaceRange(text, from, to = from) {
      this.apply({ changes: { from: this.indexFromPos(from), to: this.indexFromPos(to), insert: text } });
    }

    replaceSelection(text) { this.apply(this.state.replaceSelection(text)); }

    apply(spec) {
      if (!this.pending) {
        this.view.dispatch({ ...spec, userEvent: 'veb.edit' });
        return;
      }
      const transaction = this.pending.state.update({ ...spec, filter: false });
      this.pending.changes = this.pending.changes.compose(transaction.changes);
      this.pending.state = transaction.state;
    }

    operation(callback) {
      if (this.pending) return callback();
      const state = this.view.state;
      this.pending = { state, changes: state.changes([]) };
      try {
        const result = callback();
        const pending = this.pending;
        this.pending = null;
        if (!pending.changes.empty || !pending.state.selection.eq(state.selection)) {
          this.view.dispatch({ changes: pending.changes, selection: pending.state.selection, userEvent: 'veb.edit' });
        }
        this.flushMarkers();
        return result;
      } finally {
        this.pending = null;
      }
    }

    on(event, listener) {
      if (!this.listeners.has(event)) this.listeners.set(event, []);
      this.listeners.get(event).push(listener);
    }

    emit(event, detail) {
      for (const listener of this.listeners.get(event) ?? []) listener(this, detail);
    }

    handleUpdate(update) {
      if (update.docChanged) {
        for (const marker of this.markers) {
          marker.from = update.changes.mapPos(marker.from, 1);
          marker.to = update.changes.mapPos(marker.to, -1);
          if (marker.from >= marker.to) this.markers.delete(marker);
        }
        this.updateChange = true;
      }
      if (this.updateQueued || !(update.docChanged || update.selectionSet || update.focusChanged)) return;
      this.updateQueued = true;
      queueMicrotask(() => {
        this.updateQueued = false;
        if (!this.view.dom.isConnected) return;
        if (this.updateChange) {
          this.updateChange = false;
          this.emit('changes');
        }
        this.emit('cursorActivity');
      });
    }

    markText(from, to, options) {
      const marker = { from: this.indexFromPos(from), to: this.indexFromPos(to), options };
      if (this.setMarkers && marker.from < marker.to) {
        this.markers.add(marker);
        this.markerRefresh = true;
      }
      return {
        find: () => this.markers.has(marker)
          ? { from: this.posFromIndex(marker.from), to: this.posFromIndex(marker.to) }
          : undefined,
        clear: () => {
          if (this.markers.delete(marker)) this.markerRefresh = true;
        },
        changed: () => this.view.requestMeasure(),
      };
    }

    flushMarkers() {
      if (!this.markerRefresh) return;
      this.markerRefresh = false;
      const visible = [];
      const atomic = [];
      for (const { from, to, options } of this.markers) {
        const { replacedWith, collapsed, css, className } = options;
        const decoration = replacedWith || collapsed
          ? this.Decoration.replace(replacedWith ? { widget: new this.Widget(replacedWith) } : {})
          : this.Decoration.mark({ class: className, attributes: { style: css } });
        const range = decoration.range(from, to);
        visible.push(range);
        if (options.atomic || replacedWith || collapsed) atomic.push(range);
      }
      this.view.dispatch({ effects: this.setMarkers.of({
        visible: this.Decoration.set(visible, true),
        atomic: this.Decoration.set(atomic, true),
      }) });
    }

    filterEdit(transaction) {
      if (!transaction.docChanged || !this.listeners.has('beforeChange')) return transaction;
      let origin;
      if (transaction.isUserEvent('delete.cut')) origin = 'cut';
      else if (transaction.isUserEvent('delete')) origin = '+delete';
      else if (transaction.isUserEvent('input.paste')) origin = 'paste';
      else if (transaction.isUserEvent('input')) origin = '+input';
      else return transaction;

      const changes = [];
      let adjusted = false;
      transaction.changes.iterChanges((from, to, _newFrom, newTo, inserted) => {
        let change = { from, to, insert: inserted };
        this.emit('beforeChange', {
          from: this.posFromIndex(from),
          to: this.posFromIndex(to),
          text: inserted.toString().split('\n'),
          origin,
          update: (start, end, lines) => {
            adjusted = true;
            change = { from: this.indexFromPos(start), to: this.indexFromPos(end), insert: lines.join('\n') };
          },
        placeCursorAfter: () => {
          if (change) change.cursorAt = newTo;
        },
          cancel: () => {
            adjusted = true;
            change = null;
          },
        });
        if (change) changes.push(change);
      });
      if (!adjusted) return transaction;
      // Two selections may expand into the same hidden tag. Avoid applying overlapping edits.
      if (changes.some((change, i) => i > 0 && changes[i - 1].to > change.from)) return [];
      const updated = transaction.startState.changes(changes);
      const mapping = transaction.changes.invertedDesc.composeDesc(updated.desc);
      const originalSelection = transaction.newSelection;
      const EditorSelection = originalSelection.constructor;
      const selection = EditorSelection.create(originalSelection.ranges.map(range => {
        const insertion = range.empty && changes.find(change => change.cursorAt === range.head);
        if (!insertion) return range.map(mapping);
        return EditorSelection.cursor(updated.mapPos(insertion.from, -1) + insertion.insert.length);
      }), originalSelection.mainIndex);
      return {
        changes: updated,
        selection,
        effects: transaction.effects.map(effect => effect.map(mapping)).filter(Boolean),
        userEvent: transaction.annotation(transaction.constructor.userEvent),
        scrollIntoView: transaction.scrollIntoView,
      };
    }
  }

  window.__VEB_GET_CM6__ = element => {
    const view = findView(element);
    if (!view) return null;
    if (!adapters.has(view)) adapters.set(view, new CodeMirror6Adapter(view));
    return adapters.get(view);
  };
})();
