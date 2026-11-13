// Test harness only; never part of the Vite production entry point.
import React from 'react';
import { createRoot } from 'react-dom/client';
import AiImportModal from '../../src/components/admin/AiImportModal';
import '../../src/index.css';
import MedicalExplanation from '../../src/components/quiz/MedicalExplanation';
const bank = '00000000-0000-0000-0000-000000000010';
createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).has('explanations') ? (
    <div>
      <MedicalExplanation text={'Metoprolol يثبط Beta 1 receptor.\nنقطة امتحانية — receptor selectivity'} />
      <MedicalExplanation text="Existing English explanation remains unchanged." />
    </div>
  ) : (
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
    />
  ),
);
