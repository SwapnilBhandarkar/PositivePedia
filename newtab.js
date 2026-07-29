/* ==========================================================================
   PositivePedia Extension Logic
   ========================================================================== */

// --------------------------------------------------------------------------
// 1. Cross-Platform Storage Wrapper (Supports Extension Storage & LocalStorage Fallback)
// --------------------------------------------------------------------------
const storage = {
  get: async (keys) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise((resolve) => {
        chrome.storage.local.get(keys, (res) => {
          resolve(res);
        });
      });
    } else {
      const res = {};
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const key of keyList) {
        try {
          const val = localStorage.getItem('pp_' + key);
          res[key] = val ? JSON.parse(val) : undefined;
        } catch (e) {
          console.error(`Error reading ${key} from localStorage:`, e);
          res[key] = undefined;
        }
      }
      return res;
    }
  },
  set: async (items) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise((resolve) => {
        chrome.storage.local.set(items, () => {
          resolve();
        });
      });
    } else {
      for (const [key, val] of Object.entries(items)) {
        try {
          localStorage.setItem('pp_' + key, JSON.stringify(val));
        } catch (e) {
          console.error(`Error writing ${key} to localStorage:`, e);
        }
      }
    }
  }
};

// Fallback quote in case of data loading issues
const FALLBACK_QUOTE = {
  text: "Act as if what you do makes a difference. It does.",
  author: "William James",
  genre: "inspirational"
};

// --------------------------------------------------------------------------
// 2. State & DOM References
// --------------------------------------------------------------------------
let state = {
  allGenres: [],       // Metadata for all genres from genres_meta.json
  activeGenres: [],    // Array of active genre IDs
  currentQuote: null,  // { text, author, genre }
  favorites: [],       // Array of { text, author, genre }
  updateInterval: '24_hours',
  lastUpdated: 0,
  theme: 'bg-gradient-midnight',
  font: 'font-serif'
};

// DOM Cache
const dom = {
  body: document.body,
  bgContainer: document.getElementById('bg-container'),
  quoteCard: document.getElementById('quote-card'),
  quoteGenre: document.getElementById('quote-genre'),
  quoteText: document.getElementById('quote-text'),
  quoteAuthor: document.getElementById('quote-author'),
  
  // Controls
  btnCopy: document.getElementById('btn-copy'),
  btnFavorite: document.getElementById('btn-favorite'),
  svgHeart: document.getElementById('svg-heart'),
  btnNext: document.getElementById('btn-next'),
  btnSettings: document.getElementById('btn-settings'),
  
  // Drawer
  drawer: document.getElementById('settings-drawer'),
  btnCloseDrawer: document.getElementById('btn-close-drawer'),
  selectInterval: document.getElementById('select-interval'),
  selectFont: document.getElementById('select-font'),
  selectTheme: document.getElementById('select-theme'),
  searchGenres: document.getElementById('search-genres'),
  genresGrid: document.getElementById('genres-grid'),
  btnGenresSelectAll: document.getElementById('btn-genres-select-all'),
  btnGenresReset: document.getElementById('btn-genres-reset'),
  favoritesList: document.getElementById('favorites-list'),
  
  // Toast
  toast: document.getElementById('toast')
};

// --------------------------------------------------------------------------
// 3. Core Initialization Flow
// --------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', async () => {
  await initExtension();
  setupEventListeners();
});

async function initExtension() {
  try {
    // 1. Fetch metadata file for all available genres
    const metaResponse = await fetch('quotes/genres_meta.json');
    if (!metaResponse.ok) throw new Error("Could not load genres metadata");
    state.allGenres = await metaResponse.json();
    
    // 2. Read existing settings from local storage
    const saved = await storage.get(['activeGenres', 'currentQuote', 'favorites', 'updateInterval', 'lastUpdated', 'theme', 'font']);
    
    // 3. Populate active genres (default list if first run)
    if (saved.activeGenres && saved.activeGenres.length > 0) {
      state.activeGenres = saved.activeGenres;
    } else {
      state.activeGenres = state.allGenres
        .filter(g => g.defaultActive)
        .map(g => g.id);
      await storage.set({ activeGenres: state.activeGenres });
    }
    
    // 4. Load other settings
    state.favorites = saved.favorites || [];
    state.updateInterval = saved.updateInterval || '24_hours';
    state.lastUpdated = saved.lastUpdated || 0;
    state.theme = saved.theme || 'bg-gradient-midnight';
    state.font = saved.font || 'font-serif';
    
    // Apply visual settings immediately
    applyTheme(state.theme);
    applyFont(state.font);
    
    // Synchronize settings control panel
    dom.selectInterval.value = state.updateInterval;
    dom.selectFont.value = state.font;
    dom.selectTheme.value = state.theme;
    
    // Render genres list & favorites inside drawer
    renderGenresGrid();
    renderFavoritesList();
    
    // 5. Determine if quote should rotate
    state.currentQuote = saved.currentQuote || null;
    const shouldRotate = checkShouldRotate();
    
    if (shouldRotate || !state.currentQuote) {
      await fetchNextQuote();
    } else {
      displayQuote(state.currentQuote);
    }
  } catch (error) {
    console.error("Initialization failed:", error);
    // Display fallback quote on error
    displayQuote(FALLBACK_QUOTE);
  }
}

