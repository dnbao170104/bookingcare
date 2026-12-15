const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/bookingController");
const userController = require("../controllers/userController");
const scheduleController = require("../controllers/scheduleController");
const commissionController = require("../controllers/commissionController");
const specialtyClinicController = require("../controllers/specialtyClinicController");
const doctorManageService = require("../services/doctorManageService");
const adminManageService = require("../services/adminManageService");
const {
  authenticateToken,
  authorizeRole,
} = require("../middlewares/authMiddleware");
// Auth
router.post("/register", userController.handleRegister);
router.post("/login", userController.handleLogin);

// Users
router.get("/get-all-users", userController.getAllUsers);

// Booking & Deposit (30%)
router.post("/patient-booking", bookingController.handleCreateBooking);
router.post("/booking/confirm-deposit", bookingController.handleConfirmDeposit);

// Schedule
router.post("/create-schedule", scheduleController.handleBulkCreateSchedule);
router.get(
  "/get-schedule-doctor-by-date",
  scheduleController.handleGetScheduleByDate,
);

// Booking status & cancellation/refund
router.put("/booking/status", scheduleController.handleUpdateBookingStatus);
router.get("/get-booking-detail", bookingController.handleGetBookingDetail);
router.post("/cancel-booking", bookingController.handleCancelBooking);

// Commission
router.post("/booking/complete", commissionController.handleCompleteBooking);
router.get("/commissions", commissionController.handleGetCommissions);

// Specialties & Clinics
router.get(
  "/get-all-specialty",
  specialtyClinicController.handleGetAllSpecialties,
);
router.get("/get-all-clinic", specialtyClinicController.handleGetAllClinics);
router.get(
  "/get-detail-specialty-by-id",
  specialtyClinicController.handleGetDetailSpecialtyById,
);
// Doctor APIs
router.use("/doctor", authenticateToken, authorizeRole("R2"));

router.post("/doctor/bulk-create-schedule", async (req, res) => {
  try {
    const result = await doctorManageService.saveBulkSchedule(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.get("/doctor/list-patient", async (req, res) => {
  try {
    const result = await doctorManageService.getListPatientForDoctor(
      req.query,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.post("/doctor/update-booking-status", async (req, res) => {
  try {
    const result = await doctorManageService.updateDoctorBookingStatus(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

// Admin APIs
router.use("/admin", authenticateToken, authorizeRole("R1"));

router.get("/admin/users", async (req, res) => {
  try {
    const result = await adminManageService.getAllUsers();
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.post("/admin/users", async (req, res) => {
  try {
    const result = await adminManageService.upsertUserAndDoctorInfor(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.delete("/admin/users/:id", async (req, res) => {
  try {
    const result = await adminManageService.deleteUserById(
      req.params.id,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.post("/admin/doctors", async (req, res) => {
  try {
    const result = await adminManageService.createDoctorAccount(req.body);
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.patch("/admin/users/:id/active", async (req, res) => {
  try {
    const result = await adminManageService.toggleUserActiveStatus({
      userId: req.params.id,
      isActive: req.body?.isActive,
    });
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.post("/admin/specialties", async (req, res) => {
  try {
    const result = await adminManageService.createSpecialty(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

router.get("/admin/bookings", async (req, res) => {
  try {
    const result = await adminManageService.getAllBookingsForAdmin(req.query);
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
});

module.exports = router;
