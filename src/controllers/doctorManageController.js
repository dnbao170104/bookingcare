const doctorManageService = require("../services/doctorManageService");

const handleSaveBulkSchedule = async (req, res) => {
  try {
    const result = await doctorManageService.saveBulkSchedule(
      { ...req.body, doctorId: req.authUser.id },
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (e) {
    console.error("Save doctor schedule error:", e);
    return res.status(500).json({ errCode: -1, message: "Không thể lưu lịch làm việc." });
  }
};

const handleGetDoctorScheduleForDate = async (req, res) => {
  try {
    const result = await doctorManageService.getDoctorScheduleForDate(
      req.authUser.id,
      req.query.date,
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Get doctor schedule error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải lịch làm việc.",
    });
  }
};

const handleGetListPatientForDoctor = async (req, res) => {
  try {
    const result = await doctorManageService.getListPatientForDoctor(
      { ...req.query, doctorId: req.authUser.id },
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    console.error("Get doctor patients error:", e);
    return res.status(500).json({ errCode: -1, message: "Không thể tải lịch hẹn." });
  }
};

const handleUpdateDoctorBookingStatus = async (req, res) => {
  try {
    const result = await doctorManageService.updateDoctorBookingStatus(
      req.body,
      req.query.lang,
      req.authUser.id,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : result.errCode === 3 ? 403 : 400;
    return res.status(statusCode).json(result);
  } catch (e) {
    console.error("Update doctor appointment status error:", e);
    return res.status(500).json({ errCode: -1, message: "Không thể cập nhật lịch hẹn." });
  }
};

module.exports = {
  handleSaveBulkSchedule,
  handleGetDoctorScheduleForDate,
  handleGetListPatientForDoctor,
  handleUpdateDoctorBookingStatus,
};
