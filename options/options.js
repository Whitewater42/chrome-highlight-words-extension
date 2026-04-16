document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  setupEventListeners();
});

async function loadSettings() {
  const data = await chrome.storage.local.get(['whitelist']);
  const whitelist = data.whitelist || ['*'];
  
  document.getElementById('whitelist').value = whitelist.join('\n');
}

async function saveSettings() {
  const whitelistText = document.getElementById('whitelist').value;
  const whitelist = whitelistText.split('\n')
    .map(w => w.trim())
    .filter(w => w.length > 0);
  
  if (whitelist.length === 0) {
    showStatus('Whitelist cannot be empty. Using * (all sites) as default.', 'error');
    whitelist.push('*');
  }
  
  try {
    await chrome.storage.local.set({ whitelist });
    showStatus('Settings saved successfully!', 'success');
  } catch (error) {
    showStatus('Error saving settings: ' + error.message, 'error');
  }
}

function showStatus(message, type) {
  const status = document.getElementById('saveStatus');
  status.textContent = message;
  status.className = `save-status ${type}`;
  
  setTimeout(() => {
    status.textContent = '';
    status.className = 'save-status';
  }, 3000);
}

function sortWhitelist() {
  const textarea = document.getElementById('whitelist');
  const lines = textarea.value.split('\n')
    .map(w => w.trim())
    .filter(w => w.length > 0);
  
  lines.sort((a, b) => {
    // Put * first
    if (a === '*') return -1;
    if (b === '*') return 1;
    return a.localeCompare(b, undefined, { sensitivity: 'base' });
  });
  
  textarea.value = lines.join('\n');
}

async function exportData() {
  const data = await chrome.storage.local.get(['whitelist', 'lists']);
  const exportData = {
    whitelist: data.whitelist || ['*'],
    lists: data.lists || [],
    exportDate: new Date().toISOString()
  };
  
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `highlighter-backup-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  
  showStatus('Data exported successfully!', 'success');
}

function importData() {
  document.getElementById('importFile').click();
}

async function handleImport(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    
    if (!data.whitelist || !Array.isArray(data.lists)) {
      throw new Error('Invalid backup file format');
    }
    
    if (!confirm('This will replace all your current lists and settings. Continue?')) {
      return;
    }
    
    await chrome.storage.local.set({
      whitelist: data.whitelist,
      lists: data.lists
    });
    
    await loadSettings();
    showStatus('Data imported successfully!', 'success');
    
  } catch (error) {
    showStatus('Error importing data: ' + error.message, 'error');
  }
  
  // Reset file input
  event.target.value = '';
}

function setupEventListeners() {
  document.getElementById('saveSettings').addEventListener('click', saveSettings);
  document.getElementById('sortWhitelist').addEventListener('click', sortWhitelist);
  document.getElementById('exportData').addEventListener('click', exportData);
  document.getElementById('importData').addEventListener('click', importData);
  document.getElementById('importFile').addEventListener('change', handleImport);
}
