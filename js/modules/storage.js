const DB_NAME = 'ActiveRecallPWA';
const DB_VERSION = 3; // Upgraded to v3 to support multi-deck tagging (arrays)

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

            if (oldVersion < 3) {
                // In v3 we migrate `deckName` string to `decks` array for many-to-many relationship
                const wordsStore = event.target.transaction.objectStore('words');
                
                // Add the multiEntry index
                if (!wordsStore.indexNames.contains('decks')) {
                    wordsStore.createIndex('decks', 'decks', { unique: false, multiEntry: true });
                }

                // Migrate existing data
                wordsStore.openCursor().onsuccess = (e) => {
                    const cursor = e.target.result;
                    if (cursor) {
                        const word = cursor.value;
                        if (word.deckName && !word.decks) {
                            word.decks = [word.deckName];
                            delete word.deckName;
                            cursor.update(word);
                        } else if (!word.decks) {
                            word.decks = ['Default Deck'];
                        }
                        cursor.continue();
                    }
                };
            }
        };
    });
}

export function saveWord(wordId, targetDeck, imgBlob, audioBlob) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words', 'media'], 'readwrite');
        
        const wordsStore = transaction.objectStore('words');
        const mediaStore = transaction.objectStore('media');

        const deckToAssign = targetDeck || 'Default Deck';

        const getRequest = wordsStore.get(wordId);
        getRequest.onsuccess = (e) => {
            let wordData = e.target.result;
            if (!wordData) {
                // New word mapping
                wordData = {
                    wordId: wordId,
                    decks: [deckToAssign],
                    state: 0,
                    interval: 0,
                    nextReviewTime: Date.now()
                };
            } else {
                // Existing word mapping - Ensure deck is included
                if (!wordData.decks) wordData.decks = [];
                if (!wordData.decks.includes(deckToAssign)) {
                    wordData.decks.push(deckToAssign);
                }
            }
            wordsStore.put(wordData);
        };

        // If files are provided, update them. Otherwise, leave existing media intact (used in 'link' mode)
        if (imgBlob && audioBlob) {
            mediaStore.put({
                wordId: wordId,
                imgBlob: imgBlob,
                audioBlob: audioBlob
            });
        }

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
        
        let request;
        if (deckName) {
            const index = store.index('decks');
            request = index.getAll(deckName);
        } else {
            request = store.getAll();
        }
        
        request.onsuccess = () => {
            const now = Date.now();
            let dueWords = request.result.filter(word => word.nextReviewTime <= now);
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

export function resetProgress(targetDeckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readwrite');
        const store = transaction.objectStore('words');
        
        let request;
        if (targetDeckName) {
            const index = store.index('decks');
            request = index.getAll(targetDeckName);
        } else {
            request = store.getAll();
        }
        
        request.onsuccess = () => {
            const words = request.result;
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
            const decksMap = {};

            words.forEach(word => {
                const assignedDecks = word.decks && word.decks.length > 0 ? word.decks : ['Default Deck'];
                
                assignedDecks.forEach(deckStr => {
                    if (!decksMap[deckStr]) {
                        decksMap[deckStr] = { total: 0, due: 0, deckName: deckStr };
                    }
                    decksMap[deckStr].total++;
                    if (word.nextReviewTime <= Date.now()) {
                        decksMap[deckStr].due++;
                    }
                });
            });

            resolve(Object.values(decksMap));
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

export function checkDeckExists(targetDeckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readonly');
        const store = transaction.objectStore('words');
        const index = store.index('decks');
        const request = index.getKey(targetDeckName);

        request.onsuccess = () => {
            resolve(request.result !== undefined);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

// Check if a specific WORD exists globally
export function checkWordExistsGlobally(wordId) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words'], 'readonly');
        const store = transaction.objectStore('words');
        const request = store.get(wordId);

        request.onsuccess = () => {
            resolve(request.result !== undefined);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

export function deleteDeck(targetDeckName) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['words', 'media'], 'readwrite');
        const wordsStore = transaction.objectStore('words');
        const mediaStore = transaction.objectStore('media');
        const index = wordsStore.index('decks');
        
        const request = index.getAll(targetDeckName);
        
        request.onsuccess = () => {
            const words = request.result;
            words.forEach(word => {
                if (word.decks && word.decks.length > 1) {
                    // Word belongs to multiple decks, just remove this deck tag
                    word.decks = word.decks.filter(d => d !== targetDeckName);
                    wordsStore.put(word); // Update the array
                } else {
                    // Word only belongs to this deck, safely delete it fully
                    wordsStore.delete(word.wordId);
                    mediaStore.delete(word.wordId);
                }
            });
        };
        
        transaction.oncomplete = () => resolve();
        transaction.onerror = (e) => reject(e.target.error);
    });
}
