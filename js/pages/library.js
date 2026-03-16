import { initDB, getAllWords, getDecks, saveWord } from '../modules/storage.js';
import { handleFolderUpload } from '../modules/fileUploader.js';
import { initialWords } from '../modules/initData.js';

const UI = {
    elements: {
        uploadBtn: document.getElementById('upload-btn'),
        folderInput: document.getElementById('folder-input'),
        statusMsg: document.getElementById('status-message'),
        decksContainer: document.getElementById('decks-container'),
        emptyLibraryState: document.getElementById('empty-library-state'),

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
            return;
        }

        this.elements.emptyLibraryState.classList.add('hidden');
        this.elements.decksContainer.classList.remove('hidden');

        decks.forEach(deck => {
            const card = document.createElement('div');
            card.className = 'deck-card';
            card.innerHTML = `
                <h3>${deck.deckName}</h3>
                <div class="deck-stats">
                    ${deck.due} due out of ${deck.total} words
                </div>
            `;
            card.addEventListener('click', () => {
                this.currentSelectedDeck = deck.deckName;
                this.elements.modalTitle.textContent = `Study: ${deck.deckName}`;
                this.elements.modeModal.classList.remove('hidden');
            });
            this.elements.decksContainer.appendChild(card);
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
