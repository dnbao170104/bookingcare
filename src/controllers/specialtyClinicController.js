const specialtyClinicService = require("../services/specialtyClinicService");

const handleGetAllSpecialties = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const { limit } = req.query;
    const result = await specialtyClinicService.getAllSpecialties(
      { limit },
      lang,
    );
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get all specialties error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleGetAllClinics = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const { limit } = req.query;
    const result = await specialtyClinicService.getAllClinics({ limit }, lang);
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get all clinics error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

module.exports = {
  handleGetAllSpecialties,
  handleGetAllClinics,
};
