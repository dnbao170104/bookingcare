const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/bookingController");
const paymentController = require("../controllers/paymentController");
const userController = require("../controllers/userController");
const scheduleController = require("../controllers/scheduleController");
const commissionController = require("../controllers/commissionController");
const specialtyClinicController = require("../controllers/specialtyClinicController");
const doctorManageController = require("../controllers/doctorManageController");
const adminManageController = require("../controllers/adminManageController");
const clinicAndDoctorController = require("../controllers/clinicAndDoctorController");
const clinicalRecordController = require("../controllers/clinicalRecordController");
const patientBookingController = require("../controllers/patientBookingController");
const {
  authenticateToken,
  authorizeRole,
  optionalAuthenticateToken,
} = require("../middlewares/authMiddleware");
// Auth
router.post("/register/send-otp", userController.handleSendRegistrationOtp);
router.post("/register/verify-otp", userController.handleVerifyRegistrationOtp);
router.post("/register", userController.handleRegister);
router.post("/login", userController.handleLogin);

// Users
router.get("/get-all-users", userController.getAllUsers);
router.get(
  "/get-detail-doctor-by-id",
  userController.handleGetDoctorDetailById,
);
router.get(
  "/users/profile",
  authenticateToken,
  userController.handleGetCurrentProfile,
);
router.put(
  "/users/profile",
  authenticateToken,
  userController.handleUpdateCurrentProfile,
);
router.put(
  "/users/change-password",
  authenticateToken,
  userController.handleChangeCurrentPassword,
);
router.get(
  "/patient/bookings",
  authenticateToken,
  authorizeRole("R3"),
  patientBookingController.handleGetPatientBookings,
);
router.get(
  "/patient/bookings/:id",
  authenticateToken,
  authorizeRole("R3"),
  patientBookingController.handleGetPatientBookingDetail,
);
router.patch(
  "/patient/bookings/:id/cancel",
  authenticateToken,
  authorizeRole("R3"),
  patientBookingController.handleCancelPatientBooking,
);

// Booking & Deposit (30%)
router.post(
  "/patient-booking",
  optionalAuthenticateToken,
  bookingController.handleCreateBooking,
);
router.post(
  "/bookings",
  optionalAuthenticateToken,
  bookingController.handleCreateBooking,
);
router.get("/payments/vnpay/ipn", paymentController.handleVnpayIpn);
router.get("/payments/vnpay/return", paymentController.handleVnpayReturn);
router.post("/payments/momo/ipn", paymentController.handleMomoIpn);
router.post("/payments/vietqr/webhook", paymentController.handleVietQrWebhook);
router.get("/verify-booking", bookingController.handleVerifyBooking);
router.post(
  "/booking/confirm-deposit",
  authenticateToken,
  authorizeRole("R1"),
  bookingController.handleConfirmDeposit,
);

// Schedule
router.post("/create-schedule", scheduleController.handleBulkCreateSchedule);
router.get(
  "/get-schedule-doctor-by-date",
  scheduleController.handleGetScheduleByDate,
);

// Booking status & cancellation/refund
router.put(
  "/booking/status",
  authenticateToken,
  authorizeRole("R1"),
  scheduleController.handleUpdateBookingStatus,
);
router.get(
  "/get-booking-detail",
  optionalAuthenticateToken,
  bookingController.handleGetBookingDetail,
);
router.post(
  "/cancel-booking",
  optionalAuthenticateToken,
  bookingController.handleCancelBooking,
);
router.put(
  "/bookings/:id/reschedule",
  optionalAuthenticateToken,
  bookingController.handleRescheduleBooking,
);

// Commission
router.post(
  "/booking/complete",
  authenticateToken,
  authorizeRole(["R1", "R2"]),
  commissionController.handleCompleteBooking,
);
router.get(
  "/commissions",
  authenticateToken,
  authorizeRole(["R1", "R2"]),
  commissionController.handleGetCommissions,
);
router.get(
  "/users/medical-records",
  authenticateToken,
  clinicalRecordController.handleGetPatientMedicalRecords,
);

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
router.get("/top-doctors", clinicAndDoctorController.handleGetTopDoctors);
router.get("/search", clinicAndDoctorController.handleSearchCatalog);

// Doctor APIs
router.use("/doctor", authenticateToken, authorizeRole("R2"));

router.post(
  "/doctor/bulk-create-schedule",
  doctorManageController.handleSaveBulkSchedule,
);
router.get(
  "/doctor/schedule-by-date",
  doctorManageController.handleGetDoctorScheduleForDate,
);
router.get(
  "/doctor/list-patient",
  doctorManageController.handleGetListPatientForDoctor,
);
router.post(
  "/doctor/update-booking-status",
  doctorManageController.handleUpdateDoctorBookingStatus,
);
router.post(
  "/doctor/bookings/:bookingId/complete",
  clinicalRecordController.handleCompleteDoctorVisit,
);
router.get(
  "/doctor/bookings/:bookingId/clinical-record",
  clinicalRecordController.handleGetDoctorClinicalRecord,
);
router.get(
  "/doctor/examined-patients",
  clinicalRecordController.handleGetDoctorExaminedPatients,
);
router.get(
  "/doctor/bookings/:bookingId/medical-record",
  clinicalRecordController.handleGetDoctorMedicalRecord,
);
router.put(
  "/doctor/bookings/:bookingId/medical-record",
  clinicalRecordController.handleUpdateDoctorMedicalRecord,
);
router.get("/doctor/commissions", commissionController.handleGetCommissions);

// Admin APIs
router.use("/admin", authenticateToken, authorizeRole("R1"));

router.get("/admin/users", adminManageController.handleGetAllUsers);
router.get("/admin/dashboard", adminManageController.handleGetDashboardMetrics);
router.get("/admin/schedules", adminManageController.handleGetAdminSchedules);
router.get("/admin/invoices", adminManageController.handleGetAdminInvoices);
router.patch(
  "/admin/invoices/:id/payment-status",
  adminManageController.handleUpdateInvoicePaymentStatus,
);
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
router.put("/admin/specialties", adminManageController.handleUpsertSpecialty);
router.delete(
  "/admin/specialties/:id",
  adminManageController.handleDeleteSpecialty,
);
router.put("/admin/clinics", adminManageController.handleUpsertClinic);
router.post("/admin/clinics", adminManageController.handleUpsertClinic);
router.delete(
  "/admin/clinics/:id",
  adminManageController.handleDeleteClinic,
);
router.get(
  "/admin/bookings/summary",
  adminManageController.handleGetAdminBookingSummary,
);
router.get(
  "/admin/bookings",
  adminManageController.handleGetAllBookingsForAdmin,
);

module.exports = router;
