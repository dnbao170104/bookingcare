const userService = require("../services/userService");
const { createAccessToken } = require("../services/authToken");

const handleRegister = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const result = await userService.handleRegister(req.body, lang);
    const statusCode = result.errCode === 0 ? 201 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Register controller error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleLogin = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const { email, password } = req.body || {};
    const result = await userService.handleLogin(email, password, lang);
    if (result.errCode === 0) {
      result.token = createAccessToken(result.user);
    }
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Login controller error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const userId = req.query?.id || "ALL";
    const result = await userService.getAllUsers(userId, lang);
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get all users controller error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleGetDoctorDetailById = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.getDoctorDetailById(req.query.id, lang);
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get doctor detail error:", error);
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
  handleRegister,
  handleLogin,
  getAllUsers,
  handleGetDoctorDetailById,
};
