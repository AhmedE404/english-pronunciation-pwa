import { initDB, getAllWords, getDecks, saveWord, resetProgress, deleteDeck } from '../modules/storage.js';
import { handleFolderUpload } from '../modules/fileUploader.js';
import { exportDecksToZip } from '../modules/deckExporter.js';
import { initialWords } from '../modules/initData.js';

const UI = {
    elements: {
        uploadBtn: document.getElementById('upload-btn'),
        folderInput: document.getElementById('folder-input'),
        statusMsg: document.getElementById('status-message'),
        decksContainer: document.getElementById('decks-container'),
        emptyLibraryState: document.getElementById('empty-library-state'),
        
        // Bulk Actions
        bulkActionsBar: document.getElementById('bulk-actions'),
        selectAllCheckbox: document.getElementById('select-all-decks'),
        selectionCountText: document.getElementById('selection-count-text'),
        btnBulkDownload: document.getElementById('btn-bulk-download'),
        btnBulkDelete: document.getElementById('btn-bulk-delete'),

        // Modal Elements
        modeModal: document.getElementById('mode-selection-modal'),
        modalTitle: document.getElementById('modal-deck-title'),
        btnPracticeMode: document.getElementById('btn-practice-mode'),
        btnFastMode: document.getElementById('btn-fast-mode'),
        btnLongTermMode: document.getElementById('btn-long-term-mode'),
        btnCancelMode: document.getElementById('btn-cancel-mode')
    },

    currentSelectedDeck: null,

    setStatus(message) {
        this.elements.statusMsg.textContent = message;
    },

    showLibrary(decks) {
        this.elements.decksContainer.innerHTML = '';

        if (!decks || decks.length === 0) {
            this.elements.emptyLibraryState.classList.remove('hidden');
            this.elements.decksContainer.classList.add('hidden');
            this.elements.bulkActionsBar.classList.add('hidden');
            return;
        }

        this.elements.emptyLibraryState.classList.add('hidden');
        this.elements.decksContainer.classList.remove('hidden');
        this.elements.bulkActionsBar.classList.add('hidden');
        this.elements.selectAllCheckbox.checked = false;

        decks.forEach(deck => {
            const card = document.createElement('div');
            card.className = 'deck-card';
            card.innerHTML = `
                <input type="checkbox" class="deck-checkbox" data-deck="${deck.deckName}">
                <h3>${deck.deckName}</h3>
                <div class="deck-stats">
                    ${deck.due} due out of ${deck.total} words
                </div>
            `;
            
            // Handle checkbox click (stop propagation to avoid opening mode modal)
            const checkbox = card.querySelector('.deck-checkbox');
            checkbox.addEventListener('click', (e) => {
                e.stopPropagation();
                // If checking/unchecking alters select-all state, handle it here
                const allCheckboxes = Array.from(document.querySelectorAll('.deck-checkbox'));
                const allChecked = allCheckboxes.every(cb => cb.checked);
                const selectedCount = allCheckboxes.filter(cb => cb.checked).length;
                
                this.elements.selectAllCheckbox.checked = allChecked;
                this.elements.selectionCountText.textContent = selectedCount > 0 ? `${selectedCount} Selected` : 'Select All';
                
                if (selectedCount > 0) {
                    this.elements.bulkActionsBar.classList.remove('hidden');
                } else {
                    this.elements.bulkActionsBar.classList.add('hidden');
                }
            });
            
            card.addEventListener('click', () => {
                this.currentSelectedDeck = deck.deckName;
                this.elements.modalTitle.textContent = `Study: ${deck.deckName}`;
                this.elements.modeModal.classList.remove('hidden');
            });
            
            const optionsBtn = document.createElement('button');
            optionsBtn.className = 'deck-options-btn';
            optionsBtn.innerHTML = '⋮';
            optionsBtn.title = 'Deck Options';
            optionsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                // Close any existing menus
                document.querySelectorAll('.deck-options-menu').forEach(m => m.remove());
                
                const menu = document.createElement('div');
                menu.className = 'deck-options-menu';
                
                const resetBtn = document.createElement('button');
                resetBtn.textContent = 'Reset Progress';
                resetBtn.addEventListener('click', async (btnEvent) => {
                    btnEvent.stopPropagation();
                    if(confirm(`Are you sure you want to reset all progress for "${deck.deckName}"?`)) {
                        await resetProgress(deck.deckName);
                        await refreshDecks();
                    }
                    menu.remove();
                });

                const deleteBtn = document.createElement('button');
                deleteBtn.textContent = 'Delete Deck';
                deleteBtn.className = 'text-danger';
                deleteBtn.addEventListener('click', async (btnEvent) => {
                    btnEvent.stopPropagation();
                    if(confirm(`Are you sure you want to permanently delete "${deck.deckName}"? This action cannot be undone.`)) {
                        await deleteDeck(deck.deckName);
                        await refreshDecks();
                    }
                    menu.remove();
                });
                
                menu.appendChild(resetBtn);
                menu.appendChild(deleteBtn);
                card.appendChild(menu);
            });
            
            card.appendChild(optionsBtn);
            
            this.elements.decksContainer.appendChild(card);
        });
        
        // Ensure clicking outside closes the menu
        document.addEventListener('click', () => {
            document.querySelectorAll('.deck-options-menu').forEach(m => m.remove());
        });
    }
};

