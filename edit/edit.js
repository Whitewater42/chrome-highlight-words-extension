document.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const listId = urlParams.get('id');
  
  let lists = [];
  let editingList = null;
  
  const data = await chrome.storage.local.get('lists');
  lists = data.lists || [];
  
  if (listId) {
    editingList = lists.find(l => l.id === listId);
    document.getElementById('pageTitle').textContent = 'Edit List';
  } else {
    document.getElementById('pageTitle').textContent = 'Create New List';
  }
  
  if (editingList) {
    document.getElementById('listName').value = editingList.name;
    document.getElementById('listWords').value = editingList.words.join('\n');
    document.getElementById('listColor').value = editingList.color;
    document.getElementById('transparentCheck').checked = editingList.transparent || false;
    document.getElementById('boldCheck').checked = editingList.bold || false;
    document.getElementById('italicCheck').checked = editingList.italic || false;
    document.getElementById('underlineCheck').checked = editingList.underline || false;
    updateColorSection();
  }
  
  setupEventListeners(listId, lists);
});

function updateColorSection() {
  const isTransparent = document.getElementById('transparentCheck').checked;
  const colorSection = document.getElementById('colorSection');
  if (isTransparent) {
    colorSection.classList.add('disabled');
  } else {
    colorSection.classList.remove('disabled');
  }
}

async function saveCurrentList(listId, lists) {
  const name = document.getElementById('listName').value.trim();
  const wordsText = document.getElementById('listWords').value;
  const words = wordsText.split('\n').map(w => w.trim()).filter(w => w.length > 0);
  
  if (!name) {
    document.getElementById('listName').style.border = '2px solid red';
    setTimeout(() => {
      document.getElementById('listName').style.border = '';
    }, 2000);
    return;
  }
  if (words.length === 0) {
    document.getElementById('listWords').style.border = '2px solid red';
    setTimeout(() => {
      document.getElementById('listWords').style.border = '';
    }, 2000);
    return;
  }
  
  const listData = {
    name,
    words,
    color: document.getElementById('listColor').value,
    transparent: document.getElementById('transparentCheck').checked,
    bold: document.getElementById('boldCheck').checked,
    italic: document.getElementById('italicCheck').checked,
    underline: document.getElementById('underlineCheck').checked,
    enabled: true
  };
  
  if (listId) {
    const index = lists.findIndex(l => l.id === listId);
    if (index !== -1) {
      lists[index] = { ...lists[index], ...listData };
    }
  } else {
    listData.id = Date.now().toString();
    lists.push(listData);
  }
  
  await chrome.storage.local.set({ lists });
  
  // Add a small delay before closing to ensure save completes
  setTimeout(() => {
    window.close();
  }, 100);
}

function setupEventListeners(listId, lists) {
  document.getElementById('saveList').addEventListener('click', () => saveCurrentList(listId, lists));
  document.getElementById('cancelEdit').addEventListener('click', () => window.close());
  document.getElementById('sortWords').addEventListener('click', () => {
    const textarea = document.getElementById('listWords');
    const words = textarea.value.split('\n').map(w => w.trim()).filter(w => w.length > 0);
    words.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    textarea.value = words.join('\n');
  });
  document.getElementById('transparentCheck').addEventListener('change', updateColorSection);
  
  // Filter functionality
  document.getElementById('filterWords').addEventListener('input', (e) => {
    const filterText = e.target.value.toLowerCase();
    const textarea = document.getElementById('listWords');
    const allWords = textarea.value.split('\n');
    
    if (!filterText) {
      // Show all words when filter is empty
      textarea.value = allWords.join('\n');
      return;
    }
    
    // Filter and display matching words
    const filtered = allWords.filter(word => 
      word.toLowerCase().includes(filterText)
    );
    
    textarea.value = filtered.join('\n');
    
    // Store original list so we can restore it
    if (!textarea.dataset.originalWords) {
      textarea.dataset.originalWords = allWords.join('\n');
    }
  });
  
  // Restore original list when filter is cleared
  document.getElementById('filterWords').addEventListener('blur', (e) => {
    const textarea = document.getElementById('listWords');
    if (!e.target.value && textarea.dataset.originalWords) {
      textarea.value = textarea.dataset.originalWords;
      delete textarea.dataset.originalWords;
    }
  });
}
