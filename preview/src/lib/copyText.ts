import { toast } from 'sonner';

/** Copies `text` and reports the outcome in a toast. Resolves to whether it worked. */
export async function copyText(text: string, label: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    toast.error(`Could not copy ${label}`, { description: 'The browser blocked access to the clipboard.' });
    return false;
  }
  toast.success(`Copied ${label}`);
  return true;
}
