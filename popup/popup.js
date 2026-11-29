document.addEventListener('DOMContentLoaded', () => {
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
