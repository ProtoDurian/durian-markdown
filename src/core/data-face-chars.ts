// The characters beyond ASCII the data face's width table holds (Latin-1, and the dashes, quotes, arrows and signs data text uses; the ones the
// face lacks are drawn by a fallback font and measured as drawn), and the weights the data text uses (the face is variable: only these are drawn).
export const DATA_MORE = String.fromCharCode(160) + "¡¢£¤¥¦§¨©ª«¬\u00ad®¯°±²³´µ¶·¸¹º»¼½¾¿×÷–—‘’“”•…′″←↑→↓↔−≈≠≤≥∞▲▼✓✗€™";
export const DATA_WEIGHTS = [400, 500, 600];
