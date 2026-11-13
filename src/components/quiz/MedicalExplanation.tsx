interface Props {
  text: string;
  className?: string;
}

/** Arabic explanations stay RTL even when a medical name is their first word.
 * Legacy English explanations retain automatic direction. No text is rewritten.
 */
export default function MedicalExplanation({ text, className = '' }: Props) {
  const arabic = /\p{Script=Arabic}/u.test(text);
  const parts = arabic ? text.split(/([A-Za-z][A-Za-z0-9]*(?:[ /+\-][A-Za-z0-9]+)*)/g) : [text];
  return (
    <p
      dir={arabic ? 'rtl' : 'auto'}
      lang={arabic ? 'ar' : undefined}
      className={`medical-copy whitespace-pre-line ${className}`}
    >
      {parts.map((part, i) =>
        arabic && i % 2 ? (
          <bdi key={i} dir="ltr">
            {part}
          </bdi>
        ) : (
          part
        ),
      )}
    </p>
  );
}
