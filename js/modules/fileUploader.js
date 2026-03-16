import { saveWord } from './storage.js';

export async function handleFolderUpload(files, progressCallback) {
    const wordMap = new Map(); // wordName -> { deckName, imgBlob, audioBlob }

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        const parts = file.webkitRelativePath.split('/');
        
        if (parts.length >= 2) {
            const wordName = parts[parts.length - 2];
            const deckName = parts[0]; // The root folder uploaded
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
