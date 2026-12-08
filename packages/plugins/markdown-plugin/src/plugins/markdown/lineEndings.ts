/** CodeMirror's document, like a textarea's value, is LF-joined; a file on disk may not be. */
export const toLf = (text: string): string => text.replace(/\r\n?/g, "\n");
