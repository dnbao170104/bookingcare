const clinicalRecordService = require("../services/clinicalRecordService");

const handleCompleteDoctorVisit = async (req, res) => {
  try {
    const result = await clinicalRecordService.completeDoctorVisit(
      req.params.bookingId || req.body?.bookingId,
      req.body,
      req.authUser,
      req.lang || req.query.lang || "vi",
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : result.errCode === 3 ? 403 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Complete doctor visit error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể hoàn tất khám và lưu hồ sơ",
    });
  }
};

const handleGetDoctorClinicalRecord = async (req, res) => {
  try {
    const result = await clinicalRecordService.getDoctorClinicalRecord(
      req.params.bookingId,
      req.authUser,
      req.lang || req.query.lang || "vi",
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 403;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get clinical record error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải hồ sơ khám",
    });
  }
};

const handleGetPatientMedicalRecords = async (req, res) => {
  try {
    const result = await clinicalRecordService.getPatientMedicalRecords(
      req.authUser.id,
    );
    return res.status(200).json(result);
  } catch (error) {
    console.error("Get patient medical records error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải lịch sử khám bệnh",
    });
  }
};

const handleGetDoctorExaminedPatients = async (req, res) => {
  try {
    const result = await clinicalRecordService.getDoctorExaminedPatients(
      req.authUser.id,
      req.query,
      req.lang || req.query.lang || "vi",
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Get examined patients error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải danh sách bệnh nhân đã khám.",
    });
  }
};

const handleGetDoctorMedicalRecord = async (req, res) => {
  try {
    const result = await clinicalRecordService.getDoctorClinicalRecord(
      req.params.bookingId,
      req.authUser,
      req.lang || req.query.lang || "vi",
    );
    if (
      result.errCode === 0 &&
      result.data.booking.statusId !== "S3" &&
      !result.data.history
    ) {
      return res.status(404).json({
        errCode: 2,
        message: "Chưa có hồ sơ khám cho lịch hẹn này.",
      });
    }
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 403;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get doctor medical record error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tải hồ sơ khám.",
    });
  }
};

const handleUpdateDoctorMedicalRecord = async (req, res) => {
  try {
    const result = await clinicalRecordService.updateDoctorMedicalRecord(
      req.params.bookingId,
      req.body,
      req.authUser,
      req.lang || req.query.lang || "vi",
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : result.errCode === 3 ? 403 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Update doctor medical record error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể cập nhật hồ sơ khám.",
    });
  }
};

module.exports = {
  handleCompleteDoctorVisit,
  handleGetDoctorClinicalRecord,
  handleGetPatientMedicalRecords,
  handleGetDoctorExaminedPatients,
  handleGetDoctorMedicalRecord,
  handleUpdateDoctorMedicalRecord,
};
