// Track if we're currently highlighting
let isHighlighting = false;
let currentHighlights = [];

// Check if current site matches whitelist
function matchesWhitelist(hostname, whitelist) {
  return whitelist.some(pattern => {
    if (pattern === '*') return true;
    
    // Convert wildcard pattern to regex
    const regexPattern = pattern
      .replace(/\./g, '\\.')
      .replace(/\*/g, '.*');
    
    const regex = new RegExp('^' + regexPattern + '$', 'i');
    return regex.test(hostname);
  });
}

// Convert a user-supplied word/phrase pattern into a regex.
// Supports: * wildcard (matches any non-whitespace run), ^ start anchor, $ end anchor.
// Special regex characters are escaped so users cannot inject arbitrary regex.
// Returns null for patterns that are blank, too long, or produce an invalid regex.
function patternToRegex(pattern) {
  if (!pattern || pattern.length > 300) return null;

  try {
    // Escape all special regex chars except * ^ $ which we handle intentionally
    let escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

    // * becomes "any run of non-whitespace, non-punctuation characters"
    escaped = escaped.replace(/\*/g, '[^\\s\\p{P}]*');

    // ^ / $ anchors are converted to word-boundary equivalents
    const hasStart = escaped.startsWith('^');
    const hasEnd   = escaped.endsWith('$');
    if (hasStart) escaped = escaped.slice(1);
    if (hasEnd)   escaped = escaped.slice(0, -1);

    let finalPattern = escaped;
    if (hasStart) finalPattern = '(?:^|[\\s\\p{P}])' + finalPattern;
    if (hasEnd)   finalPattern = finalPattern + '(?:[\\s\\p{P}]|$)';

    return new RegExp(finalPattern, 'giu');
  } catch (e) {
    return null; // malformed pattern — skip silently
  }
}

// Remove existing highlights
function removeHighlights() {
  const highlights = document.querySelectorAll('mark.custom-highlight');
  const parentsToNormalize = new Set();
  highlights.forEach(mark => {
    const parent = mark.parentNode;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parentsToNormalize.add(parent);
  });
  parentsToNormalize.forEach(parent => parent.normalize());
  currentHighlights = [];
}

// Apply highlights
function applyHighlights(lists) {
  const enabledLists = lists.filter(list => list.enabled);
  if (enabledLists.length === 0) return;
  
  // Sort words by length (longest first) within each list
  const processedLists = enabledLists.map(list => ({
    ...list,
    sortedWords: [...list.words].sort((a, b) => b.length - a.length)
  }));
  
  // Walk through text nodes
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => {
        // Skip if parent is already a highlight or script/style
        if (node.parentElement.closest('mark.custom-highlight, script, style, noscript')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );
  
  const nodesToProcess = [];
  let node;
  while (node = walker.nextNode()) {
    nodesToProcess.push(node);
  }
  
  nodesToProcess.forEach(textNode => {
    const text = textNode.textContent;
    const matches = [];
    
    // Find all matches across all lists
    processedLists.forEach((list, listIndex) => {
      list.sortedWords.forEach(word => {
        if (!word.trim()) return;

        const regex = patternToRegex(word);
        if (!regex) return; // blank, too long, or invalid pattern

        let match;
        try {
          while ((match = regex.exec(text)) !== null) {
            matches.push({
              start: match.index,
              end: match.index + match[0].length,
              text: match[0],
              list: list,
              listIndex: listIndex
            });
          }
        } catch (e) {
          // Regex execution error (e.g. catastrophic backtracking) — skip this pattern
        }
      });
    });
    
    if (matches.length === 0) return;
    
    // Sort matches by start position
    matches.sort((a, b) => a.start - b.start);
    
    // Resolve conflicts (priority by list order, then longest match)
    const finalMatches = [];
    matches.forEach(match => {
      const overlaps = finalMatches.some(existing => 
        (match.start >= existing.start && match.start < existing.end) ||
        (match.end > existing.start && match.end <= existing.end) ||
        (match.start <= existing.start && match.end >= existing.end)
      );
      
      if (!overlaps) {
        finalMatches.push(match);
      }
    });
    
    if (finalMatches.length === 0) return;
    
    // Sort by position for fragment creation
    finalMatches.sort((a, b) => a.start - b.start);
    
    // Create document fragment with highlights
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    
    finalMatches.forEach(match => {
      // Add text before match
      if (match.start > lastIndex) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.start)));
      }
      
      // Create highlight
      const mark = document.createElement('mark');
      mark.className = 'custom-highlight';
      mark.textContent = match.text;
      
      // Apply styles
      const list = match.list;
      if (list.transparent) {
        mark.style.backgroundColor = 'transparent';
        mark.style.color = 'inherit';
      } else {
        mark.style.backgroundColor = list.color;
        mark.style.color = getContrastColor(list.color);
      }
      
      if (list.bold) mark.style.fontWeight = 'bold';
      if (list.italic) mark.style.fontStyle = 'italic';
      if (list.underline) mark.style.textDecoration = 'underline';
      
      fragment.appendChild(mark);
      lastIndex = match.end;
    });
    
    // Add remaining text
    if (lastIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    
    // Replace text node with fragment
    textNode.parentNode.replaceChild(fragment, textNode);
  });
}

