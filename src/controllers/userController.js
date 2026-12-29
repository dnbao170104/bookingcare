const userService = require("../services/userService");
const { createAccessToken } = require("../services/authToken");

const handleSendRegistrationOtp = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const result = await userService.requestRegistrationOtp(
      req.body?.email,
      lang,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 429 ? 429 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Send registration OTP error:", error.message);
    return res.status(503).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Unable to send the verification email. Please try again later."
          : "Không thể gửi email xác thực. Vui lòng thử lại sau.",
    });
  }
};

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

const handleGetCurrentProfile = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.getCurrentUserProfile(
      req.authUser.id,
      lang,
    );
    return res.status(result.errCode === 0 ? 200 : 404).json(result);
  } catch (error) {
    console.error("Get current profile error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Unable to load profile"
          : "Không thể tải thông tin tài khoản",
    });
  }
};

const handleUpdateCurrentProfile = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.updateCurrentUserProfile(
      req.authUser.id,
      req.body,
      lang,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Update current profile error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Unable to update profile"
          : "Không thể cập nhật thông tin tài khoản",
    });
  }
};

const handleChangeCurrentPassword = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.changeCurrentUserPassword(
      req.authUser.id,
      req.body,
      lang,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Change current password error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Unable to change password"
          : "Không thể đổi mật khẩu",
    });
  }
};

module.exports = {
  handleSendRegistrationOtp,
  handleRegister,
  handleLogin,
  getAllUsers,
  handleGetDoctorDetailById,
  handleGetCurrentProfile,
  handleUpdateCurrentProfile,
  handleChangeCurrentPassword,
};
