// AI Examiner band hai: AI ab sirf JARVIS aur photo scanning ke
// liye hai. Purana link imaandaar band-page par aata hai.
import FeatureClosed from '../components/FeatureClosed';

export default function ExaminerPage() {
  return (
    <FeatureClosed
      title="AI Examiner (closed)"
      heading="AI Examiner is closed"
      message="Checking handwritten attempts with AI is no longer offered. You can still scan a question photo for a step-by-step solution, and practise from the reviewed question bank."
      links={[
        { href: '/photo-ai', label: 'Scan a question photo' },
        { href: '/practice', label: 'Practise from the question bank' },
      ]}
    />
  );
}
