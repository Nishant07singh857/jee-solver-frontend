// P2: pehle ye 1,076-line page examiner.js ka near-identical
// duplicate tha. Ab shared PhotoUploadSolver component hai;
// route aur feature (photo doubt -> /solutions/solve-image)
// waise ke waise hain, purane links nahi tootte.
import PhotoUploadSolver from '../components/PhotoUploadSolver';

const SolvePage = () => (
  <PhotoUploadSolver
    endpointPath="/solutions/solve-image"
    responseField="solution"
    pageTitle="Photo Doubt Solver | JEE Solver"
    metaDescription="Upload a photo of your JEE question and get instant AI-powered solutions"
    headingLead="Photo Doubt"
    headingAccent="Solver"
    subheading="Snap a picture of any JEE problem and get instant step-by-step solutions with AI-powered explanations"
    analyzingText="Analyzing your question"
    submitLabel="Get Solution"
    tip1="Ensure good lighting and clear handwriting"
    tip2="Crop the image to focus only on the question"
    resultTitle="AI Generated Solution"
    resultSub="Step-by-step explanation powered by advanced AI"
  />
);

export default SolvePage;
