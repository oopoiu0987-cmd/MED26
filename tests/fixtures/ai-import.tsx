// Test harness only; never part of the Vite production entry point.
import React from 'react';
import { createRoot } from 'react-dom/client';
import AiImportModal from '../../src/components/admin/AiImportModal';
import '../../src/index.css';
const bank = '00000000-0000-0000-0000-000000000010';
createRoot(document.getElementById('root')!).render(
  <AiImportModal
    bankId={bank}
    pdfPath={`${bank}/attached.pdf`}
    published={new URLSearchParams(location.search).has('published')}
    existing={[{ body: 'Duplicate stem' }]}
    onClose={() => {
      document.body.dataset.closed = 'true';
    }}
    onImported={(n) => {
      document.body.dataset.imported = String(n);
    }}
  />,
);