// Get contrasting text color for background
function getContrastColor(hexColor) {
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? '#000000' : '#FFFFFF';
}

// Main highlighting function
async function highlightPage() {
  if (isHighlighting) return;
  if (!chrome.runtime?.id) return; // extension context invalidated
  isHighlighting = true;

  try {
    const data = await chrome.storage.local.get(['whitelist', 'lists', 'extensionEnabled']);
    const whitelist = data.whitelist || ['*'];
    const lists = data.lists || [];
    const extensionEnabled = data.extensionEnabled !== false; // Default to true
    
    // Check if extension is globally disabled
    if (!extensionEnabled) {
      removeHighlights();
      return;
    }
    
    // Check if site is whitelisted
    if (!matchesWhitelist(window.location.hostname, whitelist)) {
      removeHighlights();
      return;
    }
    
    removeHighlights();
    applyHighlights(lists);
  } catch (error) {
    if (error.message?.includes('Extension context invalidated')) {
      observer.disconnect();
    } else {
      console.error('Highlighting error:', error);
    }
  } finally {
    isHighlighting = false;
  }
}

// Debounce utility
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Create a debounced version of the highlight function
const debouncedHighlightPage = debounce(highlightPage, 300);

// Listen for messages from background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'refresh') {
    console.log('Refresh message received');
    debouncedHighlightPage();
    sendResponse({success: true});
  }
  return true;
});

// Initial highlight on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', highlightPage);
} else {
  highlightPage();
}

// Traverse siblings (and climb out of <mark> elements) collecting non-whitespace chars.
// dir: 'prev' collects from the end of preceding siblings; 'next' from the start of following ones.
function gatherChars(startNode, dir) {
  let result = '';
  let current = startNode;

  while (true) {
    let sib = dir === 'prev' ? current.previousSibling : current.nextSibling;

    if (!sib) {
      // No sibling — climb out of a highlight mark and keep going
      const parent = current.parentNode;
      if (parent && parent.nodeName === 'MARK' && parent.classList.contains('custom-highlight')) {
        current = parent;
        continue;
      }
      break;
    }

    const sibText = sib.textContent;

    if (dir === 'prev') {
      let i = sibText.length;
      let extra = '';
      while (i > 0 && !/\s/.test(sibText[i - 1])) { i--; extra = sibText[i] + extra; }
      result = extra + result;
      current = sib;
      if (i > 0) break; // hit whitespace — stop
    } else {
      let i = 0;
      let extra = '';
      while (i < sibText.length && !/\s/.test(sibText[i])) { extra += sibText[i++]; }
      result = result + extra;
      current = sib;
      if (i < sibText.length) break; // hit whitespace — stop
    }
  }

  return result;
}

