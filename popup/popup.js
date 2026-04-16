let lists = [];
let editingListId = null;
let extensionEnabled = true;
let currentTabHostname = '';

// Load lists on popup open
document.addEventListener('DOMContentLoaded', async () => {
  await loadLists();
  await loadExtensionState();
  await loadCurrentTab();
  renderLists();
  updateWhitelistButtons();
  setupEventListeners();
});

async function loadCurrentTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tabs[0]) {
    try {
      const url = new URL(tabs[0].url);
      let hostname = url.hostname;
      
      // Remove www. or any subdomain - keep only domain.tld
      const parts = hostname.split('.');
      if (parts.length > 2) {
        // Keep last two parts (domain.tld)
        hostname = parts.slice(-2).join('.');
      }
      
      currentTabHostname = hostname;
      document.getElementById('currentSite').textContent = `*.${currentTabHostname}`;
    } catch (e) {
      currentTabHostname = '';
    }
  }
}

async function loadLists() {
  const data = await chrome.storage.local.get(['lists']);
  lists = data.lists || [];
}

async function loadExtensionState() {
  const data = await chrome.storage.local.get(['extensionEnabled']);
  extensionEnabled = data.extensionEnabled !== false;
  updateMasterToggle();
}

async function saveLists() {
  await chrome.storage.local.set({ lists });
}

async function toggleExtension() {
  extensionEnabled = !extensionEnabled;
  await chrome.storage.local.set({ extensionEnabled });
  updateMasterToggle();
}

function updateMasterToggle() {
  const toggle = document.getElementById('masterToggle');
  if (extensionEnabled) {
    toggle.classList.add('active');
  } else {
    toggle.classList.remove('active');
  }
}

function renderLists() {
  const container = document.getElementById('listContainer');
  container.innerHTML = '';
  
  if (lists.length === 0) {
    container.innerHTML = '<div style="padding: 20px; text-align: center; color: #666;">No lists yet. Click "Add New List" to create one.</div>';
    return;
  }
  
  lists.forEach((list, index) => {
    const item = document.createElement('div');
    item.className = 'list-item';
    item.dataset.index = index;
    
    // Reorder buttons
    const reorderDiv = document.createElement('div');
    reorderDiv.className = 'reorder-buttons';
    
    const upBtn = document.createElement('button');
    upBtn.className = 'reorder-btn';
    upBtn.innerHTML = '▲';
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveList(index, -1);
    });
    
    const downBtn = document.createElement('button');
    downBtn.className = 'reorder-btn';
    downBtn.innerHTML = '▼';
    downBtn.disabled = index === lists.length - 1;
    downBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveList(index, 1);
    });
    
    reorderDiv.appendChild(upBtn);
    reorderDiv.appendChild(downBtn);
    
    // Left side (clickable to edit)
    const leftDiv = document.createElement('div');
    leftDiv.className = 'list-item-left';
    
    const colorDiv = document.createElement('div');
    colorDiv.className = 'color-indicator';
    colorDiv.style.backgroundColor = list.transparent ? '#fff' : list.color;
    if (list.transparent) {
      colorDiv.style.border = '2px dashed #999';
      colorDiv.title = 'Transparent blocker';
    }
    
    const info = document.createElement('div');
    info.className = 'list-info';
    
    const name = document.createElement('div');
    name.className = 'list-name';
    name.textContent = list.name;
    
    const count = document.createElement('div');
    count.className = 'list-count';
    count.textContent = `${list.words.length} word${list.words.length !== 1 ? 's' : ''}`;
    
    info.appendChild(name);
    info.appendChild(count);
    
    leftDiv.appendChild(colorDiv);
    leftDiv.appendChild(info);
    leftDiv.addEventListener('click', () => openEditPage(list.id));
    
    // Right side (controls)
    const rightDiv = document.createElement('div');
    rightDiv.className = 'list-item-right';
    
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-icon';
    deleteBtn.innerHTML = '🗑️';
    deleteBtn.title = 'Delete list';
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteListDirect(index);
    });
    
    const toggleContainer = document.createElement('div');
    toggleContainer.className = 'toggle-container';
    
    const toggle = document.createElement('div');
    toggle.className = `toggle ${list.enabled ? 'active' : ''}`;
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleList(index);
    });
    
    toggleContainer.appendChild(toggle);
    
    rightDiv.appendChild(deleteBtn);
    rightDiv.appendChild(toggleContainer);
    
    item.appendChild(reorderDiv);
    item.appendChild(leftDiv);
    item.appendChild(rightDiv);
    
    container.appendChild(item);
  });
}