// --------------------------------------------------------------------------
// 4. Quote Fetching & Display Logic
// --------------------------------------------------------------------------
function checkShouldRotate() {
  if (state.updateInterval === 'every_tab') return true;
  if (!state.lastUpdated) return true;
  
  const now = Date.now();
  const diffMs = now - state.lastUpdated;
  
  let intervalMs = 24 * 60 * 60 * 1000; // default 24h
  if (state.updateInterval === '1_hour') {
    intervalMs = 60 * 60 * 1000;
  } else if (state.updateInterval === '12_hours') {
    intervalMs = 12 * 60 * 60 * 1000;
  } else if (state.updateInterval === '24_hours') {
    intervalMs = 24 * 60 * 60 * 1000;
  } else if (state.updateInterval === '7_days') {
    intervalMs = 7 * 24 * 60 * 60 * 1000;
  }
  
  return diffMs >= intervalMs;
}

async function fetchNextQuote() {
  try {
    if (state.activeGenres.length === 0) {
      // Fallback: if no active genres are selected, pick from general list
      state.activeGenres = state.allGenres.filter(g => g.defaultActive).map(g => g.id);
      await storage.set({ activeGenres: state.activeGenres });
      renderGenresGrid(); // refresh UI checkboxes
    }
    
    // Pick a random genre from user's active list
    const randomGenre = state.activeGenres[Math.floor(Math.random() * state.activeGenres.length)];
    
    // Fetch quotes list for that genre
    const response = await fetch(`quotes/${randomGenre}.json`);
    if (!response.ok) throw new Error(`Could not load quotes file for ${randomGenre}`);
    
    const quotes = await response.json();
    if (!quotes || quotes.length === 0) throw new Error(`No quotes available in ${randomGenre}`);
    
    // Select a random quote
    const randomPair = quotes[Math.floor(Math.random() * quotes.length)];
    const quoteObject = {
      text: randomPair[0],
      author: randomPair[1],
      genre: randomGenre
    };
    
    state.currentQuote = quoteObject;
    state.lastUpdated = Date.now();
    
    // Save to storage
    await storage.set({
      currentQuote: state.currentQuote,
      lastUpdated: state.lastUpdated
    });
    
    displayQuote(state.currentQuote);
  } catch (error) {
    console.error("Failed to fetch next quote:", error);
    // Display fallback
    displayQuote(FALLBACK_QUOTE);
  }
}

function displayQuote(quote) {
  // Add quick animation transitions
  dom.quoteCard.classList.remove('animate-fade-in');
  void dom.quoteCard.offsetWidth; // Trigger reflow to restart animation
  dom.quoteCard.classList.add('animate-fade-in');
  
  // Inject values
  dom.quoteText.textContent = `"${quote.text}"`;
  dom.quoteAuthor.textContent = `— ${quote.author || 'Unknown'}`;
  
  // Format genre string nicely
  const genreMeta = state.allGenres.find(g => g.id === quote.genre);
  dom.quoteGenre.textContent = genreMeta ? genreMeta.name : quote.genre.toUpperCase();
  
  // Check favorited status
  updateFavoriteButtonState();
}

