// Full word captured from the last contextmenu event
let contextWord = '';

// Build context menu items from current lists (2 items per list)
async function buildContextMenus() {
  const data = await chrome.storage.local.get(['lists']);
  const lists = data.lists || [];

  await new Promise(resolve => chrome.contextMenus.removeAll(resolve));

  if (lists.length === 0) return;

  chrome.contextMenus.create({
    id: 'highlighter-parent',
    title: 'Custom Highlighter',
    visible: false,
    contexts: ['all']
  });

  lists.forEach(list => {
    chrome.contextMenus.create({
      id: `action-${list.id}`,
      parentId: 'highlighter-parent',
      title: `Add to "${list.name}"`,
      visible: false,
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: `remove-partial-${list.id}`,
      parentId: 'highlighter-parent',
      title: `Remove from "${list.name}"`,
      visible: false,
      contexts: ['all']
    });
  });
}

// Update menu titles and visibility for the right-clicked word.
// For each list: one item for the full word (add/remove), plus an optional item
// to remove any list word that is a substring of the full word (e.g. "prison" inside "male.prisoner").
async function updateMenuTitles(word) {
  const data = await chrome.storage.local.get(['lists']);
  const lists = data.lists || [];

  // No word — hide everything including parent
  if (!word) {
    chrome.contextMenus.update('highlighter-parent', { visible: false });
    for (const list of lists) {
      chrome.contextMenus.update(`action-${list.id}`, { visible: false });
      chrome.contextMenus.update(`remove-partial-${list.id}`, { visible: false });
    }
    return;
  }

  chrome.contextMenus.update('highlighter-parent', { visible: true });

  const wordLower = word.toLowerCase();

  for (const list of lists) {
    const fullInList = list.words.some(w => w.toLowerCase() === wordLower);

    // Longest list word that is a proper substring of the full word
    const subMatch = list.words
      .filter(w => {
        const wl = w.toLowerCase();
        return wl !== wordLower && wordLower.includes(wl);
      })
      .sort((a, b) => b.length - a.length)[0] || null;

    chrome.contextMenus.update(`action-${list.id}`, {
      title: fullInList
        ? `Remove "${word}" from ${list.name}`
        : `Add "${word}" to ${list.name}`,
      visible: true
    });

    const partialUpdate = { visible: !!subMatch && !fullInList };
    if (subMatch) partialUpdate.title = `Remove "${subMatch}" from ${list.name}`;
    chrome.contextMenus.update(`remove-partial-${list.id}`, partialUpdate);
  }
}

// Persistent port from content scripts — keeps SW alive and delivers word updates fast
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'highlight-ctx') return;
  port.onMessage.addListener(async (msg) => {
    if (msg.action === 'contextWord') {
      contextWord = msg.word || '';
      chrome.storage.session.set({ contextWord });
      await updateMenuTitles(contextWord);
    }
  });
});

// Handle context menu item clicks
if (chrome.contextMenus?.onClicked) chrome.contextMenus.onClicked.addListener(async (info) => {
  const data = await chrome.storage.local.get(['lists']);
  const lists = data.lists || [];

  if (info.menuItemId.startsWith('action-')) {
    const listId = info.menuItemId.slice(7);
    const list = lists.find(l => l.id === listId);
    if (!list || !contextWord) return;

    const inList = list.words.some(w => w.toLowerCase() === contextWord.toLowerCase());
    if (inList) {
      list.words = list.words.filter(w => w.toLowerCase() !== contextWord.toLowerCase());
    } else {
      list.words.push(contextWord);
    }
    await chrome.storage.local.set({ lists });

  } else if (info.menuItemId.startsWith('remove-partial-')) {
    const listId = info.menuItemId.slice(15);
    const list = lists.find(l => l.id === listId);
    if (!list || !contextWord) return;

    const wordLower = contextWord.toLowerCase();
    const subMatch = list.words
      .filter(w => {
        const wl = w.toLowerCase();
        return wl !== wordLower && wordLower.includes(wl);
      })
      .sort((a, b) => b.length - a.length)[0];

    if (subMatch) {
      list.words = list.words.filter(w => w.toLowerCase() !== subMatch.toLowerCase());
      await chrome.storage.local.set({ lists });
    }
  }
});

// Initialize default storage
chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(['whitelist', 'lists', 'extensionEnabled']);

  if (!data.whitelist) {
    await chrome.storage.local.set({ whitelist: ['*'] });
  }

  if (!data.lists) {
    await chrome.storage.local.set({
      lists: [
        {
          id: Date.now().toString(),
          name: 'Example List',
          color: '#FFFF00',
          transparent: false,
          bold: false,
          italic: false,
          underline: false,
          fontSizeIncrease: 0,
          enabled: true,
          words: ['example', 'test']
        }
      ]
    });
  }

  if (data.extensionEnabled === undefined) {
    await chrome.storage.local.set({ extensionEnabled: true });
  }

  await buildContextMenus();
});

// Listen for storage changes and notify the active tab
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'local') {
    const needsRefresh = changes.lists || changes.whitelist || changes.extensionEnabled;

    if (needsRefresh) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
          chrome.tabs.sendMessage(tabs[0].id, { action: 'refresh' }).catch((err) => {
            console.log('Could not send to active tab', tabs[0].id, err.message);
          });
        }
      });
    }

    // Rebuild menus whenever the list structure changes (new list added/removed)
    if (changes.lists) {
      buildContextMenus();
    }
  }
});

// Handle messages from content script or popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getData') {
    chrome.storage.local.get(['whitelist', 'lists'], (data) => {
      sendResponse(data);
    });
    return true;
  }

  if (request.action === 'contextWord') {
    contextWord = request.word || '';
    chrome.storage.session.set({ contextWord });
    updateMenuTitles(contextWord);
    sendResponse({ success: true });
    return true;
  }
});

// Rebuild menus and restore last word each time the service worker activates
chrome.storage.session.get(['contextWord'], (data) => {
  if (data.contextWord) contextWord = data.contextWord;
});
buildContextMenus();
