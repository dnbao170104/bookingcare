const clinicAndDoctorService = require("../services/clinicAndDoctorService");

const handleGetClinics = async (req, res) => {
  try {
    const lang = req.query.lang || req.header("x-lang") || "vi";
    const result = await clinicAndDoctorService.getClinics(req.query, lang);
    return res.status(200).json(result);
  } catch (error) {
    console.error("GET /api/clinics error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Lỗi khi lấy danh sách cơ sở y tế",
    });
  }
};

const handleGetDoctors = async (req, res) => {
  try {
    const lang = req.query.lang || req.header("x-lang") || "vi";
    const result = await clinicAndDoctorService.getDoctors(req.query, lang);
    return res.status(200).json(result);
  } catch (error) {
    console.error("GET /api/doctors error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Lỗi khi lấy danh sách bác sĩ",
    });
  }
};

module.exports = {
  handleGetClinics,
  handleGetDoctors,
};
