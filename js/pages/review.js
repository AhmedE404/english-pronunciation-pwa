import { initDB, getDueWords, getWordMedia, updateWordProgress, resetProgress, getAllWords } from '../modules/storage.js';
import { processAnswer, processFastModeAnswer, processPracticeModeAnswer } from '../modules/activeRecall.js';

let currentDeckName = null;
let currentMode = 'longterm'; // 'fast', 'practice', or 'longterm'
let dueQueue = [];
let currentWord = null;
let failedWords = [];

// Session Tracking
let sessionStats = {
    totalWords: 0,
    correctTaps: 0,
    incorrectTaps: 0
};

const UI = {
    elements: {
        resetBtn: document.getElementById('reset-btn'),
        backLibBtn: document.getElementById('back-lib-btn'),
        // statusMsg: document.getElementById('status-message'),

        currentDeckTitle: document.getElementById('current-deck-title'),
        flashcardContainer: document.getElementById('flashcard-container'),

        emptyState: document.getElementById('empty-state'),
        doneState: document.getElementById('done-state'),

        wordImage: document.getElementById('word-image'),
        wordText: document.getElementById('word-text'),

        hearBtn: document.getElementById('hear-btn'),
        evaluationBtns: document.getElementById('evaluation-btns'),
        correctBtn: document.getElementById('correct-btn'),
        incorrectBtn: document.getElementById('incorrect-btn'),
        
        sessionReport: document.getElementById('session-report'),
        statTotal: document.getElementById('stat-total'),
        statAttempts: document.getElementById('stat-attempts'),
        statCorrect: document.getElementById('stat-correct'),
        statIncorrect: document.getElementById('stat-incorrect'),
        statAccuracy: document.getElementById('stat-accuracy'),
        
        failedContainer: document.getElementById('failed-words-container'),
        failedWordsList: document.getElementById('failed-words-list'),
        btnRetryFailed: document.getElementById('btn-retry-failed'),
        
        btnReturnLibrary: document.getElementById('btn-return-library')
    },

    currentAudioUrl: null,
    currentImageUrl: null,
    currentAudioEl: null,

    // setStatus(message) {
    //     this.elements.statusMsg.textContent = message;
    // },

    setTitle(deckName) {
        this.elements.currentDeckTitle.textContent = `Reviewing: ${deckName}`;
        this.elements.resetBtn.classList.remove('hidden');
    },

    showEmptyState() {
        this.elements.flashcardContainer.classList.add('hidden');
        this.elements.doneState.classList.add('hidden');
        this.elements.emptyState.classList.remove('hidden');
    },

    showDoneState() {
        this.elements.flashcardContainer.classList.add('hidden');
        this.elements.emptyState.classList.add('hidden');
        this.elements.sessionReport.classList.add('hidden');
        this.elements.doneState.classList.remove('hidden');
    },

    showSessionReport(stats) {
        this.elements.flashcardContainer.classList.add('hidden');
        this.elements.emptyState.classList.add('hidden');
        this.elements.doneState.classList.add('hidden');
        this.elements.sessionReport.classList.remove('hidden');

        this.elements.statTotal.textContent = stats.totalWords;
        
        const totalTaps = stats.correctTaps + stats.incorrectTaps;
        this.elements.statAttempts.textContent = totalTaps;
        this.elements.statCorrect.textContent = stats.correctTaps;
        this.elements.statIncorrect.textContent = stats.incorrectTaps;
        
        const accuracy = totalTaps === 0 ? 0 : Math.round((stats.correctTaps / totalTaps) * 100);
        this.elements.statAccuracy.textContent = `${accuracy}%`;

        if (currentMode === 'practice' && failedWords.length > 0) {
            this.elements.failedContainer.classList.remove('hidden');
            this.elements.failedWordsList.innerHTML = '';
            failedWords.forEach(word => {
                const li = document.createElement('li');
                li.textContent = word.wordId;
                this.elements.failedWordsList.appendChild(li);
            });
        } else {
            this.elements.failedContainer.classList.add('hidden');
        }
    },

    showCard(wordData, media) {
        this.elements.emptyState.classList.add('hidden');
        this.elements.doneState.classList.add('hidden');
        this.elements.flashcardContainer.classList.remove('hidden');

        this.cleanupMediaUrls();

        this.currentImageUrl = URL.createObjectURL(media.imgBlob);
        this.elements.wordImage.src = this.currentImageUrl;

        this.currentAudioUrl = URL.createObjectURL(media.audioBlob);
        this.currentAudioEl = new Audio(this.currentAudioUrl);

        this.elements.wordText.textContent = wordData.wordId;

        this.resetCardButtons();
    },

    resetCardButtons() {
        this.elements.hearBtn.classList.remove('hidden');
        this.elements.evaluationBtns.classList.add('hidden');
    },

    showEvaluationButtons() {
        this.elements.hearBtn.classList.add('hidden');
        this.elements.evaluationBtns.classList.remove('hidden');
    },

    playAudio() {
        if (this.currentAudioEl) {
            this.currentAudioEl.play().catch(e => console.error("Audio playback error", e));
        }
    },

    cleanupMediaUrls() {
        if (this.currentImageUrl) {
            URL.revokeObjectURL(this.currentImageUrl);
            this.currentImageUrl = null;
        }
        if (this.currentAudioUrl) {
            URL.revokeObjectURL(this.currentAudioUrl);
            this.currentAudioUrl = null;
        }
        if (this.currentAudioEl) {
            this.currentAudioEl.pause();
            this.currentAudioEl = null;
        }
    }
};

