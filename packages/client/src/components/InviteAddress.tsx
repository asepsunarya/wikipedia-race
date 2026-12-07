/** The address cut after each slash and before the query, so a line never breaks inside a word. */
export function addressParts(url: string): string[] {
  return url.match(/[^/?]*\/+|\?[^?]*|[^/?]+/g) ?? [url];
}

/** An invite address that wraps only between its parts, unless one part is wider than the line. */
export function InviteAddress({ url }: { url: string }) {
  return (
    <>
      {addressParts(url).map((part, index) => (
        <span key={index} className="address-part">
          {part}
        </span>
      ))}
    </>
  );
}
