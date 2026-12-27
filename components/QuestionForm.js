// components/QuestionForm.js — P2: pehle ye sirf "Question Form
// Component" placeholder tha. Manual question add karne ka koi
// backend endpoint hai hi nahi aur firestore.rules client ko
// questions collection mein likhne nahi dete, isliye nakli form
// dikhane ki jagah saaf batao. Naya sawal admin review/approve ke
// baad hi bank mein aata hai; AI generation band hai.
const QuestionForm = () => (
  <div className="rounded-lg shadow-md p-6 max-w-2xl mx-auto text-center" style={{ background: 'var(--app-card)', color: 'var(--app-ink)', border: '1px solid var(--app-border)' }}>
    <h2 className="text-2xl font-bold mb-4">Add manually — not available yet</h2>
    <p style={{ color: 'var(--app-muted)' }}>
      Manual question entry is not built yet, so there is no form here that
      pretends to save. Questions enter the bank only after admin review
      and approval. Use <strong>Browse Questions</strong> to see the
      current bank, or <strong>Practice</strong> to attempt them.
    </p>
  </div>
);

export default QuestionForm;
