// Photo scanning (AI ka allowed raasta): photo doubt ->
// /solutions/solve-image, shared PhotoUploadSolver component se.
import PhotoUploadSolver from '../components/PhotoUploadSolver';

const SolvePage = () => (
  <PhotoUploadSolver
    endpointPath="/solutions/solve-image"
    responseField="solution"
    pageTitle="Photo Doubt Solver | JEE Solver"
    metaDescription="Upload a photo of your JEE question and get a step-by-step AI solution."
    headingLead="Photo Doubt"
    headingAccent="Solver"
    subheading="Snap a picture of any JEE problem and get a step-by-step solution. It usually takes a few seconds."
    analyzingText="Analyzing your question"
    submitLabel="Get solution"
    tip1="Ensure good lighting and clear handwriting"
    tip2="Crop the image to focus only on the question"
    resultTitle="Step-by-step solution"
    resultSub="Step-by-step explanation powered by advanced AI"
  />
);

export default SolvePage;
