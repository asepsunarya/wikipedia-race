import { useSession } from '../state/store';

/** The latest refusal from the server, for the host at the big screen. */
export function PresenterNotice({ className }: { className: string }) {
  const notice = useSession((s) => s.notice);
  if (notice === null) return null;
  return (
    <p role="alert" className={`notice ${className}`}>
      {notice}
    </p>
  );
}
