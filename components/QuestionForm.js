// components/QuestionForm.js — P2: pehle ye sirf "Question Form
// Component" placeholder tha. Manual question add karne ka koi
// backend endpoint hai hi nahi aur firestore.rules client ko
// questions collection mein likhne nahi dete, isliye nakli form
// dikhane ki jagah saaf batao aur AI Generate ki taraf bhejo.
const QuestionForm = () => (
  <div className="bg-white rounded-lg shadow-md p-6 max-w-2xl mx-auto text-center">
    <h2 className="text-2xl font-bold mb-4 text-gray-800">Add manually — not available yet</h2>
    <p className="text-gray-600">
      Manual question entry is not built yet, so there is no form here that
      pretends to save. Use the <strong>AI Generate</strong> tab to create
      questions on a topic, or <strong>Browse Questions</strong> to see the
      current bank.
    </p>
  </div>
);

export default QuestionForm;
