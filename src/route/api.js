const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/bookingController");
const userController = require("../controllers/userController");
const scheduleController = require("../controllers/scheduleController");
const commissionController = require("../controllers/commissionController");
const specialtyClinicController = require("../controllers/specialtyClinicController");
const doctorManageController = require("../controllers/doctorManageController");
const adminManageController = require("../controllers/adminManageController");
const clinicAndDoctorController = require("../controllers/clinicAndDoctorController");
const {
  authenticateToken,
  authorizeRole,
} = require("../middlewares/authMiddleware");
// Auth
router.post("/register", userController.handleRegister);
router.post("/login", userController.handleLogin);

// Users
router.get("/get-all-users", userController.getAllUsers);
router.get(
  "/get-detail-doctor-by-id",
  userController.handleGetDoctorDetailById,
);

// Booking & Deposit (30%)
router.post("/patient-booking", bookingController.handleCreateBooking);
router.get("/verify-booking", bookingController.handleVerifyBooking);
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

// Public clinic and doctor APIs
router.get("/clinics", clinicAndDoctorController.handleGetClinics);
router.get("/doctors", clinicAndDoctorController.handleGetDoctors);

// Doctor APIs
router.use("/doctor", authenticateToken, authorizeRole("R2"));

router.post(
  "/doctor/bulk-create-schedule",
  doctorManageController.handleSaveBulkSchedule,
);
router.get(
  "/doctor/list-patient",
  doctorManageController.handleGetListPatientForDoctor,
);
router.post(
  "/doctor/update-booking-status",
  doctorManageController.handleUpdateDoctorBookingStatus,
);

// Admin APIs
router.use("/admin", authenticateToken, authorizeRole("R1"));

router.get("/admin/users", adminManageController.handleGetAllUsers);
router.post(
  "/admin/users",
  adminManageController.handleUpsertUserAndDoctorInfor,
);
router.delete("/admin/users/:id", adminManageController.handleDeleteUserById);
router.post("/admin/doctors", adminManageController.handleCreateDoctorAccount);
router.patch(
  "/admin/users/:id/active",
  adminManageController.handleToggleUserActiveStatus,
);
router.post("/admin/specialties", adminManageController.handleCreateSpecialty);
router.get(
  "/admin/bookings",
  adminManageController.handleGetAllBookingsForAdmin,
);

module.exports = router;
