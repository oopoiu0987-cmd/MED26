interface Props {
  text: string;
  className?: string;
}

/** Keep Arabic lines RTL and English lines LTR without rewriting medical text. */
export default function MedicalExplanation({ text, className = '' }: Props) {
  const lines = text.split('\n');
  return (
    <p className={`medical-copy ${className}`}>
      {lines.map((line, index) => {
        const arabic = /\p{Script=Arabic}/u.test(line);
        const parts = arabic ? line.split(/([A-Za-z][A-Za-z0-9]*(?:[ /+\-][A-Za-z0-9]+)*)/g) : [line];
        return (
          <span key={index} dir={arabic ? 'rtl' : 'ltr'} lang={arabic ? 'ar' : undefined} className="block whitespace-pre-line">
            {parts.map((part, partIndex) =>
              arabic && partIndex % 2 ? <bdi key={partIndex} dir="ltr">{part}</bdi> : part,
            )}
          </span>
        );
      })}
    </p>
  );
}
