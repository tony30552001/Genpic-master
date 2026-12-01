const MAX_TITLE_LENGTH = 80;
const FALLBACK_TITLE = "Pixora 影片";

/**
 * A download file name built from the video's (usually Chinese) title, with
 * characters that operating systems reject in file names removed.
 */
export const videoFileName = (title, extension, part) => {
  const base = String(title || "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TITLE_LENGTH)
    .replace(/[\s.]+$/, "") || FALLBACK_TITLE;
  return `${base}${part ? `-第${part}段` : ""}.${extension}`;
};
