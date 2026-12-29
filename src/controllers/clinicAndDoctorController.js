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

const handleGetTopDoctors = async (req, res) => {
  try {
    const lang = req.query.lang || req.header("x-lang") || "vi";
    const result = await clinicAndDoctorService.getTopDoctors(
      req.query.limit,
      req.query.days,
      lang,
    );
    return res.status(200).json(result);
  } catch (error) {
    console.error("GET /api/top-doctors error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Lỗi khi lấy danh sách bác sĩ nổi bật",
    });
  }
};

const handleSearchCatalog = async (req, res) => {
  try {
    const lang = req.query.lang || req.header("x-lang") || "vi";
    const result = await clinicAndDoctorService.searchCatalog(req.query, lang);
    return res.status(200).json(result);
  } catch (error) {
    console.error("GET /api/search error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể tìm kiếm danh mục",
    });
  }
};

module.exports = {
  handleGetClinics,
  handleGetDoctors,
  handleGetTopDoctors,
  handleSearchCatalog,
};
