export default function Journal({ log, open }: { log: string[]; open: boolean }) {
  if (!log.length) return null;
  return (
    <details open={open}>
      <summary>Journal de génération ({log.length} dernières lignes)</summary>
      <pre className="log">{log.join('\n')}</pre>
    </details>
  );
}
