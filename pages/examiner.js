// P2: pehle ye 1,076-line page solve.js ka near-identical
// duplicate tha. Ab shared PhotoUploadSolver component hai;
// route aur feature (handwritten attempt -> /examiner/check-attempt)
// waise ke waise hain, purane links nahi tootte.
import PhotoUploadSolver from '../components/PhotoUploadSolver';

const ExaminerPage = () => (
  <PhotoUploadSolver
    endpointPath="/examiner/check-attempt"
    responseField="feedback"
    pageTitle="AI Examiner | JEE Solver"
    metaDescription="Upload your handwritten solution to find mistakes step by step."
    headingLead="AI Step-by-Step"
    headingAccent="Examiner"
    subheading="Upload your handwritten solution and find exactly where you made a mistake."
    analyzingText="Analyzing your steps..."
    submitLabel="Check My Attempt"
    tip1="Upload only your handwritten steps clearly"
    tip2="Crop to focus on your steps, not the whole page"
    resultTitle="AI Examiner Feedback"
    resultSub="Step-by-step analysis of your attempt"
  />
);

export default ExaminerPage;
