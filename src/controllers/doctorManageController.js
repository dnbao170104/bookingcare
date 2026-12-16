const doctorManageService = require("../services/doctorManageService");

const handleSaveBulkSchedule = async (req, res) => {
  try {
    const result = await doctorManageService.saveBulkSchedule(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleGetListPatientForDoctor = async (req, res) => {
  try {
    const result = await doctorManageService.getListPatientForDoctor(
      req.query,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleUpdateDoctorBookingStatus = async (req, res) => {
  try {
    const result = await doctorManageService.updateDoctorBookingStatus(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

module.exports = {
  handleSaveBulkSchedule,
  handleGetListPatientForDoctor,
  handleUpdateDoctorBookingStatus,
};