async function tryLoadInitialData() {
    UI.setStatus("Checking for initial ./lessons/Lesson 1...");
    let loadedCount = 0;

    for (const word of initialWords) {
        try {
            const imgRes = await fetch(`./lessons/Lesson 1/${word}/img.jpg`);
            const voRes = await fetch(`./lessons/Lesson 1/${word}/vo.mp3`);

            if (imgRes.ok && voRes.ok) {
                const imgBlob = await imgRes.blob();
                const voBlob = await voRes.blob();
                await saveWord(word, "Lesson 1", imgBlob, voBlob);
                loadedCount++;
            }
        } catch (e) {
            // Ignore missing data
        }
    }

    if (loadedCount > 0) {
        UI.setStatus(`Loaded ${loadedCount} initial words.`);
    } else {
        UI.setStatus("Database ready.");
    }
}

async function initLibraryView() {
    try {
        await initDB();
        UI.setStatus("Database ready.");

        const allWords = await getAllWords();
        if (allWords.length === 0) {
            await tryLoadInitialData();
        }

        await refreshDecks();
    } catch (e) {
        UI.setStatus("Failed to initialize database: " + e.message);
    }
}

async function refreshDecks() {
    const decks = await getDecks();
    UI.showLibrary(decks);
}

UI.elements.uploadBtn.addEventListener('click', () => {
    UI.elements.folderInput.click();
});

UI.elements.folderInput.addEventListener('change', async (event) => {
    const files = event.target.files;
    if (files.length === 0) return;

    UI.setStatus("Parsing and saving files...");

    const savedCount = await handleFolderUpload(files, (current, total) => {
        UI.setStatus(`Processed ${current}...`);
    });

    UI.setStatus(`Successfully saved ${savedCount} new complete words.`);
    event.target.value = '';
    await refreshDecks();
});

// Bulk Action Listeners
function getSelectedDecks() {
    const checkboxes = document.querySelectorAll('.deck-checkbox:checked');
    return Array.from(checkboxes).map(cb => cb.dataset.deck);
}

UI.elements.selectAllCheckbox.addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    const allCheckboxes = document.querySelectorAll('.deck-checkbox');
    
    allCheckboxes.forEach(cb => {
        cb.checked = isChecked;
    });
    
    const selectedCount = isChecked ? allCheckboxes.length : 0;
    UI.elements.selectionCountText.textContent = selectedCount > 0 ? `${selectedCount} Selected` : 'Select All';
    
    if (selectedCount > 0) {
        UI.elements.bulkActionsBar.classList.remove('hidden');
    } else {
        UI.elements.bulkActionsBar.classList.add('hidden');
    }
});

UI.elements.btnBulkDownload.addEventListener('click', async () => {
    const selected = getSelectedDecks();
    if (selected.length === 0) {
        alert("Please select at least one deck to download.");
        return;
    }
    UI.setStatus(`Exporting ${selected.length} deck(s) to ZIP...`);
    try {
        await exportDecksToZip(selected);
        UI.setStatus("Export complete.");
    } catch (e) {
        UI.setStatus("Error exporting: " + e.message);
    }
    // Uncheck select all after download
    UI.elements.selectAllCheckbox.checked = false;
    document.querySelectorAll('.deck-checkbox').forEach(cb => cb.checked = false);
    UI.elements.bulkActionsBar.classList.add('hidden');
});

UI.elements.btnBulkDelete.addEventListener('click', async () => {
    const selected = getSelectedDecks();
    if (selected.length === 0) {
        alert("Please select at least one deck to delete.");
        return;
    }
    if (confirm(`Are you sure you want to permanently delete ${selected.length} selected deck(s)?`)) {
        UI.setStatus(`Deleting ${selected.length} deck(s)...`);
        try {
            for (const deckName of selected) {
                await deleteDeck(deckName);
            }
            UI.setStatus("Deletion complete.");
            await refreshDecks();
        } catch (e) {
            UI.setStatus("Error deleting: " + e.message);
        }
    }
});

// Modal Event Listeners
UI.elements.btnCancelMode.addEventListener('click', () => {
    UI.elements.modeModal.classList.add('hidden');
    UI.currentSelectedDeck = null;
});

UI.elements.btnPracticeMode.addEventListener('click', () => {
    if (UI.currentSelectedDeck) {
        window.location.href = `review.html?deck=${encodeURIComponent(UI.currentSelectedDeck)}&mode=practice`;
    }
});

UI.elements.btnFastMode.addEventListener('click', () => {
    if (UI.currentSelectedDeck) {
        window.location.href = `review.html?deck=${encodeURIComponent(UI.currentSelectedDeck)}&mode=fast`;
    }
});

UI.elements.btnLongTermMode.addEventListener('click', () => {
    if (UI.currentSelectedDeck) {
        window.location.href = `review.html?deck=${encodeURIComponent(UI.currentSelectedDeck)}&mode=longterm`;
    }
});

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').then(registration => {
            console.log('SW registered: ', registration);
        }).catch(registrationError => {
            console.log('SW registration failed: ', registrationError);
        });
    });
}

initLibraryView();
