const DB_NAME = 'ActiveRecallPWA';
const DB_VERSION = 2; // Upgraded for deck architecture

let db;

export function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = (event) => {
            console.error('IndexedDB Error:', event.target.error);
            reject(event.target.error);
        };

        request.onsuccess = (event) => {
            db = event.target.result;
            resolve(db);
        };

        request.onupgradeneeded = (event) => {
            db = event.target.result;
            const oldVersion = event.oldVersion;

            if (oldVersion < 1) {
                if (!db.objectStoreNames.contains('words')) {
                    db.createObjectStore('words', { keyPath: 'wordId' });
                }
                if (!db.objectStoreNames.contains('media')) {
                    db.createObjectStore('media', { keyPath: 'wordId' });
                }
            }
            
            if (oldVersion < 2) {
                // In v2 we ensure deckName exists as an index
                const wordsStore = event.target.transaction.objectStore('words');
                if (!wordsStore.indexNames.contains('deckName')) {
                    wordsStore.createIndex('deckName', 'deckName', { unique: false });
                }
            }
        };
    });
}

export function saveWord(wordId, deckName, imgBlob, audioBlob) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words', 'media'], 'readwrite');
        
        const wordsStore = transaction.objectStore('words');
        const mediaStore = transaction.objectStore('media');

        const newWordData = {
            wordId: wordId,
            deckName: deckName || 'Default Deck',  // Added deckName
            state: 0,
            interval: 0,
            nextReviewTime: Date.now()
        };

        const getRequest = wordsStore.get(wordId);
        getRequest.onsuccess = (e) => {
            if (!e.target.result) {
                wordsStore.put(newWordData);
            }
        };

        mediaStore.put({
            wordId: wordId,
            imgBlob: imgBlob,
            audioBlob: audioBlob
        });

        transaction.oncomplete = () => resolve();
        transaction.onerror = (e) => reject(e.target.error);
    });
}

export function getAllWords() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readonly');
        const store = transaction.objectStore('words');
        const request = store.getAll();
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = (e) => reject(e.target.error);
    });
}

export function getDueWords(deckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readonly');
        const store = transaction.objectStore('words');
        const request = store.getAll();
        
        request.onsuccess = () => {
            const now = Date.now();
            let dueWords = request.result.filter(word => word.nextReviewTime <= now);
            if (deckName) {
                dueWords = dueWords.filter(word => word.deckName === deckName);
            }
            dueWords.sort((a, b) => a.nextReviewTime - b.nextReviewTime);
            resolve(dueWords);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

export function getWordMedia(wordId) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['media'], 'readonly');
        const store = transaction.objectStore('media');
        const request = store.get(wordId);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = (e) => reject(e.target.error);
    });
}

export function updateWordProgress(wordData) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readwrite');
        const store = transaction.objectStore('words');
        const request = store.put(wordData);
        
        request.onsuccess = () => resolve();
        request.onerror = (e) => reject(e.target.error);
    });
}

export function resetProgress(deckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readwrite');
        const store = transaction.objectStore('words');
        const request = store.getAll();
        
        request.onsuccess = () => {
            let words = request.result;
            if (deckName) {
                words = words.filter(w => w.deckName === deckName);
            }

            const updatePromises = [];
            words.forEach(word => {
                word.state = 0;
                word.interval = 0;
                word.nextReviewTime = Date.now();
                updatePromises.push(new Promise((res, rej) => {
                    const req = store.put(word);
                    req.onsuccess = res;
                    req.onerror = rej;
                }));
            });
            Promise.all(updatePromises).then(resolve).catch(reject);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

export function getDecks() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readonly');
        const store = transaction.objectStore('words');
        const request = store.getAll();

        request.onsuccess = () => {
            const words = request.result;
            const decks = {};

            words.forEach(word => {
                const deck = word.deckName || 'Default Deck';
                if (!decks[deck]) {
                    decks[deck] = { total: 0, due: 0, deckName: deck };
                }
                decks[deck].total++;
                if (word.nextReviewTime <= Date.now()) {
                    decks[deck].due++;
                }
            });

            resolve(Object.values(decks));
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

export function checkDeckExists(deckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readonly');
        const store = transaction.objectStore('words');
        const index = store.index('deckName');
        const request = index.getKey(deckName);

        request.onsuccess = () => {
            resolve(request.result !== undefined);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

export function deleteDeck(deckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words', 'media'], 'readwrite');
        const wordsStore = transaction.objectStore('words');
        const mediaStore = transaction.objectStore('media');
        const index = wordsStore.index('deckName');
        
        const request = index.getAllKeys(deckName);
        
        request.onsuccess = () => {
            const keys = request.result;
            keys.forEach(key => {
                wordsStore.delete(key);
                mediaStore.delete(key);
            });
        };
        
        transaction.oncomplete = () => resolve();
        transaction.onerror = (e) => reject(e.target.error);
    });
}
