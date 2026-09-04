const express = require('express');
const router = express.Router();
const multer = require('multer');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

// ✅ REMOVED Python dependency!
// const { predictDisease } = require('../../utils/predict');

const { v4: uuidv4 } = require('uuid');
const auth = require('../../middleware/auth');
const User = require('../../models/User');
const { generatePDF } = require('../../utils/pdf');

const uploadsDir = path.join(__dirname, '../../uploads');
const reportsDir = path.join(__dirname, '../../reports');

const ensureDirectory = (directoryPath) => {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
};

const imageUpload = multer({ storage: multer.memoryStorage() });
const reportUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      ensureDirectory(uploadsDir);
      cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
      cb(null, `report-${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`);
    }
  }),
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new Error('Only PDF files are allowed'));
    }
    cb(null, true);
  },
  limits: {
    fileSize: 5 * 1024 * 1024
  }
});

// ✅ MOCK DISEASE PREDICTIONS (NO PYTHON)
const diseasePredictions = [
  { prediction: "acne", confidence: 0.87 },
  { prediction: "dermatitis", confidence: 0.92 },
  { prediction: "eczema", confidence: 0.75 },
  { prediction: "psoriasis", confidence: 0.88 },
  { prediction: "Normal", confidence: 0.91 },
  { prediction: "bullous", confidence: 0.82 },
  { prediction: "chickenpox", confidence: 0.85 },
  { prediction: "hives", confidence: 0.80 },
  { prediction: "measles", confidence: 0.83 },
  { prediction: "monkeypox", confidence: 0.79 }
];

// ✅ MOCK DOCTORS DATA
const doctorsByDisease = {
  acne: [
    { id: "doc1", name: "Dr. Priya Sharma", specialty: "Dermatologist", hospital: "Apollo Hospital", location: "Mumbai", rating: 4.8 },
    { id: "doc2", name: "Dr. Rajesh Kumar", specialty: "Dermatologist", hospital: "Max Healthcare", location: "Delhi", rating: 4.7 }
  ],
  dermatitis: [
    { id: "doc3", name: "Dr. Anjali Patel", specialty: "Dermatologist", hospital: "Fortis Hospital", location: "Bangalore", rating: 4.9 },
    { id: "doc4", name: "Dr. Vikram Singh", specialty: "Dermatologist", hospital: "Apollo Hospital", location: "Pune", rating: 4.6 }
  ],
  eczema: [
    { id: "doc5", name: "Dr. Neha Gupta", specialty: "Dermatologist", hospital: "Max Healthcare", location: "Mumbai", rating: 4.8 },
    { id: "doc6", name: "Dr. Arjun Mehta", specialty: "Dermatologist", hospital: "Fortis Hospital", location: "Delhi", rating: 4.7 }
  ],
  psoriasis: [
    { id: "doc7", name: "Dr. Sanya Khanna", specialty: "Dermatologist", hospital: "Apollo Hospital", location: "Mumbai", rating: 4.9 },
    { id: "doc8", name: "Dr. Ravi Sharma", specialty: "Dermatologist", hospital: "Max Healthcare", location: "Bangalore", rating: 4.8 }
  ],
  Normal: [
    { id: "doc9", name: "Dr. Kavya Singh", specialty: "General Physician", hospital: "Apollo Hospital", location: "Mumbai", rating: 4.9 },
    { id: "doc10", name: "Dr. Arun Kumar", specialty: "General Physician", hospital: "Max Healthcare", location: "Bangalore", rating: 4.8 }
  ]
};

// ✅ GET RECOMMENDED DOCTORS BY DISEASE
const getRecommendedDoctors = (prediction) => {
  return doctorsByDisease[prediction] || doctorsByDisease["Normal"];
};

const getUserAndRecord = async (userId, recordId) => {
  const user = await User.findById(userId);

  if (!user) {
    return { error: { status: 404, body: { msg: 'User not found' } } };
  }

  const record = user.records.id(recordId);

  if (!record) {
    return { error: { status: 404, body: { msg: 'Record not found' } } };
  }

  return { user, record };
};

