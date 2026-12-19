/** Trip import limits, shared by the form and the server action. */
export const MAX_TRIP_FILES = 6;
export const MAX_TRIP_PDF_BYTES = 3 * 1024 * 1024;
export const MAX_TRIP_TEXT = 20_000;
/** Text files read in the browser and added to the pasted text. */
export const TEXT_FILE_TYPES = [".txt", ".md", ".eml", ".ics", ".csv", ".json", ".html", ".htm"];