function toggleList(index) {
  lists[index].enabled = !lists[index].enabled;
  saveLists();
  renderLists();
}

async function moveList(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= lists.length) return;
  
  [lists[index], lists[newIndex]] = [lists[newIndex], lists[index]];
  
  await saveLists();
  renderLists();
}

async function deleteListDirect(index) {
  const listName = lists[index].name;
  
  // Show inline confirmation
  const item = document.querySelector(`.list-item[data-index="${index}"]`);
  const originalHTML = item.innerHTML;
  
  item.innerHTML = `
    <div style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 4px;">
      <span style="flex: 1; color: #f44336; font-weight: 600;">Delete "${listName}"?</span>
      <button class="delete-button-small confirm-delete-yes">Delete</button>
      <button class="secondary-button-small confirm-delete-no">Cancel</button>
    </div>
  `;
  
  item.querySelector('.confirm-delete-yes').addEventListener('click', async () => {
    lists.splice(index, 1);
    await saveLists();
    renderLists();
  });
  
  item.querySelector('.confirm-delete-no').addEventListener('click', () => {
    item.innerHTML = originalHTML;
    renderLists();
  });
}

function openEditPage(listId) {
  let url = chrome.runtime.getURL('edit/edit.html');
  if (listId) {
    url += `?id=${listId}`;
  }
  chrome.tabs.create({ url });
  window.close();
}

async function updateWhitelistButtons() {
  if (!currentTabHostname) {
    document.getElementById('addToWhitelist').disabled = true;
    document.getElementById('removeFromWhitelist').disabled = true;
    return;
  }
  
  const data = await chrome.storage.local.get(['whitelist']);
  const whitelist = data.whitelist || ['*'];
  const pattern = `*.${currentTabHostname}`;
  const isInWhitelist = whitelist.includes(pattern);
  
  document.getElementById('addToWhitelist').disabled = isInWhitelist;
  document.getElementById('removeFromWhitelist').disabled = !isInWhitelist;
}

async function addToWhitelist() {
  if (!currentTabHostname) return;
  
  const data = await chrome.storage.local.get(['whitelist']);
  const whitelist = data.whitelist || ['*'];
  const pattern = `*.${currentTabHostname}`;
  
  if (!whitelist.includes(pattern)) {
    whitelist.push(pattern);
    await chrome.storage.local.set({ whitelist });
    updateWhitelistButtons();
  }
}

async function removeFromWhitelist() {
  if (!currentTabHostname) return;
  
  const data = await chrome.storage.local.get(['whitelist']);
  let whitelist = data.whitelist || ['*'];
  const pattern = `*.${currentTabHostname}`;
  
  // Remove both *.domain.com and exact matches
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const fullHostname = tabs[0] ? new URL(tabs[0].url).hostname : '';
  
  whitelist = whitelist.filter(w => w !== pattern && w !== fullHostname);
  
  if (whitelist.length === 0) {
    whitelist = ['*'];
  }
  
  await chrome.storage.local.set({ whitelist });
  updateWhitelistButtons();
}

function setupEventListeners() {
  document.getElementById('addList').addEventListener('click', () => openEditPage(null));
  document.getElementById('openOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
  document.getElementById('masterToggle').addEventListener('click', toggleExtension);
  document.getElementById('addToWhitelist').addEventListener('click', addToWhitelist);
  document.getElementById('removeFromWhitelist').addEventListener('click', removeFromWhitelist);
  
  // Reload lists when storage changes (e.g., after an edit is saved)
  chrome.storage.onChanged.addListener(async (changes, namespace) => {
    if (namespace === 'local' && changes.lists) {
      await loadLists();
      renderLists();
    }
    if (namespace === 'local' && changes.whitelist) {
      updateWhitelistButtons();
    }
  });
}
