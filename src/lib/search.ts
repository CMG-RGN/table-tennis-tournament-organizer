const plain: Record<string, string> = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };
const fold = (s: string) => s.toLocaleLowerCase('tr').replace(/[ığüşöçâîû]/g, (c) => plain[c]);
/** Ignores case and Turkish letters: "isik" and "ışık" both find "Işık". */
export const matches = (name: string, query: string) => fold(query).split(/\s+/).every((word) => fold(name).includes(word));
