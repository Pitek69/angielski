// Clipboard, download and file reading wrappers.

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall back below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Trigger a file download. Returns false if the browser refused. */
export function downloadText(filename: string, text: string, mime = 'application/json'): boolean {
  try {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}

export async function readFileText(file: File, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  if (file.size > maxBytes) return { ok: false, error: `Plik jest za duży (${Math.round(file.size / 1024)} KB).` };
  try {
    return { ok: true, text: await file.text() };
  } catch {
    return { ok: false, error: 'Nie udało się odczytać pliku.' };
  }
}
