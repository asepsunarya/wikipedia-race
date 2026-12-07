import { useEffect, useState } from 'react';
import { t } from '../text/id';

const COPIED_MS = 2_000;

/** "Salin tautan" with its confirmation, and a notice when the clipboard refuses. */
export function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      setCopyFailed(false);
      setCopied(true);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className="btn btn-secondary" onClick={() => void copy()}>
          {t.lobby.copyLink}
        </button>
        <p className="text-sm font-medium text-go" aria-live="polite">
          {copied ? t.lobby.copied : ''}
        </p>
      </div>
      {copyFailed && (
        <p role="alert" className="notice mt-4">
          {t.notice.copyFailed}
        </p>
      )}
    </div>
  );
}