// Extract the full non-whitespace token at (x, y), spanning across highlight marks.
// eventTarget: the element from the contextmenu event, used as a fallback search root.
function getWordAtPoint(x, y, eventTarget) {
  let node, offset;

  if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(x, y);
    if (!range) return '';
    node = range.startContainer;
    offset = range.startOffset;
  } else if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (!pos) return '';
    node = pos.offsetNode;
    offset = pos.offset;
  } else {
    return '';
  }

  if (!node) return '';

  // Normalize to a text node.
  // When caretRangeFromPoint returns a container element, it gives an offset that is a
  // child-node index — not a character offset. A TreeWalker from the container would
  // always find the FIRST text node (wrong link/word). Use the event target instead so
  // the walker starts inside the element the user actually clicked.
  if (node.nodeType !== Node.TEXT_NODE) {
    const searchRoot = (eventTarget && eventTarget !== document.body)
      ? (eventTarget.nodeType === Node.TEXT_NODE ? eventTarget.parentNode : eventTarget)
      : (node.childNodes[offset] ?? node);
    const walker = document.createTreeWalker(searchRoot, NodeFilter.SHOW_TEXT);
    const t = walker.nextNode();
    if (!t) return '';
    node = t;
    offset = 0;
  }

  const text = node.textContent;
  let start = offset, end = offset;
  while (start > 0 && !/\s/.test(text[start - 1])) start--;
  while (end < text.length && !/\s/.test(text[end])) end++;

  // Characters within this text node
  let left = text.slice(start, offset);
  let right = text.slice(offset, end);

  // Extend through adjacent siblings/marks if we hit a node boundary
  if (start === 0) left = gatherChars(node, 'prev') + left;
  if (end === text.length) right = right + gatherChars(node, 'next');

  return (left + right).trim();
}

// Persistent port keeps the service worker alive so messages arrive fast
let bgPort = null;

function connectToBg() {
  if (!chrome.runtime?.id) return;
  try {
    bgPort = chrome.runtime.connect({ name: 'highlight-ctx' });
    bgPort.onDisconnect.addListener(() => {
      bgPort = null;
      if (chrome.runtime?.id) setTimeout(connectToBg, 200);
    });
  } catch (e) {}
}

connectToBg();

function sendContextWord(word) {
  if (!chrome.runtime?.id) return;
  try {
    if (bgPort) {
      bgPort.postMessage({ action: 'contextWord', word });
    } else {
      chrome.runtime.sendMessage({ action: 'contextWord', word }).catch(() => {});
    }
  } catch (e) {}
}

// Pre-warm menu state while hovering so items are already correct when right-click fires
const debouncedHoverWord = debounce((x, y, target) => {
  sendContextWord(getWordAtPoint(x, y, target) || '');
}, 120);

let firstMove = true;
document.addEventListener('mousemove', (e) => {
  if (firstMove) {
    firstMove = false;
    sendContextWord(getWordAtPoint(e.clientX, e.clientY, e.target) || '');
  }
  debouncedHoverWord(e.clientX, e.clientY, e.target);
});

// Contextmenu fires a final immediate update as a last-second correction
document.addEventListener('contextmenu', (e) => {
  const word = getWordAtPoint(e.clientX, e.clientY, e.target)
    || window.getSelection()?.toString().trim()
    || '';
  sendContextWord(word);
});

// Watch for dynamic content changes (new nodes only, not character-level edits)
const observer = new MutationObserver((mutations) => {
  const hasNewContent = mutations.some(mutation =>
    mutation.addedNodes.length > 0 &&
    Array.from(mutation.addedNodes).some(n =>
      n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.TEXT_NODE
    )
  );

  if (hasNewContent) {
    debouncedHighlightPage();
  }
});

observer.observe(document.body, {
  childList: true,
  subtree: true
});
