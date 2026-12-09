import React, { useState, useCallback, useEffect } from 'react';
import { FileText } from 'lucide-react';
import { PatientInfo, MedicationItem, DoctorInfo, PrescriptionData, WellkittSupplement, PrescriptionWithIds, SOAPData, DocumentType } from './types';
import PrescriptionForm from './components/PrescriptionForm';
import PrescriptionPreview from './components/PrescriptionPreview';
import PatientHistory from './components/PatientHistory';
import PrescriptionDetail from './components/PrescriptionDetail';
import NotificationContainer from './components/NotificationContainer';
import { generateNativePdf } from './services/pdfNativeService';
import { supabaseService } from './services/supabaseService'; // Import Supabase service
import { isSupabaseConfigured } from './config/supabase';
import { v4 as uuidv4 } from 'uuid';
import { useNotifications } from './hooks/useNotifications';
import { loadDoctorInfo, saveDoctorSignature } from './constants/doctorInfo';

// Application configuration
// All data is now stored in Supabase - no Airtable dependency

// Generate current date and time formatted for PostgreSQL
const getCurrentDateTimeFormatted = (): string => {
  const now = new Date();
  // Return ISO string format that PostgreSQL understands
  return now.toISOString();
};

// Generate unique prescription ID
const generatePrescriptionId = (): string => {
  const timestamp = Date.now().toString(36);
  const randomStr = Math.random().toString(36).substring(2, 8);
  return `RX-${timestamp}-${randomStr}`.toUpperCase();
};

// Generate patient ID based on date and name initials (short format)
const generatePatientId = (patientName: string): string => {
  if (!patientName || patientName.trim() === '') {
    return '';
  }

  // Get current date in DDMM format (shorter)
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  const dateStr = `${day}${month}`;

  // Extract initials from patient name
  const nameParts = patientName.trim().split(/\s+/);
  let initials = '';

  if (nameParts.length >= 2) {
    // Take first letter of first name and first letter of last name
    initials = nameParts[0].charAt(0).toUpperCase() + nameParts[nameParts.length - 1].charAt(0).toUpperCase();
  } else if (nameParts.length === 1) {
    // If only one name, take first two letters
    initials = nameParts[0].substring(0, 2).toUpperCase();
  }

  // Generate sequential number based on localStorage
  const todayKey = `expediente_count_${dateStr}_${initials}`;
  const currentCount = parseInt(localStorage.getItem(todayKey) || '0') + 1;
  localStorage.setItem(todayKey, currentCount.toString());

  const sequential = String(currentCount).padStart(2, '0');

  return `${dateStr}${initials}${sequential}`;
};

// Doctor info: datos fijos + logos/firma de localStorage

interface AppProps {
  onSignOut?: () => Promise<void>;
}

