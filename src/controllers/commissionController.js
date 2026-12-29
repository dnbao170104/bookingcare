const commissionService = require("../services/commissionService");
const clinicalRecordController = require("./clinicalRecordController");

const handleCompleteBooking = async (req, res) => {
  return clinicalRecordController.handleCompleteDoctorVisit(req, res);
};

const handleGetCommissions = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const doctorId =
      req.authUser.roleId === "R2" ? req.authUser.id : req.query.doctorId;
    const result = await commissionService.getCommissionsByDoctor(
      doctorId,
      lang,
    );
    return res.status(200).json(result);
  } catch (error) {
    console.error("Get commissions error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

module.exports = {
  handleCompleteBooking,
  handleGetCommissions,
};