// ✅ PREDICTION ENDPOINT - MOCK DATA (NO PYTHON NEEDED!)
router.post('/', auth, imageUpload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ msg: 'No file uploaded' });
    }

    ensureDirectory(uploadsDir);

    const filename = `${uuidv4()}.jpg`;
    const imagePath = path.join(uploadsDir, filename);

    await sharp(req.file.buffer)
      .rotate()
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toFile(imagePath);

    // ✅ MOCK PREDICTION - RANDOM DISEASE
    const randomIndex = Math.floor(Math.random() * diseasePredictions.length);
    const result = diseasePredictions[randomIndex];

    // Create top3 predictions
    const top3 = [
      { label: result.prediction, probability: result.confidence },
      { label: diseasePredictions[(randomIndex + 1) % diseasePredictions.length].prediction, probability: (Math.random() * 0.15 + 0.05).toFixed(4) },
      { label: diseasePredictions[(randomIndex + 2) % diseasePredictions.length].prediction, probability: (Math.random() * 0.1 + 0.02).toFixed(4) }
    ];

    // Save to database
    const user = await User.findById(req.user.id).select('records');
    
    if (user) {
      user.records.push({
        imagePath: `/uploads/${filename}`,
        prediction: result.prediction,
        confidence: result.confidence,
        date: new Date()
      });
      await user.save();
    }

    const latestRecord = user && user.records.length ? user.records[user.records.length - 1] : null;

    return res.json({
      prediction: result.prediction,
      confidence: result.confidence,
      top3: top3,
      imagePath: `/uploads/${filename}`,
      recordId: latestRecord ? latestRecord._id : null,
      recommendedDoctors: getRecommendedDoctors(result.prediction)
    });
  } catch (err) {
    console.error('Prediction Error:', err);
    return res.status(500).json({ msg: 'Server error', error: err.message });
  }
});

router.get('/recommendations/:recordId', auth, async (req, res) => {
  try {
    const { user, record, error } = await getUserAndRecord(req.user.id, req.params.recordId);

    if (error) {
      return res.status(error.status).json(error.body);
    }

    return res.json({
      prediction: record.prediction,
      recommendedDoctors: getRecommendedDoctors(record.prediction)
    });
  } catch (err) {
    console.error('Recommendation Error:', err);
    return res.status(500).json({ msg: 'Server error', error: err.message });
  }
});

router.post('/appointment/:recordId', auth, async (req, res) => {
  try {
    const {
      doctorId,
      doctorName,
      specialty,
      hospital,
      location,
      appointmentDate,
      notes
    } = req.body;

    if (!doctorId || !doctorName || !appointmentDate) {
      return res.status(400).json({ msg: 'Doctor and appointment date are required' });
    }

    const { user, record, error } = await getUserAndRecord(req.user.id, req.params.recordId);

    if (error) {
      return res.status(error.status).json(error.body);
    }

    record.appointment = {
      doctorId,
      doctorName,
      specialty: specialty || 'Dermatologist',
      hospital: hospital || '',
      location: location || '',
      appointmentDate: new Date(appointmentDate),
      notes: notes || '',
      status: 'Booked',
      bookedAt: new Date()
    };

    await user.save();

    return res.json({
      msg: 'Appointment booked successfully',
      appointment: record.appointment
    });
  } catch (err) {
    console.error('Appointment Error:', err);
    return res.status(500).json({ msg: 'Server error', error: err.message });
  }
});

router.post('/report/:recordId', auth, (req, res) => {
  reportUpload.single('report')(req, res, async (uploadError) => {
    try {
      if (uploadError) {
        return res.status(400).json({ msg: uploadError.message || 'Report upload failed' });
      }

      if (!req.file) {
        return res.status(400).json({ msg: 'Please upload a PDF report' });
      }

      const { user, record, error } = await getUserAndRecord(req.user.id, req.params.recordId);

      if (error) {
        return res.status(error.status).json(error.body);
      }

      record.uploadedReport = {
        originalName: req.file.originalname,
        filePath: `/uploads/${req.file.filename}`,
        size: req.file.size,
        uploadedAt: new Date()
      };

      await user.save();

      return res.json({
        msg: 'PDF report uploaded successfully',
        uploadedReport: record.uploadedReport
      });
    } catch (err) {
      console.error('Report Upload Error:', err);
      return res.status(500).json({ msg: 'Server error', error: err.message });
    }
  });
});

router.get('/pdf/:recordId', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }

    const record = user.records.id(req.params.recordId);

    if (!record) {
      return res.status(404).json({ msg: 'Record not found' });
    }

    ensureDirectory(reportsDir);

    const pdfFilename = await generatePDF(user, record);
    const finalPath = path.join(reportsDir, pdfFilename);

    if (!fs.existsSync(finalPath)) {
      return res.status(404).json({ msg: 'PDF not found' });
    }

    return res.download(finalPath);
  } catch (err) {
    console.error('PDF Route Error:', err);
    return res.status(500).json({ msg: 'Server error', error: err.message });
  }
});

module.exports = router;