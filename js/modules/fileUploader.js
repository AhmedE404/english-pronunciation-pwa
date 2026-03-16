import { saveWord, checkDeckExists, deleteDeck } from './storage.js';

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

    for (const [wordName, data] of entries) {
        if (data.imgBlob && data.audioBlob) {
            await saveWord(wordName, data.deckName, data.imgBlob, data.audioBlob);
            savedCount++;
        }
        if (progressCallback) {
            progressCallback(savedCount, totalEntries);
        }
    }
    
    return savedCount;
}
