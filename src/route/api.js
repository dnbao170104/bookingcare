const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/bookingController");
const userController = require("../controllers/userController");
const scheduleController = require("../controllers/scheduleController");
const commissionController = require("../controllers/commissionController");
const specialtyClinicController = require("../controllers/specialtyClinicController");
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

// Commission
router.post("/booking/complete", commissionController.handleCompleteBooking);
router.get("/commissions", commissionController.handleGetCommissions);

// Specialties & Clinics
router.get(
  "/get-all-specialty",
  specialtyClinicController.handleGetAllSpecialties,
);
router.get("/get-all-clinic", specialtyClinicController.handleGetAllClinics);

module.exports = router;
