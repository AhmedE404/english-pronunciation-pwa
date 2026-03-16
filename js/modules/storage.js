const DB_NAME = 'ActiveRecallPWA';
const DB_VERSION = 4; // Upgraded to v4 to separate progress per deck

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

            if (oldVersion < 4) {
                // In v4 we move global progress to a per-deck progress object
                const wordsStore = event.target.transaction.objectStore('words');
                
                wordsStore.openCursor().onsuccess = (e) => {
                    const cursor = e.target.result;
                    if (cursor) {
                        const word = cursor.value;
                        if (!word.progress) {
                            word.progress = {};
                            const assignedDecks = word.decks || ['Default Deck'];
                            
                            assignedDecks.forEach(deckStr => {
                                word.progress[deckStr] = {
                                    state: word.state || 0,
                                    interval: word.interval || 0,
                                    nextReviewTime: word.nextReviewTime || Date.now(),
                                    consecutiveCorrect: word.consecutiveCorrect || 0,
                                    practiceMistakes: word.practiceMistakes || 0,
                                    practicePassed: word.practicePassed || false,
                                    practiceFailed: word.practiceFailed || false
                                };
                            });
                            
                            // Cleanup old root properties
                            delete word.state;
                            delete word.interval;
                            delete word.nextReviewTime;
                            delete word.consecutiveCorrect;
                            delete word.practiceMistakes;
                            delete word.practicePassed;
                            delete word.practiceFailed;
                            
                            cursor.update(word);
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
                    progress: {}
                };
            } else {
                // Existing word mapping - Ensure deck is included
                if (!wordData.decks) wordData.decks = [];
                if (!wordData.decks.includes(deckToAssign)) {
                    wordData.decks.push(deckToAssign);
                }
                if (!wordData.progress) wordData.progress = {};
            }
            
            // Initialize progress for this specific deck if it doesn't exist
            if (!wordData.progress[deckToAssign]) {
                wordData.progress[deckToAssign] = {
                    state: 0,
                    interval: 0,
                    nextReviewTime: Date.now()
                };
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
        
        // Always require a deckName now because progress is per deck
        if (!deckName) {
            reject(new Error("deckName is required to fetch due words"));
            return;
        }

        const index = store.index('decks');
        const request = index.getAll(deckName);
        
        request.onsuccess = () => {
            const now = Date.now();
            let dueWords = request.result.filter(word => {
                const prog = word.progress && word.progress[deckName];
                return prog && prog.nextReviewTime <= now;
            });
            dueWords.sort((a, b) => {
                const progA = a.progress[deckName].nextReviewTime;
                const progB = b.progress[deckName].nextReviewTime;
                return progA - progB;
            });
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
        if (!targetDeckName) {
            reject(new Error("targetDeckName is required for reset progress"));
            return;
        }

        const transaction = db.transaction(['words'], 'readwrite');
        const store = transaction.objectStore('words');
        const index = store.index('decks');
        const request = index.getAll(targetDeckName);
        
        request.onsuccess = () => {
            const words = request.result;
            const updatePromises = [];
            words.forEach(word => {
                if (word.progress && word.progress[targetDeckName]) {
                    word.progress[targetDeckName] = {
                        state: 0,
                        interval: 0,
                        nextReviewTime: Date.now()
                    };
                    updatePromises.push(new Promise((res, rej) => {
                        const req = store.put(word);
                        req.onsuccess = res;
                        req.onerror = rej;
                    }));
                }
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
                    
                    const prog = word.progress && word.progress[deckStr];
                    if (prog && prog.nextReviewTime <= Date.now()) {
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
                    // Word belongs to multiple decks, just remove this deck tag and its specific progress
                    word.decks = word.decks.filter(d => d !== targetDeckName);
                    if (word.progress && word.progress[targetDeckName]) {
                        delete word.progress[targetDeckName];
                    }
                    wordsStore.put(word); // Update the array and progress object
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
