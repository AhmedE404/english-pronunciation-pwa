import { getAllWords, getWordMedia } from './storage.js';

export async function exportDecksToZip(deckNames) {
    if (!deckNames || deckNames.length === 0) return;
    
    // JSZip is loaded globally via index.html
    const zip = new window.JSZip();
    let hasContent = false;
    
    const allWords = await getAllWords();
    const wordsToExport = allWords.filter(w => w.decks && w.decks.some(d => deckNames.includes(d)));
    
    for (const word of wordsToExport) {
        const media = await getWordMedia(word.wordId);
        if (media && media.imgBlob && media.audioBlob) {
            // Find which of the user's selected decks this word belongs to
            const applicableDecks = word.decks.filter(d => deckNames.includes(d));
            
            for (const deckStr of applicableDecks) {
                const folder = zip.folder(`${deckStr}/${word.wordId}`);
                folder.file("img.jpg", media.imgBlob);
                folder.file("vo.mp3", media.audioBlob);
                hasContent = true;
            }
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