const App: React.FC<AppProps> = ({ onSignOut }) => {
  const { notifications, removeNotification, showSuccess, showError, showWarning } = useNotifications();

  const [patientInfo, setPatientInfo] = useState<PatientInfo>({
    name: '',
    age: '',
    dob: '',
    patientId: ''
  });
  const [doctorInfo, setDoctorInfo] = useState<DoctorInfo>(loadDoctorInfo());
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [supplements, setSupplements] = useState<WellkittSupplement[]>([]);
  const [generalNotes, setGeneralNotes] = useState<string>('');
  const [patientNote, setPatientNote] = useState<string>('');
  const [studyRequests, setStudyRequests] = useState<string>('');
  const [nextAppointment, setNextAppointment] = useState<string>('');
  const [soapNote, setSoapNote] = useState<SOAPData | null>(null);
  const [documentType, setDocumentType] = useState<DocumentType>('receta');
  const [currentPrescriptionId, setCurrentPrescriptionId] = useState<string>(() => generatePrescriptionId());
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isSavingToDatabase, setIsSavingToDatabase] = useState<boolean>(false);

  // Navigation state
  const [currentView, setCurrentView] = useState<'form' | 'history' | 'detail'>('form');
  const [selectedPrescription, setSelectedPrescription] = useState<PrescriptionWithIds | null>(null);

  // Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editingPrescription, setEditingPrescription] = useState<PrescriptionWithIds | null>(null);

  const PREVIEW_ELEMENT_ID = 'prescription-preview-area-content';

  // Clear patient info after exporting/saving
  const clearPatientInfo = useCallback(() => {
    setPatientInfo({
      name: '',
      age: '',
      dob: '',
      patientId: ''
    });
    setMedications([]);
    setSupplements([]);
    setGeneralNotes('');
    setPatientNote('');
    setStudyRequests('');
    setNextAppointment('');
    setSoapNote(null);
    setCurrentPrescriptionId(generatePrescriptionId());
  }, []);

  const handlePatientInfoChange = useCallback((field: keyof PatientInfo, value: string) => {
    setPatientInfo(prev => {
      const newPatientInfo = { ...prev, [field]: value };

      // Auto-generate patient ID when name is entered
      if (field === 'name' && value.trim() !== '') {
        newPatientInfo.patientId = generatePatientId(value);
      }

      return newPatientInfo;
    });
  }, []);

  const handleDoctorInfoChange = useCallback((field: keyof DoctorInfo, value: string) => {
    // Solo permite cambiar la firma (logos y datos son fijos)
    if (field === 'signatureImageUrl') {
      setDoctorInfo(prev => ({ ...prev, signatureImageUrl: value }));
      saveDoctorSignature(value);
    }
  }, []);

  const handleAddMedication = useCallback(() => {
    setMedications(prev => [
      ...prev,
      { id: uuidv4(), name: '', dosage: '', duration: '', instructions: '' }
    ]);
  }, []);

  const handleUpdateMedication = useCallback((id: string, field: keyof Omit<MedicationItem, 'id'>, value: string) => {
    setMedications(prev =>
      prev.map(med => med.id === id ? { ...med, [field]: value } : med)
    );
  }, []);

  const handleRemoveMedication = useCallback((id: string) => {
    setMedications(prev => prev.filter(med => med.id !== id));
  }, []);

  const handleAddSupplement = useCallback((supplement: WellkittSupplement) => {
    setSupplements(prev => [...prev, supplement]);
  }, []);

  const handleUpdateSupplement = useCallback((id: string, updatedSupplement: WellkittSupplement) => {
    setSupplements(prev =>
      prev.map(supp => supp.id === id ? updatedSupplement : supp)
    );
  }, []);

  const handleRemoveSupplement = useCallback((id: string) => {
    setSupplements(prev => prev.filter(supp => supp.id !== id));
  }, []);

  const handleGeneralNotesChange = useCallback((value: string) => {
    setGeneralNotes(value);
  }, []);

  const handlePatientNoteChange = useCallback((value: string) => {
    setPatientNote(value);
  }, []);

  const handleStudyRequestsChange = useCallback((value: string) => {
    setStudyRequests(value);
  }, []);

  const handleNextAppointmentChange = useCallback((value: string) => {
    setNextAppointment(value);
  }, []);

  const handleSoapNoteChange = useCallback((soapData: SOAPData | null) => {
    setSoapNote(soapData);
  }, []);

  // Function getCurrentDateTimeFormatted is defined globally above (line 16)

  const currentPrescriptionData = useCallback((): PrescriptionData => {
    return {
      patient: patientInfo,
      doctor: doctorInfo,
      medications: medications,
      supplements: supplements,
      generalNotes: generalNotes,
      patientNote: patientNote,
      studyRequests: studyRequests,
      nextAppointment: nextAppointment,
      soapNote: soapNote,
      dateTime: getCurrentDateTimeFormatted(),
      prescriptionId: currentPrescriptionId,
      documentType: documentType,
    };
  }, [patientInfo, doctorInfo, medications, supplements, generalNotes, patientNote, studyRequests, nextAppointment, soapNote, documentType, currentPrescriptionId]);

  const handleExportPdfOnly = useCallback(async () => {
    const dataToPreview = currentPrescriptionData();
    if (!dataToPreview.patient.name && !dataToPreview.doctor.name && dataToPreview.medications.length === 0 && dataToPreview.supplements.length === 0) {
      alert("Por favor, completa al menos algunos datos de la receta antes de exportar.");
      return;
    }

    setIsGeneratingPdf(true);
    const fileName = dataToPreview.patient.name ? `Receta-${dataToPreview.patient.name.replace(/\s+/g, '_')}.pdf` : 'Receta.pdf';

    try {
      await generateNativePdf(dataToPreview, fileName);
      showSuccess('PDF Exportado', 'La receta se ha exportado exitosamente.');
      clearPatientInfo();
    } catch (e) {
      console.error("Error durante la generación del PDF:", e);
      showError('Error de Exportación', 'Ocurrió un error al generar el PDF. Revisa la consola para más detalles.');
    } finally {
      setIsGeneratingPdf(false);
    }
  }, [currentPrescriptionData, clearPatientInfo]);

  const handleExportAndSave = useCallback(async () => {
    const dataToSave = currentPrescriptionData();
    if (!dataToSave.patient.name && !dataToSave.doctor.name && dataToSave.medications.length === 0 && dataToSave.supplements.length === 0) {
      alert("Por favor, completa al menos algunos datos de la receta antes de exportar/guardar.");
      return;
    }

    setIsGeneratingPdf(true);
    const fileName = dataToSave.patient.name ? `Receta-${dataToSave.patient.name.replace(/\s+/g, '_')}.pdf` : 'Receta.pdf';

    try {
      await generateNativePdf(dataToSave, fileName);
      setIsGeneratingPdf(false);
      setIsSavingToDatabase(true);

      // Save to Supabase only
      const supabaseSuccess = await supabaseService.savePrescription(dataToSave);

      if (supabaseSuccess) {
        // Save SOAP note if present
        if (dataToSave.soapNote) {
          await supabaseService.saveSOAPNote(dataToSave.prescriptionId, dataToSave.soapNote);
        }
        showSuccess('Receta Guardada', 'La receta se ha exportado y guardado exitosamente en la base de datos.');
        clearPatientInfo();
      } else {
        showError('Error al Guardar', 'No se pudo guardar la receta en la base de datos. Revisa la consola para más detalles.');
        clearPatientInfo();
      }
    } catch (e) {
      console.error("Error durante el proceso de exportación o guardado:", e);
      showError('Error General', 'Ocurrió un error durante la exportación o guardado. Revisa la consola para más detalles.');
    } finally {
      setIsGeneratingPdf(false);
      setIsSavingToDatabase(false);
    }
  }, [currentPrescriptionData, clearPatientInfo]);

  // Navigation functions
  const handleViewHistory = useCallback(() => {
    setCurrentView('history');
  }, []);

  const handleBackToForm = useCallback(() => {
    setCurrentView('form');
    setSelectedPrescription(null);
  }, []);

  const handleViewPrescription = useCallback((prescription: PrescriptionWithIds) => {
    setSelectedPrescription(prescription);
    setCurrentView('detail');
  }, []);

  // Edit functions
  const handleEditPrescription = useCallback((prescription: PrescriptionWithIds) => {
    setEditingPrescription(prescription);
    setIsEditing(true);

    // Load prescription data into form
    setPatientInfo(prescription.patient);
    setDoctorInfo(prescription.doctor);
    setMedications(prescription.medications);
    setSupplements(prescription.supplements);
    setGeneralNotes(prescription.generalNotes || '');
    setPatientNote(prescription.patientNote || '');
    setStudyRequests(prescription.studyRequests || '');
    setNextAppointment(prescription.nextAppointment || '');

    setCurrentView('form');
  }, []);

  const handleCancelEdit = useCallback(() => {
    setIsEditing(false);
    setEditingPrescription(null);
    clearPatientInfo();
  }, [clearPatientInfo]);

  const handleSaveCorrection = useCallback(async () => {
    if (!editingPrescription) return;

    const dataToSave = currentPrescriptionData();
    const fileName = dataToSave.patient.name ?
      `Receta-Corregida-${dataToSave.patient.name.replace(/\s+/g, '_')}.pdf` :
      'Receta-Corregida.pdf';

    setIsGeneratingPdf(true);
    setIsSavingToDatabase(true);

    try {
      await generateNativePdf(dataToSave, fileName);
      setIsGeneratingPdf(false);

      // Save correction with reference to original
      const success = await supabaseService.savePrescriptionCorrection(
        dataToSave,
        editingPrescription.id!
      );

      if (success) {
        showSuccess('Corrección Guardada', 'La corrección se ha guardado exitosamente. La receta original se mantiene para auditoría.');
        handleCancelEdit();
      } else {
        showError('Error de Corrección', 'No se pudo guardar la corrección. Revisa la consola para más detalles.');
      }
    } catch (error) {
      console.error("Error durante la corrección:", error);
      showError('Error de Corrección', 'Ocurrió un error durante la corrección. Revisa la consola para más detalles.');
    } finally {
      setIsGeneratingPdf(false);
      setIsSavingToDatabase(false);
    }
  }, [editingPrescription, currentPrescriptionData, handleCancelEdit]);

  const previewDisplayData: PrescriptionData | null = (patientInfo.name || patientInfo.age || patientInfo.dob || patientInfo.patientId || doctorInfo.name || medications.length > 0 || supplements.length > 0 || generalNotes || patientNote || studyRequests || nextAppointment || doctorInfo.professionalID || doctorInfo.clinicEmail) ? {
    patient: patientInfo,
    doctor: doctorInfo,
    medications: medications,
    supplements: supplements,
    generalNotes: generalNotes,
    patientNote: patientNote,
    studyRequests: studyRequests,
    nextAppointment: nextAppointment,
    dateTime: getCurrentDateTimeFormatted(),
    prescriptionId: currentPrescriptionId,
    documentType: documentType,
  } : null;


  // Render different views based on currentView state
  if (currentView === 'history') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-100 to-sky-100 p-4 sm:p-6 lg:p-8">
        <PatientHistory
          onBackToForm={handleBackToForm}
          onViewPrescription={handleViewPrescription}
          onEditPrescription={handleEditPrescription}
        />
      </div>
    );
  }

  if (currentView === 'detail' && selectedPrescription) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-100 to-sky-100 p-4 sm:p-6 lg:p-8">
        <PrescriptionDetail
          prescription={selectedPrescription}
          onBack={handleBackToForm}
          onEdit={handleEditPrescription}
        />
      </div>
    );
  }

  // Default form view
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 to-sky-100 p-4 sm:p-6 lg:p-8">
      <header className="mb-8 text-center">
        {!isSupabaseConfigured && (
          <div className="mb-6 p-4 bg-amber-50 border-l-4 border-amber-500 text-amber-800 text-left rounded-r-lg shadow-sm">
            <h3 className="font-bold flex items-center gap-2">
              <span className="text-xl">⚠️</span> Configuración Incompleta
            </h3>
            <p className="mt-1 text-sm">
              No se detectaron las variables de entorno para Supabase.
              Si estás en Vercel, asegúrate de haber agregado <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en la configuración del proyecto.
            </p>
          </div>
        )}
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <h1 className="text-4xl font-bold text-primary">
              {isEditing ? 'Corrigiendo Receta Médica' : 'Panel de Recetas Médicas'}
            </h1>
            <p className="text-lg text-neutral mt-2">
              {isEditing ? `Editando receta: ${editingPrescription?.prescriptionId}` : 'Sistema de Consulta V1'}
            </p>
          </div>
          <div className="flex gap-3">
            {isEditing && (
              <button
                onClick={handleCancelEdit}
                className="px-4 py-3 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors font-medium flex items-center gap-2"
              >
                Cancelar Edición
              </button>
            )}
            <button
              onClick={handleViewHistory}
              className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors font-medium flex items-center gap-2"
            >
              <FileText className="h-5 w-5" />
              Ver Historial
            </button>
            {onSignOut && (
              <button
                onClick={() => { void onSignOut(); }}
                className="px-4 py-3 bg-white text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors font-medium"
              >
                Cerrar sesión
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-7xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <div className="lg:sticky lg:top-8">
          <PrescriptionForm
            patientInfo={patientInfo}
            onPatientInfoChange={handlePatientInfoChange}
            doctorInfo={doctorInfo}
            onDoctorInfoChange={handleDoctorInfoChange}
            medications={medications}
            onAddMedication={handleAddMedication}
            onUpdateMedication={handleUpdateMedication}
            onRemoveMedication={handleRemoveMedication}
            supplements={supplements}
            onAddSupplement={handleAddSupplement}
            onUpdateSupplement={handleUpdateSupplement}
            onRemoveSupplement={handleRemoveSupplement}
            generalNotes={generalNotes}
            onGeneralNotesChange={handleGeneralNotesChange}
            patientNote={patientNote}
            onPatientNoteChange={handlePatientNoteChange}
            studyRequests={studyRequests}
            onStudyRequestsChange={handleStudyRequestsChange}
            nextAppointment={nextAppointment}
            onNextAppointmentChange={handleNextAppointmentChange}
            onGeneratePatientId={generatePatientId}
            soapNote={soapNote}
            onSoapNoteChange={handleSoapNoteChange}
            onExportAndSave={isEditing ? handleSaveCorrection : handleExportAndSave}
            onExportPdfOnly={handleExportPdfOnly}
            isGeneratingPdf={isGeneratingPdf}
            isSavingToDatabase={isSavingToDatabase}
            isEditing={isEditing}
            editingPrescription={editingPrescription}
            documentType={documentType}
            onDocumentTypeChange={setDocumentType}
          />
        </div>

        <div className="bg-gray-200 p-4 rounded-xl shadow-inner">
          <PrescriptionPreview data={previewDisplayData} previewId={PREVIEW_ELEMENT_ID} />
        </div>
      </main>

      <footer className="text-center mt-12 py-6 border-t border-gray-300">
        <p className="text-sm text-neutral">&copy; {new Date().getFullYear()} Panel de Recetas Médicas. 4 ailabs.</p>
      </footer>

      {/* Notification Container */}
      <NotificationContainer
        notifications={notifications}
        onRemoveNotification={removeNotification}
      />
    </div>
  );
};

export default App;