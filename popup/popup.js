document.addEventListener('DOMContentLoaded', () => {
  const shortcutOptions = [...document.querySelectorAll('.shortcut-option')];
  const shortcutLabel = document.getElementById('shortcut-preview-label');
  const shortcutKeys = document.getElementById('shortcut-preview-keys');
  const isMac = /Mac/.test(navigator.platform);
  let pinnedShortcut = null;
  let hoveredShortcut = null;
  let displayedShortcut = null;

  function showShortcut(option = shortcutOptions[0]) {
    const current = pinnedShortcut ?? option;
    if (current === displayedShortcut) return;
    displayedShortcut = current;
    shortcutLabel.textContent = current.dataset.label ?? current.textContent.trim();
    shortcutKeys.textContent = isMac ? current.dataset.macKeys : current.dataset.keys;
  }

  for (const option of shortcutOptions) {
    option.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      hoveredShortcut = option;
      showShortcut(option);
    });
    option.addEventListener('pointerleave', () => {
      if (hoveredShortcut !== option) return;
      hoveredShortcut = null;
      const focused = document.activeElement;
      showShortcut(shortcutOptions.includes(focused) ? focused : undefined);
    });
    option.addEventListener('focus', () => showShortcut(option));
    option.addEventListener('blur', (event) => {
      if (!shortcutOptions.includes(event.relatedTarget)) showShortcut(hoveredShortcut ?? undefined);
    });
    option.addEventListener('click', () => {
      const unpin = pinnedShortcut === option;
      pinnedShortcut?.setAttribute('aria-pressed', 'false');
      pinnedShortcut = unpin ? null : option;
      pinnedShortcut?.setAttribute('aria-pressed', 'true');
      showShortcut(option);
    });
  }
  showShortcut();

  const toggleClean = document.getElementById('toggle-clean');
  const toggleFloating = document.getElementById('toggle-floating');
  const toggleStatus = document.getElementById('toggle-status');
  const btnOpenVelog = document.getElementById('btn-open-velog');

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(['cleanMode', 'floatingToolbar', 'statusBar'], (res) => {
      if (typeof res.cleanMode === 'boolean') {
        toggleClean.checked = res.cleanMode;
      }
      if (typeof res.floatingToolbar === 'boolean') {
        toggleFloating.checked = res.floatingToolbar;
      }
      if (typeof res.statusBar === 'boolean') {
        toggleStatus.checked = res.statusBar;
      }
    });

    toggleClean.addEventListener('change', () => {
      chrome.storage.local.set({ cleanMode: toggleClean.checked });
    });

    toggleFloating.addEventListener('change', () => {
      chrome.storage.local.set({ floatingToolbar: toggleFloating.checked });
    });

    toggleStatus.addEventListener('change', () => {
      chrome.storage.local.set({ statusBar: toggleStatus.checked });
    });
  }

  btnOpenVelog.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.create({ url: 'https://velog.io/write' });
    } else {
      window.open('https://velog.io/write', '_blank');
    }
  });
});