// --------------------------------------------------------------------------
// 5. Interface Interactions & Controls
// --------------------------------------------------------------------------
function setupEventListeners() {
  // Main page buttons
  dom.btnNext.addEventListener('click', async () => {
    // Add small rotation to the next arrow icon on click
    const svg = dom.btnNext.querySelector('.svg-icon');
    svg.style.transform = 'rotate(180deg)';
    await fetchNextQuote();
    setTimeout(() => { svg.style.transform = ''; }, 300);
  });
  
  dom.btnCopy.addEventListener('click', () => {
    if (!state.currentQuote) return;
    copyQuoteToClipboard(state.currentQuote.text, state.currentQuote.author);
  });
  
  dom.btnFavorite.addEventListener('click', () => {
    toggleFavoriteCurrent();
  });
  
  // Settings Drawer Toggle
  dom.btnSettings.addEventListener('click', () => {
    dom.drawer.classList.add('open');
  });
  
  dom.btnCloseDrawer.addEventListener('click', () => {
    dom.drawer.classList.remove('open');
  });
  
  // Close drawer if user clicks outside of it
  document.addEventListener('click', (event) => {
    if (!dom.drawer.contains(event.target) && 
        !dom.btnSettings.contains(event.target) && 
        dom.drawer.classList.contains('open')) {
      dom.drawer.classList.remove('open');
    }
  });
  
  // Form Changes
  dom.selectInterval.addEventListener('change', async (e) => {
    state.updateInterval = e.target.value;
    await storage.set({ updateInterval: state.updateInterval });
    showToast("Update interval saved!");
  });
  
  dom.selectFont.addEventListener('change', async (e) => {
    state.font = e.target.value;
    applyFont(state.font);
    await storage.set({ font: state.font });
  });
  
  dom.selectTheme.addEventListener('change', async (e) => {
    state.theme = e.target.value;
    applyTheme(state.theme);
    await storage.set({ theme: state.theme });
  });
  
  // Genre Filter Search
  dom.searchGenres.addEventListener('input', (e) => {
    filterGenresList(e.target.value.toLowerCase());
  });
  
  // Bulk Actions
  dom.btnGenresSelectAll.addEventListener('click', async () => {
    state.activeGenres = state.allGenres.map(g => g.id);
    await storage.set({ activeGenres: state.activeGenres });
    renderGenresGrid();
    showToast("All genres selected!");
  });
  
  dom.btnGenresReset.addEventListener('click', async () => {
    state.activeGenres = state.allGenres
      .filter(g => g.defaultActive)
      .map(g => g.id);
    await storage.set({ activeGenres: state.activeGenres });
    renderGenresGrid();
    showToast("Genres reset to positive defaults.");
  });
}

function applyTheme(themeClass) {
  // Clear all theme classes
  const themeClasses = [
    'bg-gradient-midnight', 
    'bg-gradient-aurora', 
    'bg-gradient-sunset', 
    'bg-gradient-pastel', 
    'bg-gradient-forest', 
    'bg-gradient-dark', 
    'bg-gradient-light'
  ];
  themeClasses.forEach(tc => dom.bgContainer.classList.remove(tc));
  
  // Apply new theme class
  dom.bgContainer.classList.add(themeClass);
  
  // Apply body modifier for light themes
  if (themeClass === 'bg-gradient-light') {
    dom.body.classList.add('theme-light');
  } else {
    dom.body.classList.remove('theme-light');
  }
}

function applyFont(fontClass) {
  // Clear all font classes
  dom.quoteText.classList.remove('font-serif', 'font-sans', 'font-mono');
  // Apply new font
  dom.quoteText.classList.add(fontClass);
}

// --------------------------------------------------------------------------
// 6. Favorites Management
// --------------------------------------------------------------------------
function updateFavoriteButtonState() {
  if (!state.currentQuote) return;
  
  const isFavorited = state.favorites.some(
    fav => fav.text === state.currentQuote.text && fav.author === state.currentQuote.author
  );
  
  if (isFavorited) {
    dom.btnFavorite.classList.add('active');
    dom.svgHeart.setAttribute('fill', 'currentColor');
  } else {
    dom.btnFavorite.classList.remove('active');
    dom.svgHeart.setAttribute('fill', 'none');
  }
}

async function toggleFavoriteCurrent() {
  if (!state.currentQuote) return;
  
  const favIdx = state.favorites.findIndex(
    fav => fav.text === state.currentQuote.text && fav.author === state.currentQuote.author
  );
  
  if (favIdx > -1) {
    // Remove
    state.favorites.splice(favIdx, 1);
    showToast("Removed from favorites");
  } else {
    // Add
    state.favorites.unshift({
      text: state.currentQuote.text,
      author: state.currentQuote.author,
      genre: state.currentQuote.genre
    });
    showToast("Added to favorites!");
  }
  
  await storage.set({ favorites: state.favorites });
  updateFavoriteButtonState();
  renderFavoritesList();
}

async function deleteFavorite(text, author) {
  const favIdx = state.favorites.findIndex(
    fav => fav.text === text && fav.author === author
  );
  
  if (favIdx > -1) {
    state.favorites.splice(favIdx, 1);
    await storage.set({ favorites: state.favorites });
    updateFavoriteButtonState();
    renderFavoritesList();
    showToast("Removed favorite");
  }
}

