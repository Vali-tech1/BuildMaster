// Messaging apps can include invisible direction marks and non-breaking spaces.
export function parseInvitationCode(text: string): string | null {
  const value = text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .trim()
    .replace(/^[\s\S]*?BuildMaster\s*·\s*Ekipi\s*→\s*Bashkohu me kod\s*/i, "")
    .replace(/^Kodi(?: i ftes[ëe]s)?\s*:\s*/i, "")
    .trim();
  if (/^[a-f0-9]{64}$/i.test(value)) return value.toLowerCase();
  const short = value.replace(/\s/g, "").toUpperCase();
  if (
    /^[A-HJ-NP-Z2-9]{5}$/.test(short) &&
    /[A-Z]/.test(short) &&
    /[2-9]/.test(short)
  ) {
    return short;
  }
  return null;
}

// Pasting and typing are edits. Only “Prano ftesën” requires a valid code.
export function invitationInputValue(text: string): string {
  return parseInvitationCode(text) ?? text;
}