async function initReviewView() {
    const urlParams = new URLSearchParams(window.location.search);
    currentDeckName = urlParams.get('deck');
    currentMode = urlParams.get('mode') || 'longterm';

    if (!currentDeckName) {
        window.location.href = 'index.html';
        return;
    }

    try {
        await initDB();
        
        let titleSuffix = '';
        if (currentMode === 'fast') titleSuffix = ' (Mastery Mode)';
        if (currentMode === 'practice') titleSuffix = ' (Practice Mode)';
        UI.setTitle(currentDeckName + titleSuffix);
        
        if (currentMode === 'fast' || currentMode === 'practice') {
            const allWords = await getAllWords();
            dueQueue = allWords.filter(w => w.decks && w.decks.includes(currentDeckName));
            // Initialize tracking for this specific session
            dueQueue.forEach(w => {
                if (!w.progress) w.progress = {};
                if (!w.progress[currentDeckName]) {
                    w.progress[currentDeckName] = {};
                }
                w.progress[currentDeckName].consecutiveCorrect = 0;
                w.progress[currentDeckName].practiceMistakes = 0;
            });
            sessionStats.totalWords = dueQueue.length;
        } else {
            dueQueue = await getDueWords(currentDeckName);
            sessionStats.totalWords = dueQueue.length;
        }
        
        await loadNextDueWord();
    } catch (e) {
        console.error("Failed to initialize: " + e.message);
    }
}

async function loadNextDueWord() {
    if (!currentDeckName) return;

    if (dueQueue.length === 0) {
        if (currentMode === 'fast' || currentMode === 'practice') {
            UI.showSessionReport(sessionStats);
        } else {
            UI.showDoneState();
        }
        return;
    }

    currentWord = dueQueue[0];
    const media = await getWordMedia(currentWord.wordId);

    if (media) {
        UI.showCard(currentWord, media);
    } else {
        console.warn(`Media missing for ${currentWord.wordId}`);
        dueQueue.shift();
        loadNextDueWord();
    }
}

async function handleReview(isCorrect) {
    if (!currentWord) return;

    if (isCorrect) sessionStats.correctTaps++;
    else sessionStats.incorrectTaps++;

    if (currentMode === 'fast') {
        const targetProgress = currentWord.progress[currentDeckName] || {};
        const nextProgState = processFastModeAnswer(targetProgress, isCorrect);
        // Only update memory state locally
        currentWord.progress[currentDeckName] = nextProgState;
        
        dueQueue.shift();
        
        if ((nextProgState.consecutiveCorrect || 0) < 2) {
            dueQueue.push(currentWord);
        }
    } else if (currentMode === 'practice') {
        const targetProgress = currentWord.progress[currentDeckName] || {};
        const nextProgState = processPracticeModeAnswer(targetProgress, isCorrect);
        currentWord.progress[currentDeckName] = nextProgState;
        
        dueQueue.shift();
        
        if (nextProgState.practicePassed) {
            // Done
        } else if (nextProgState.practiceFailed) {
            failedWords.push(currentWord);
        } else {
            dueQueue.push(currentWord); // Try again later
        }
    } else {
        const targetProgress = currentWord.progress[currentDeckName] || {};
        const nextProgState = processAnswer(targetProgress, isCorrect);
        currentWord.progress[currentDeckName] = nextProgState;
        
        await updateWordProgress(currentWord);
        dueQueue = await getDueWords(currentDeckName);
    }

    await loadNextDueWord();
}

UI.elements.hearBtn.addEventListener('click', () => {
    UI.playAudio();
    UI.showEvaluationButtons();
});

UI.elements.correctBtn.addEventListener('click', () => handleReview(true));
UI.elements.incorrectBtn.addEventListener('click', () => handleReview(false));

UI.elements.resetBtn.addEventListener('click', async () => {
    if (!currentDeckName) return;

    if (confirm(`Are you sure you want to reset all progress for deck "${currentDeckName}"?`)) {
        await resetProgress(currentDeckName);
        if (currentMode === 'longterm') {
            dueQueue = await getDueWords(currentDeckName);
        }
        await loadNextDueWord();
    }
});

UI.elements.backLibBtn.addEventListener('click', () => {
    window.location.href = 'index.html';
});

UI.elements.btnReturnLibrary.addEventListener('click', () => {
    window.location.href = 'index.html';
});

UI.elements.btnRetryFailed.addEventListener('click', () => {
    // Restart session but only with failed words in practice mode
    if (failedWords.length === 0) return;
    dueQueue = [...failedWords];
    dueQueue.forEach(w => {
        if(w.progress && w.progress[currentDeckName]){
            w.progress[currentDeckName].practiceMistakes = 0; // reset mistakes allowance
        }
    });
    sessionStats.totalWords = dueQueue.length;
    sessionStats.correctTaps = 0;
    sessionStats.incorrectTaps = 0;
    failedWords = []; // clear failed tracking for the retry session
    
    // Hide report and reload UI
    UI.elements.sessionReport.classList.add('hidden');
    loadNextDueWord();
});

initReviewView();