// --------------------------------------------------------------------------
// 7. Clipboard & Notifications
// --------------------------------------------------------------------------
function copyQuoteToClipboard(text, author) {
  const copyString = `"${text}" — ${author || 'Unknown'}`;
  
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(copyString)
      .then(() => showToast("Copied quote to clipboard!"))
      .catch(err => {
        console.error("Failed to copy quote via navigator.clipboard:", err);
        fallbackCopyText(copyString);
      });
  } else {
    fallbackCopyText(copyString);
  }
}

function fallbackCopyText(text) {
  const textArea = document.createElement("textarea");
  textArea.value = text;
  // Avoid scrolling to bottom
  textArea.style.top = "0";
  textArea.style.left = "0";
  textArea.style.position = "fixed";
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  try {
    document.execCommand('copy');
    showToast("Copied quote to clipboard!");
  } catch (err) {
    console.error("Fallback copy execution failed:", err);
    showToast("Failed to copy quote.");
  }
  document.body.removeChild(textArea);
}

let toastTimeout = null;
function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  
  if (toastTimeout) clearTimeout(toastTimeout);
  
  toastTimeout = setTimeout(() => {
    dom.toast.classList.remove('show');
  }, 2200);
}

// --------------------------------------------------------------------------
// 8. Settings Drawer Renderers
// --------------------------------------------------------------------------
function renderGenresGrid() {
  dom.genresGrid.innerHTML = '';
  
  if (state.allGenres.length === 0) {
    dom.genresGrid.innerHTML = '<div class="loading-placeholder">No categories loaded.</div>';
    return;
  }
  
  state.allGenres.forEach(genre => {
    const isChecked = state.activeGenres.includes(genre.id);
    
    const label = document.createElement('label');
    label.className = 'checkbox-container';
    label.dataset.genreId = genre.id; // for filtering
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = isChecked;
    checkbox.addEventListener('change', async (e) => {
      if (e.target.checked) {
        if (!state.activeGenres.includes(genre.id)) {
          state.activeGenres.push(genre.id);
        }
      } else {
        state.activeGenres = state.activeGenres.filter(id => id !== genre.id);
      }
      await storage.set({ activeGenres: state.activeGenres });
    });
    
    const checkmark = document.createElement('span');
    checkmark.className = 'checkmark';
    
    const labelText = document.createTextNode(` ${genre.name} (${genre.count})`);
    
    label.appendChild(checkbox);
    label.appendChild(checkmark);
    label.appendChild(labelText);
    
    dom.genresGrid.appendChild(label);
  });
}

function filterGenresList(query) {
  const items = dom.genresGrid.querySelectorAll('.checkbox-container');
  items.forEach(item => {
    const genreId = item.dataset.genreId;
    if (genreId.includes(query)) {
      item.style.display = 'flex';
    } else {
      item.style.display = 'none';
    }
  });
}

function renderFavoritesList() {
  dom.favoritesList.innerHTML = '';
  
  if (state.favorites.length === 0) {
    dom.favoritesList.innerHTML = '<p class="empty-favorites-message">Save your favorite quotes here by clicking the heart icon.</p>';
    return;
  }
  
  state.favorites.forEach(fav => {
    const item = document.createElement('div');
    item.className = 'favorite-item';
    
    const text = document.createElement('p');
    text.className = 'favorite-item-text';
    text.textContent = `"${fav.text}"`;
    
    const author = document.createElement('span');
    author.className = 'favorite-item-author';
    author.textContent = fav.author || 'Unknown';
    
    const actions = document.createElement('div');
    actions.className = 'favorite-item-actions';
    
    // Copy favorite button
    const btnCopyFav = document.createElement('button');
    btnCopyFav.className = 'favorite-action-btn copy';
    btnCopyFav.title = 'Copy Quote';
    btnCopyFav.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>`;
    btnCopyFav.addEventListener('click', () => {
      copyQuoteToClipboard(fav.text, fav.author);
    });
    
    // Delete favorite button
    const btnDeleteFav = document.createElement('button');
    btnDeleteFav.className = 'favorite-action-btn delete';
    btnDeleteFav.title = 'Delete Favorite';
    btnDeleteFav.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>`;
    btnDeleteFav.addEventListener('click', () => {
      deleteFavorite(fav.text, fav.author);
    });
    
    actions.appendChild(btnCopyFav);
    actions.appendChild(btnDeleteFav);
    
    item.appendChild(text);
    item.appendChild(author);
    item.appendChild(actions);
    
    dom.favoritesList.appendChild(item);
  });
}
