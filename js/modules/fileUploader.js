import { saveWord, checkDeckExists, deleteDeck, checkWordExistsGlobally } from './storage.js';

function promptConflictResolution(deckName) {
    return new Promise((resolve) => {
        const modal = document.getElementById('upload-conflict-modal');
        const title = document.getElementById('conflict-modal-title');
        title.textContent = `Deck "${deckName}" Already Exists`;
        modal.classList.remove('hidden');

        const btnOverwrite = document.getElementById('btn-conflict-overwrite');
        const btnMerge = document.getElementById('btn-conflict-merge');
        const btnCancel = document.getElementById('btn-conflict-cancel');

        const cleanup = (choice) => {
            modal.classList.add('hidden');
            btnOverwrite.removeEventListener('click', onOverwrite);
            btnMerge.removeEventListener('click', onMerge);
            btnCancel.removeEventListener('click', onCancel);
            resolve(choice);
        };

        const onOverwrite = () => cleanup('overwrite');
        const onMerge = () => cleanup('merge');
        const onCancel = () => cleanup('cancel');

        btnOverwrite.addEventListener('click', onOverwrite);
        btnMerge.addEventListener('click', onMerge);
        btnCancel.addEventListener('click', onCancel);
    });
}

function promptWordConflictResolution(wordName) {
    return new Promise((resolve) => {
        const modal = document.getElementById('word-conflict-modal');
        const nameSpan = document.getElementById('word-conflict-name');
        nameSpan.textContent = wordName;
        modal.classList.remove('hidden');

        const btnLink = document.getElementById('btn-word-link');
        const btnUpdate = document.getElementById('btn-word-update');
        const btnSkip = document.getElementById('btn-word-skip');
        const chkApplyAll = document.getElementById('apply-to-all-conflicts');

        // Reset checkbox state
        chkApplyAll.checked = false;

        const cleanup = (choice) => {
            const applyToAll = chkApplyAll.checked;
            modal.classList.add('hidden');
            btnLink.removeEventListener('click', onLink);
            btnUpdate.removeEventListener('click', onUpdate);
            btnSkip.removeEventListener('click', onSkip);
            resolve({ choice, applyToAll });
        };

        const onLink = () => cleanup('link');
        const onUpdate = () => cleanup('update');
        const onSkip = () => cleanup('skip');

        btnLink.addEventListener('click', onLink);
        btnUpdate.addEventListener('click', onUpdate);
        btnSkip.addEventListener('click', onSkip);
    });
}

export async function handleFolderUpload(files, progressCallback) {
    const wordMap = new Map(); // wordName -> { deckName, imgBlob, audioBlob }
    let detectedDeckName = null;

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        const parts = file.webkitRelativePath.split('/');
        
        if (parts.length >= 2) {
            const wordName = parts[parts.length - 2];
            const deckName = parts[0]; // The root folder uploaded
            detectedDeckName = deckName;
            const fileName = parts[parts.length - 1].toLowerCase();

            if (!wordMap.has(wordName)) {
                wordMap.set(wordName, { deckName: deckName, imgBlob: null, audioBlob: null });
            }

            if (fileName.startsWith('img.')) {
                wordMap.get(wordName).imgBlob = file;
            } else if (fileName.startsWith('vo.')) {
                wordMap.get(wordName).audioBlob = file;
            }
        }
    }

    if (detectedDeckName) {
        const exists = await checkDeckExists(detectedDeckName);
        if (exists) {
            const choice = await promptConflictResolution(detectedDeckName);
            if (choice === 'cancel') {
                return 0; // Abort processing
            } else if (choice === 'overwrite') {
                await deleteDeck(detectedDeckName); // Clear old before proceeding
            }
            // 'merge' continues normally, using saveWord which acts as an upsert.
        }
    }

    let savedCount = 0;
    const entries = Array.from(wordMap.entries());
    const totalEntries = entries.length;
    
    // State to track user's bulk decision for word conflicts
    let globalConflictChoice = null;

    for (const [wordName, data] of entries) {
        if (data.imgBlob && data.audioBlob) {
            
            const wordExistsGlobally = await checkWordExistsGlobally(wordName);
            
            if (wordExistsGlobally) {
                
                let userChoice = globalConflictChoice;
                
                // If no global choice has been made, prompt the user
                if (!userChoice) {
                    const result = await promptWordConflictResolution(wordName);
                    userChoice = result.choice;
                    if (result.applyToAll) {
                        globalConflictChoice = userChoice;
                    }
                }
                
                if (userChoice === 'link') {
                    // Save but pass `null` for files so it only updates the decks array
                    await saveWord(wordName, data.deckName, null, null);
                    savedCount++;
                } else if (userChoice === 'update') {
                    // Update files and link
                    await saveWord(wordName, data.deckName, data.imgBlob, data.audioBlob);
                    savedCount++;
                }
                // skip does nothing
            } else {
                // New word, save normally
                await saveWord(wordName, data.deckName, data.imgBlob, data.audioBlob);
                savedCount++;
            }
        }
        if (progressCallback) {
            progressCallback(savedCount, totalEntries);
        }
    }
    
    return savedCount;
}
