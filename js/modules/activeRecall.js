export function processAnswer(wordData, isCorrect) {
    const nextData = { ...wordData };
    
    if (!isCorrect) {
        nextData.state = 0;
        nextData.interval = 1; // 1 minute
    } else {
        if (nextData.state === 0) {
            nextData.state = 1;
            nextData.interval = 60 * 24; // 1 day in minutes
        } else {
            nextData.interval = (nextData.interval || (60 * 24)) * 2;
        }
    }

    nextData.nextReviewTime = Date.now() + (nextData.interval * 60 * 1000);
    return nextData;
}

export function processFastModeAnswer(wordData, isCorrect) {
    const nextData = { ...wordData };
    
    // In fast mode, we don't change nextReviewTime or interval permanently.
    // We only track consecutive correct answers for the current session.
    if (!nextData.consecutiveCorrect) {
        nextData.consecutiveCorrect = 0;
    }
    
    if (isCorrect) {
        nextData.consecutiveCorrect += 1;
    } else {
        nextData.consecutiveCorrect = 0;
    }
    
    return nextData;
}

export function processPracticeModeAnswer(wordData, isCorrect) {
    const nextData = { ...wordData };
    
    if (!nextData.practiceMistakes) {
        nextData.practiceMistakes = 0;
    }
    
    if (isCorrect) {
        nextData.practicePassed = true;
    } else {
        nextData.practicePassed = false;
        nextData.practiceMistakes += 1;
        if (nextData.practiceMistakes >= 3) {
            nextData.practiceFailed = true;
        }
    }
    
    return nextData;
}
