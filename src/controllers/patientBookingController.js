const patientBookingService = require("../services/patientBookingService");

const handleGetPatientBookings = async (req, res) => {
  try {
    const result = await patientBookingService.getPatientBookings(
      req.authUser.id,
      req.query,
      req.lang || req.query.lang || "vi",
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Get patient bookings error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải danh sách lịch hẹn.",
    });
  }
};

const handleGetPatientBookingDetail = async (req, res) => {
  try {
    const result = await patientBookingService.getPatientBookingDetail(
      req.authUser.id,
      req.params.id,
      req.lang || req.query.lang || "vi",
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get patient booking detail error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải chi tiết lịch hẹn.",
    });
  }
};

const handleCancelPatientBooking = async (req, res) => {
  try {
    const result = await patientBookingService.cancelPatientBooking(
      req.authUser.id,
      req.params.id,
      req.lang || req.query.lang || "vi",
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Cancel patient booking error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể hủy lịch hẹn.",
    });
  }
};

module.exports = {
  handleGetPatientBookings,
  handleGetPatientBookingDetail,
  handleCancelPatientBooking,
};
