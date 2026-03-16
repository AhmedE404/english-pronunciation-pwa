import { getAllWords, getWordMedia } from './storage.js';

export async function exportDecksToZip(deckNames) {
    if (!deckNames || deckNames.length === 0) return;
    
    // JSZip is loaded globally via index.html
    const zip = new window.JSZip();
    let hasContent = false;
    
    const allWords = await getAllWords();
    const wordsToExport = allWords.filter(w => deckNames.includes(w.deckName));
    
    for (const word of wordsToExport) {
        const media = await getWordMedia(word.wordId);
        if (media && media.imgBlob && media.audioBlob) {
            const folder = zip.folder(`${word.deckName}/${word.wordId}`);
            folder.file("img.jpg", media.imgBlob);
            folder.file("vo.mp3", media.audioBlob);
            hasContent = true;
        }
    }
    
    if (!hasContent) {
        alert("Selected decks contain no valid media files to export.");
        return;
    }
    
    const content = await zip.generateAsync({ type: "blob" });
    
    const url = URL.createObjectURL(content);
    const a = document.createElement("a");
    a.href = url;
    a.download = deckNames.length === 1 ? `${deckNames[0]}.zip` : "ActiveRecall_Decks.zip";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
